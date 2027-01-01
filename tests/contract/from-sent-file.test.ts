// A round opened from the file that the journal received, and an author's word for what the engine cannot be
// sure of, against the pinned engine: the answer is held to that file and not to the text as it is that
// day, and the word is kept for these words alone.

import { spawnSync } from "node:child_process";
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type PinnedEngine, startPinnedEngine } from "../../scripts/pinned-engine.ts";
import { UseOfAi } from "../../src/ai-use/ai-use.ts";
import { askedOf } from "../../src/commands/effects.ts";
import type { Capabilities, Command } from "../../src/engine/capabilities.ts";
import { Turns } from "../../src/project/turns.ts";
import { commandsOf } from "../../src/respond/asking.tsx";
import { Rounds } from "../../src/respond/rounds.ts";
import { type Act, valuesOf, wentHow } from "../../src/respond/sent.ts";
import { keyOf, listed } from "../../src/respond/told.ts";
import { analysed } from "../support/analysis.ts";
import { noLetters } from "../support/letters.ts";
import { HAS_PANDOC } from "../support/pandoc.ts";

const folder = (what: string) =>
  realpathSync.native(mkdtempSync(join(tmpdir(), `manuscript-guard-test-論文 ${what}-`)));
const root = folder("5");
const elsewhere = folder("sent");
const MAIN = join(root, "manuscript/main.md");
const SENT = join(elsewhere, "as sent 前.tex");
const ANA = "Ana Exemple";
const AUTHORS = `schema: manuscript-guard/authors/1
authors:
  - {given: Ana, family: Exemple, email: ana@example.org}
  - {given: Björn, family: Beispiel}
`;
/** The text has changed since it was sent, before any round was opened. */
const NOW = [
  ...["# Results", "We counted each case, twice.", "Then we asked again."],
  "The mean age, was {{results.age.mean}} years.\n",
].join("\n\n");
let engine: PinnedEngine;
let commands: (Command | undefined)[];
let rounds: Rounds;
let turns: Turns;

beforeAll(async () => {
  engine = startPinnedEngine();
  commands = commandsOf((await engine.client.capabilities()) as Capabilities);
  const values = { title: "An invented paper" };
  await engine.client.run({ command: "init", values, folder: root }, () => {}).ended;
  await analysed(root);
  writeFileSync(join(root, "authors.yaml"), AUTHORS);
  writeFileSync(MAIN, NOW);
  const body = "\\section{Results}\nWe counted each case twice.\n\nThe mean age was 63.4 years.\n";
  writeFileSync(SENT, `\\documentclass{article}\n\\begin{document}\n${body}\\end{document}\n`);
  turns = new Turns(engine.client);
  rounds = new Rounds(turns, noLetters());
});
afterAll(async () => {
  await engine.stop();
  for (const one of [root, elsewhere]) rmSync(one, { recursive: true, force: true });
});

/** Has the engine do it, as a press on the page does. */
async function does(act: Act, command = commands[act.kind === "word" ? 1 : 0] as Command) {
  await rounds.sent.start(command, root, act);
  const { run } = rounds.sent.desk.of(command);
  if (!run) throw new Error("nothing was run");
  return { how: wentHow(run), printed: run.printed };
}
async function reads() {
  rounds.leave();
  rounds.enter(root);
  await expect.poll(() => rounds.state.doing, { timeout: 100_000 }).toBe(false);
}
const first = () => {
  const [round] = rounds.state.told?.rounds ?? [];
  const point = round && listed(round)[0]?.point;
  if (!round || !point) throw new Error("no point was read");
  return { round, point };
};
const change = (one: Extract<Act, { kind: "point" }>["change"]): Act => ({
  ...{ kind: "point", at: { round: 1, key: keyOf("reviewer-1", "1.1"), id: "1.1" } },
  ...{ reviewer: "reviewer-1", digest: first().round.digest as string, change: one },
});

test("a file that the engine cannot go by opens no round", async () => {
  const pdf = join(elsewhere, "as sent.pdf");
  writeFileSync(pdf, "%PDF-1.4");
  const { how, printed } = await does({ kind: "open", sent: [pdf] });
  expect(how).toBe("not");
  expect(printed).not.toBe("");
  expect(readdirSync(root)).not.toContain("revision");
});

