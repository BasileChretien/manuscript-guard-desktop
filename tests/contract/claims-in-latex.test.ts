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
import { CLAIMS } from "../support/claims-in-latex.ts";
import { noLetters } from "../support/letters.ts";

const root = realpathSync.native(mkdtempSync(join(tmpdir(), "manuscript-guard-test-論文 1-")));
const MAIN = "manuscript/main.tex";
const { raw } = String;
const paper = (...lines: string[]) =>
  [raw`\documentclass{article}`, raw`\begin{document}`, raw`\section{Methods}`]
    .concat(lines, raw`\end{document}`, "")
    .join("\n\n");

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
  const text = paper("We counted.", ...CLAIMS.map(([, one]) => one));
  writeFileSync(join(root, MAIN), text);
  const quotes = CLAIMS.map(([one]) => one);
  const note = join(root, "revision/round-1.yaml");
  const head = readFileSync(note, "utf-8").split("reviewers:\n")[0];
  const changed = quotes.map((quote) => ({ kind: "text", quote }));
  const point = { id: "1", comment: "Say how.", response: "We now do.", changed };
  // JSON is YAML too.
  writeFileSync(note, `${head}reviewers: ${JSON.stringify([{ id: "one", points: [point] }])}\n`);
  const rounds = new Rounds(new Turns(engine.client), noLetters());
  rounds.enter(root);
  await expect.poll(() => rounds.state.doing, { timeout: 100_000 }).toBe(false);
  const claims = rounds.state.told?.rounds[0]?.reviewers[0]?.points[0]?.claims ?? [];
  const accepted = claims.filter(({ findings }) => findings.length === 0).map(({ quote }) => quote);
  expect(accepted).toEqual(CLAIMS.filter(([, , isAccepted]) => isAccepted).map(([one]) => one));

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
