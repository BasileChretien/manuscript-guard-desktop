// The points of a round, written from their page, against the pinned engine: what the person types comes
// back as they typed it, nothing else in the file changes, and a file that was saved meanwhile is not
// written over.

import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { type PinnedEngine, startPinnedEngine } from "../../scripts/pinned-engine.ts";
import { askedOf } from "../../src/commands/effects.ts";
import type { Capabilities, Command } from "../../src/engine/capabilities.ts";
import { Turns } from "../../src/project/turns.ts";
import { COMMAND, Rounds } from "../../src/respond/rounds.ts";
import { type Act, type Change, valuesOf, wentHow } from "../../src/respond/sent.ts";
import { keyOf, listed } from "../../src/respond/told.ts";
import { noLetters } from "../support/letters.ts";

const root = realpathSync.native(mkdtempSync(join(tmpdir(), "manuscript-guard-test-論文 3-")));
const NOTE = join(root, "revision/round-1.yaml");
const TEXT = "# Methods\n\nA case was an adult seen in the clinic.\n\n# Results\n\nWe counted.\n";
const WHO = "reviewer-1";
let engine: PinnedEngine;
let command: Command;
let rounds: Rounds;
/** The file of the round as it was opened. */
let opened: string;

beforeAll(async () => {
  engine = startPinnedEngine();
  const document = (await engine.client.capabilities()) as Capabilities;
  command = document.commands.find((one) => one.name === COMMAND) as Command;
  const values = { title: "An invented paper" };
  await engine.client.run({ command: "init", values, folder: root }, () => {}).ended;
  writeFileSync(join(root, "manuscript/main.md"), TEXT);
  rounds = new Rounds(new Turns(engine.client), noLetters());
  await rounds.sent.start(command, root, { kind: "open", sent: null });
  opened = readFileSync(NOTE, "utf-8");
});
afterAll(async () => {
  await engine.stop();
  rmSync(root, { recursive: true, force: true });
});
beforeEach(async () => {
  writeFileSync(NOTE, opened);
  await reads();
});

/** The page is come to, and the rounds are read. */
async function reads() {
  rounds.leave();
  rounds.enter(root);
  await expect.poll(() => rounds.state.doing, { timeout: 100_000 }).toBe(false);
}
const now = () => {
  const round = rounds.state.told?.rounds[0];
  if (!round) throw new Error("no round was read");
  return round;
};
const its = (id: string) => listed(now()).find(({ point }) => point.id === id)?.point;
const acting = (id: string, change: Change, digest = now().digest as string): Act => ({
  ...{ kind: "point", at: { round: 1, key: keyOf(WHO, id), id }, reviewer: WHO, digest, change },
});
/** Has the engine do it, as a press on the page does. */
async function does(act: Act) {
  await rounds.sent.start(command, root, act);
  const { run } = rounds.sent.desk.of(command);
  if (!run) throw new Error("nothing was run");
  return { how: wentHow(run), printed: run.printed };
}

test("nothing the page asks of a point goes out of the folder, so there is nothing to ask first", () => {
  const changes: Change[] = [
    { kind: "words", words: { comment: "a", answer: "b", why: "c" } },
    ...[{ kind: "add", comment: "a" } as const, { kind: "without", place: 1 } as const],
    { kind: "remove" },
  ];
  expect(changes.map((one) => askedOf(command, valuesOf(acting("1.1", one))))).toEqual(
    changes.map(() => null),
  );
});

