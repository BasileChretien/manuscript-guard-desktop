// The words that a person selects in the text, as a change that their answer claims, against the pinned
// engine: it quotes the whole sentences they stand in, from the file as the page sees it, and the page then
// finds what it wrote.

import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { type PinnedEngine, startPinnedEngine } from "../../scripts/pinned-engine.ts";
import { askedOf } from "../../src/commands/effects.ts";
import type { Capabilities, Command } from "../../src/engine/capabilities.ts";
import { Turns } from "../../src/project/turns.ts";
import { COMMAND, Rounds } from "../../src/respond/rounds.ts";
import { type Act, valuesOf, wentHow } from "../../src/respond/sent.ts";
import { keyOf, listed } from "../../src/respond/told.ts";
import { analysed } from "../support/analysis.ts";
import { noLetters } from "../support/letters.ts";

const root = realpathSync.native(mkdtempSync(join(tmpdir(), "manuscript-guard-test-論文 4-")));
const MAIN = "manuscript/main.md";
const NOTE = join(root, "revision/round-1.yaml");
const SENT = "# Methods\n\nWe counted.\n\n# Results\n\nWe counted.\n";
const WHO = "reviewer-1";
let engine: PinnedEngine;
let command: Command;
let rounds: Rounds;
let opened: string;

beforeAll(async () => {
  engine = startPinnedEngine();
  const document = (await engine.client.capabilities()) as Capabilities;
  command = document.commands.find((one) => one.name === COMMAND) as Command;
  const values = { title: "An invented paper" };
  await engine.client.run({ command: "init", values, folder: root }, () => {}).ended;
  await analysed(root);
  writeFileSync(join(root, MAIN), SENT);
  rounds = new Rounds(new Turns(engine.client), noLetters());
  await rounds.sent.start(command, root, { kind: "open", sent: null });
  opened = readFileSync(NOTE, "utf-8");
});
/** The act by which the point is given this answer. */
const answers = (digest: string): Act => ({
  ...{ kind: "point", at: { round: 1, key: keyOf(WHO, "1.1"), id: "1.1" }, reviewer: WHO, digest },
  change: { kind: "words", words: { comment: "How many?", answer: "We now say it." } },
});
afterAll(async () => {
  await engine.stop();
  rmSync(root, { recursive: true, force: true });
});
beforeEach(() => writeFileSync(NOTE, opened));

/** The rounds as they are now, once the text is this. */
function now(text: string) {
  writeFileSync(join(root, MAIN), text);
  return reads();
}
async function reads() {
  rounds.leave();
  rounds.enter(root);
  await expect.poll(() => rounds.state.doing, { timeout: 100_000 }).toBe(false);
  const round = rounds.state.told?.rounds[0];
  if (!round) throw new Error("no round was read");
  return round;
}
const acting = (digest: string, words: string, line: number): Act => ({
  ...{ kind: "point", at: { round: 1, key: keyOf(WHO, "1.1"), id: "1.1" }, reviewer: WHO, digest },
  change: { kind: "reads", words, file: MAIN, line },
});
/** The person selects these words where they stand last, and presses the button. */
async function claims(text: string, words: string) {
  const { digest } = await now(text);
  const line = text.slice(0, text.lastIndexOf(words)).split("\n").length;
  await rounds.sent.start(command, root, acting(digest as string, words, line));
  const { run } = rounds.sent.desk.of(command);
  if (!run) throw new Error("nothing was run");
  const [round] = rounds.state.told?.rounds ?? [];
  const point = round && listed(round)[0]?.point;
  const { claims = [], state } = point ?? {};
  return { how: wentHow(run), printed: run.printed, claims, state };
}

test("nothing it asks for goes out of the folder, so there is nothing to ask first", () => {
  expect(askedOf(command, valuesOf(acting("0".repeat(64), "a", 1)))).toBeNull();
});

test("a part of a sentence is quoted as the whole one, in the section it is in", async () => {
  const text = SENT.replace(/We counted\.\n$/, "We asked forty adults. Each was counted twice.\n");
  const got = await claims(text, "counted twice");
  expect(got.how).toBe("done");
  expect(got.claims).toMatchObject([
    { kind: "text", quote: "Each was counted twice.", section: "Results", findings: [] },
  ]);
});

test("words that stand in two places are those of the line they were selected in", async () => {
  const got = await claims(SENT, "We counted.");
  expect(got.how).toBe("done");
  expect(got.claims).toMatchObject([{ quote: "We counted.", section: "Results" }]);
});

test("words that are not new are claimed all the same, and refused once the point is answered", async () => {
  const got = await claims(SENT, "We counted.");
  // The engine looks at no claim of a point without an answer, which the page says.
  expect(got).toMatchObject({ how: "done", claims: [{ findings: [] }], state: "unanswered" });
  await rounds.sent.start(command, root, answers(rounds.state.told?.rounds[0]?.digest as string));
  const [round] = rounds.state.told?.rounds ?? [];
  const point = round && listed(round)[0]?.point;
  expect(point?.state).toBe("refused");
  expect(point?.claims[0]?.findings).not.toHaveLength(0);
});

test("a value in the words is written as its code, as the file has it", async () => {
  const sentence = "The mean age was {{results.age.mean}} years.";
  const got = await claims(`${SENT}\n${sentence}\n`, "age was {{results.age.mean}}");
  expect(got.how).toBe("done");
  expect(readFileSync(NOTE, "utf-8")).toContain(sentence);
  expect(got.claims).toHaveLength(1);
});

test("words that begin as an option does, or go over two paragraphs, are taken as they are", async () => {
  const text = `${SENT}\n--- and so on, we asked again.\n\nThen we stopped.\n`;
  const got = await claims(text, "--- and so on, we asked again.\n\nThen we stopped.");
  // Whether the engine quotes them or refuses them, it is not for want of understanding the request.
  expect(got.printed).not.toMatch(/usage:|unrecognized|expected one argument/);
  expect(["done", "not"]).toContain(got.how);
});

test("a file with the line ends of Windows has the same lines, as the editor shows it", async () => {
  const text = `${SENT}\nWe asked\nforty adults.\n`;
  writeFileSync(join(root, MAIN), text.replaceAll("\n", "\r\n"));
  const { digest } = await reads();
  await rounds.sent.start(command, root, acting(digest as string, "asked\nforty", 9));
  const { run } = rounds.sent.desk.of(command);
  expect(run && wentHow(run)).toBe("done");
  const [round] = rounds.state.told?.rounds ?? [];
  expect(round && listed(round)[0]?.point.claims).toMatchObject([
    { quote: "We asked forty adults.", section: "Results" },
  ]);
});

test("words that the file has not are refused, with why, and nothing is written", async () => {
  const got = await claims(SENT, "never written");
  expect(got.how).toBe("not");
  expect(got.printed).not.toBe("");
  expect(readFileSync(NOTE, "utf-8")).toBe(opened);
});