test("the round names the file it was opened from, and the answer is held to that", async () => {
  expect((await does({ kind: "open", sent: [SENT] })).how).toBe("done");
  expect(first().round.sent).toMatchObject({ isKept: true, files: ["as sent 前.tex"] });
  const words = { comment: "How did you count?", answer: "Twice, and we asked again." };
  expect((await does(change({ kind: "words", words }))).how).toBe("done");
  const reads = { kind: "reads", file: "manuscript/main.md" } as const;
  await does(change({ ...reads, words: "Then we asked again.", line: 5 }));
  // It was in the text before the round was opened, and not in what the journal received.
  expect(first().point.claims).toMatchObject([{ unsure: null, findings: [] }]);
  expect(first().point.state).toBe("answered");
});

test("of words that differ in a sign alone the engine asks an author, who is one it names", async () => {
  await does(
    change({ kind: "reads", words: "We counted each", file: "manuscript/main.md", line: 3 }),
  );
  const { claims, state } = first().point;
  expect(state).toBe("refused");
  const unsure = claims[1]?.unsure;
  expect(unsure).toMatchObject({ nearest: "We counted each case twice.", signed: null });
  const use = new UseOfAi(turns, root);
  await use.look();
  expect(use.state.told?.authors).toEqual([ANA, "Björn Beispiel"]);

  const finding = unsure?.finding as string;
  const act: Act = { kind: "word", finding, by: ANA };
  // Such a word is a person's own act, which the app asks for first.
  expect(askedOf(commands[1] as Command, valuesOf(act))?.effects).toMatchObject([{ kind: "act" }]);
  const not = await does({ ...act, by: "Nobody Known" });
  expect(not.how).toBe("not");
  expect(not.printed).toContain("Nobody Known");
  expect((await does({ ...act, finding: "G13/round-1/000000000000" })).how).toBe("not");

  expect((await does(act)).how).toBe("done");
  await reads();
  expect(first().point.claims[1]?.unsure?.signed?.by).toBe(ANA);
  expect(first().point.state).toBe("answered");
});

test("the word is for those words alone", async () => {
  writeFileSync(MAIN, NOW.replace("each case, twice", "each case; twice"));
  await does(change({ kind: "without", place: 2 }));
  await does(
    change({ kind: "reads", words: "We counted each", file: "manuscript/main.md", line: 3 }),
  );
  expect(first().point.claims[1]?.unsure?.signed).toBeNull();
  expect(readFileSync(SENT, "utf-8")).toContain("We counted each case twice.");
});

test("of words with a value in them an author vouches for the number, which they are shown", async () => {
  await does(change({ kind: "reads", words: "The mean age", file: "manuscript/main.md", line: 7 }));
  const claim = first().point.claims[2];
  expect(claim?.quote).toContain("{{results.age.mean}}");
  expect(claim?.unsure).toMatchObject({ filled: "The mean age, was 63.4 years.", signed: null });
  const finding = claim?.unsure?.finding as string;
  expect((await does({ kind: "word", finding, by: ANA })).how).toBe("done");
  await reads();
  expect(first().point.claims[2]?.unsure?.signed?.by).toBe(ANA);
});

test.runIf(HAS_PANDOC)(
  "the Word files that were sent, a paper and its supplement, open one",
  async () => {
    const word = (name: string, text: string) => {
      const path = join(elsewhere, name);
      expect(spawnSync("pandoc", ["-f", "markdown", "-o", path], { input: text }).status).toBe(0);
      return path;
    };
    const sent = [
      word("as sent 前.docx", "# Results\n\nWe counted each case twice.\n"),
      word("supplement.docx", "# More\n\nThen we asked again.\n"),
    ];
    expect((await does({ kind: "open", sent })).how).toBe("done");
    const round = rounds.state.told?.rounds[1];
    expect(round?.sent).toMatchObject({
      isKept: true,
      files: ["as sent 前.docx", "supplement.docx"],
    });
    const { point } = (round && listed(round)[0]) ?? {};
    const at = { round: 2, key: keyOf("reviewer-1", "1.1"), id: "1.1" };
    const its = { kind: "point", at, reviewer: "reviewer-1" } as const;
    expect(point?.id).toBe("1.1");
    const digest = () => rounds.state.told?.rounds[1]?.digest as string;
    const words = { comment: "Did you ask again?", answer: "We did, and say so." };
    await does({ ...its, digest: digest(), change: { kind: "words", words } });
    const reads = {
      kind: "reads",
      words: "Then we asked again.",
      file: "manuscript/main.md",
    } as const;
    await does({ ...its, digest: digest(), change: { ...reads, line: 5 } });
    // The supplement said it already.
    const after = rounds.state.told?.rounds[1];
    const [claim] = (after && listed(after)[0]?.point.claims) ?? [];
    expect(claim?.findings).not.toEqual([]);
    expect(claim?.unsure).toBeNull();
  },
);