test.each([
  ["several paragraphs", "We asked forty adults.\n\nEach was asked twice."],
  ["a list", "We did two things:\n\n- we asked again;\n- we counted: once, and # twice."],
  ["what reads as an option", "--remove is no word of ours"],
  ["a dash alone in front", "- We did."],
  ["what reads as a value of another kind", "no"],
  ["a number", "012"],
  ["signs of the file's own form", "a: b # c {d} [e] \"f\" 'g' | > & * ! % @ `h`"],
  ["other scripts", "症例は成人とした。\n\nالمرضى 😀"],
  ["a long line", `${"word ".repeat(300)}end`],
  // More than a command line of Windows holds.
  [
    "a long answer",
    Array.from({ length: 900 }, (_, n) => `Sentence ${n} of the answer.`).join("\n"),
  ],
])("an answer comes back as it was typed: %s", async (_, answer) => {
  expect(await does(acting("1.1", { kind: "words", words: { answer } }))).toMatchObject({
    how: "done",
  });
  expect(its("1.1")?.answer).toBe(answer);
  await reads();
  expect(its("1.1")?.answer).toBe(answer);
});

test("what the person did not change stays as it is in the file, and so does the rest of it", async () => {
  const note = "# A note of the authors' own, which stays.\n";
  writeFileSync(NOTE, note + opened);
  await reads();
  const was = its("1.1");
  await does(acting("1.1", { kind: "words", words: { why: "We have no such data." } }));
  expect(its("1.1")).toMatchObject({ comment: was?.comment, answer: was?.answer });
  expect(its("1.1")?.why).toBe("We have no such data.");
  expect(readFileSync(NOTE, "utf-8").startsWith(note)).toBe(true);
  // An empty one takes it out.
  await does(acting("1.1", { kind: "words", words: { why: "" } }));
  expect(its("1.1")?.why).toBe("");
  expect(readFileSync(NOTE, "utf-8")).not.toContain("We have no such data.");
});

test("a file that was saved since the page read it is not written over, and the page has it then", async () => {
  const digest = now().digest as string;
  const theirs = `${opened}# saved meanwhile\n`;
  writeFileSync(NOTE, theirs);
  const { how, printed } = await does(
    acting("1.1", { kind: "words", words: { answer: "Mine." } }, digest),
  );
  expect(how).toBe("not");
  expect(printed).toContain("changed");
  expect(readFileSync(NOTE, "utf-8")).toBe(theirs);
  await expect.poll(() => now().digest, { timeout: 100_000 }).not.toBe(digest);
  await does(acting("1.1", { kind: "words", words: { answer: "Mine." } }));
  expect(its("1.1")?.answer).toBe("Mine.");
  expect(readFileSync(NOTE, "utf-8")).toContain("# saved meanwhile");
});

test("a point is added with its comment, and taken out again", async () => {
  // The first that is added takes the place of the example that a new round begins with.
  await does(acting("1.1", { kind: "words", words: { answer: "Forty." } }));
  const comment = "How old were they?\n\nAnd the children?";
  expect((await does(acting("1.2", { kind: "add", comment }))).how).toBe("done");
  expect(its("1.2")).toMatchObject({ comment, answer: "", state: "unanswered" });
  expect((await does(acting("1.2", { kind: "remove" }))).how).toBe("done");
  expect(its("1.2")).toBeUndefined();
  expect(its("1.1")).toBeDefined();
  // The page does not offer to take out the only one.
  const { how, printed } = await does(acting("1.1", { kind: "remove" }));
  expect(how).toBe("not");
  expect(printed).toContain("it is the only point of the round");
});

test("a change is claimed no more by its place", async () => {
  const quotes = ["We counted.", "A case was an adult seen in the clinic."];
  const [head] = opened.split("reviewers:\n");
  const lines = [
    ...["reviewers:", `- id: ${WHO}`, "  points:"],
    ...["  - id: '1.1'", "    comment: Say how.", "    response: We now do.", "    changed:"],
    ...quotes.flatMap((quote) => ["    - kind: text", `      quote: ${quote}`]),
  ];
  writeFileSync(NOTE, `${head}${lines.join("\n")}\n`);
  await reads();
  expect(its("1.1")?.claims).toHaveLength(2);
  expect((await does(acting("1.1", { kind: "without", place: 1 }))).how).toBe("done");
  expect(its("1.1")?.claims.map(({ quote }) => quote)).toEqual([quotes[1]]);
});
