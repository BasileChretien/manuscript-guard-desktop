// The words that an answer claims, in a paper in LaTeX, against the pinned engine: the engine reads the
// text as it is printed, and the page has to find each claim that the engine accepts. Otherwise it would
// say of words that are there that they were not found.

import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import {
  type PinnedEngine,
  PinnedLanguageServer,
  startPinnedEngine,
} from "../../scripts/pinned-engine.ts";
import { LiveChecks } from "../../src/engine/live.ts";
import { Turns } from "../../src/project/turns.ts";
import { COMMAND, Rounds } from "../../src/respond/rounds.ts";
import { codesIn } from "../../src/write/codes.ts";
import { readUsable } from "../../src/write/usable.ts";
import { wordsIn } from "../../src/write/words.ts";
import { latexIn } from "../../src/write/words-latex.ts";
import { analysed } from "../support/analysis.ts";

const root = realpathSync.native(mkdtempSync(join(tmpdir(), "manuscript-guard-test-論文 1-")));
const MAIN = "manuscript/main.tex";
const { raw } = String;
const paper = (...lines: string[]) =>
  [raw`\documentclass{article}`, raw`\begin{document}`, raw`\section{Methods}`]
    .concat(lines, raw`\end{document}`, "")
    .join("\n\n");

/** What an answer says the text has, and how the text writes it. */
const WRITTEN: readonly (readonly [string, string])[] = [
  ["We gave 5 mg of it daily.", raw`We gave 5~mg of it daily.`],
  ["They took 7 mg of it weekly.", raw`They took 7\,mg of it weekly.`],
  ["Cells were grown in vitro first.", raw`Cells were grown \emph{in vitro} first.`],
  ["Others were grown in vivo first.", raw`Others were grown {\it in vivo} first.`],
  ["We called them “cases” here.", "We called them ``cases'' here."],
  ["The rate was lower (p < 0.05).", raw`The rate was lower ($p < 0.05$).`],
  ["The dose was lower (p < 0.01).", raw`The dose was lower (\(p < 0.01\)).`],
  [raw`The level \alpha was set before.`, raw`The level $\alpha$ was set before.`],
  ["Their mean age was 63.4 years.", raw`Their mean age was \mg{results.age.mean} years.`],
  ["It fell by 5% in all.", `${raw`It fell by 5\% in % why`}\nall.`],
  ["All of them are in Table 2 now.", raw`All of them are in Table~\ref{tab:all} now.`],
  ["The rest are in Table 3 now.", raw`The rest are in \autoref{tab:rest} now.`],
  ["Equation (4) says how.", raw`Equation~\eqref{eq:how} says how.`],
  ["Müller’s naïve rule was used.", raw`M\"uller’s na\"{\i}ve rule was used.`],
  ["Most lived on one Straße there.", raw`Most lived on one Stra\ss e there.`],
];
/** What neither of them finds. */
const NOWHERE = ["We never wrote this.", "It was dropped."];
let engine: PinnedEngine;
let shell: PinnedLanguageServer;
let live: LiveChecks;

const run = async (command: string, values: Record<string, unknown>) => {
  const outcome = await engine.client.run({ command, values, folder: root }, () => {}).ended;
  expect(outcome).toMatchObject({ kind: "done" });
};

beforeAll(async () => {
  engine = startPinnedEngine();
  shell = new PinnedLanguageServer();
  live = new LiveChecks(shell);
  await run("init", { title: "An invented paper" });
  await analysed(root);
  rmSync(join(root, "manuscript"), { recursive: true });
  mkdirSync(join(root, "manuscript"));
  writeFileSync(join(root, MAIN), paper("We counted."));
  await run(COMMAND, { open: true });
  live.begin(root);
  await vi.waitFor(() => expect(live.state.kind).toBe("on"), { timeout: 60_000, interval: 50 });
});
afterAll(async () => {
  live.leave();
  await Promise.all([engine.stop(), shell.stop()]);
  rmSync(root, { recursive: true, force: true });
});

test("the page finds each claim that the engine accepts, and none that it does not", async () => {
  const text = paper("We counted.", ...WRITTEN.map(([, one]) => one), "% It was dropped.");
  writeFileSync(join(root, MAIN), text);
  const quotes = [...WRITTEN.map(([one]) => one), ...NOWHERE];
  const note = join(root, "revision/round-1.yaml");
  const head = readFileSync(note, "utf-8").split("reviewers:\n")[0];
  const changed = quotes.map((quote) => ({ kind: "text", quote }));
  const point = { id: "1", comment: "Say how.", response: "We now do.", changed };
  // JSON is YAML too.
  writeFileSync(note, `${head}reviewers: ${JSON.stringify([{ id: "one", points: [point] }])}\n`);
  const rounds = new Rounds(new Turns(engine.client));
  rounds.enter(root);
  await expect.poll(() => rounds.state.doing, { timeout: 100_000 }).toBe(false);
  const claims = rounds.state.told?.rounds[0]?.reviewers[0]?.points[0]?.claims ?? [];
  const accepted = claims.filter(({ findings }) => findings.length === 0).map(({ quote }) => quote);
  expect(accepted).toEqual(WRITTEN.map(([one]) => one));

  const got = await live.usable(root, MAIN);
  const usable = got && "said" in got ? readUsable(got.said) : null;
  if (!usable) throw new Error(`the values cannot be read: ${JSON.stringify(got)}`);
  const places = (words: string) =>
    wordsIn(
      text,
      words,
      (one) => latexIn(one, usable),
      (one) => codesIn(one, usable),
    ).map(({ from, to }) => text.slice(from, to));
  expect(quotes.filter((one) => places(one).length === 1)).toEqual(accepted);
});
