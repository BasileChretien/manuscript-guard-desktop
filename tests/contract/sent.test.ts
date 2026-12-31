// A round that is opened from the page, and one that is given what was sent, against the pinned engine:
// what the page promises of the folder that is given, of what was there already and of a refusal.

import {
  cpSync,
  mkdirSync,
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
import { askedOf } from "../../src/commands/effects.ts";
import type { Capabilities, Command } from "../../src/engine/capabilities.ts";
import { Turns } from "../../src/project/turns.ts";
import { COMMAND, Rounds } from "../../src/respond/rounds.ts";
import { type Act, isKeptIn, openedIn, valuesOf, wentHow } from "../../src/respond/sent.ts";
import { noLetters } from "../support/letters.ts";

const all = realpathSync.native(mkdtempSync(join(tmpdir(), "manuscript-guard-test-論文 2-")));
const root = join(all, "now");
/** The project as it was sent, and a folder that holds none. */
const before = join(all, "sent 前");
const other = join(all, "other");
const NOTE = join(root, "revision/round-1.yaml");
const SENT = "# Results\n\nWe counted.\n";
const NOW = "# Results\n\nWe counted each case twice.\n";
let engine: PinnedEngine;
let command: Command;
let rounds: Rounds;

beforeAll(async () => {
  for (const one of [root, before, other]) mkdirSync(one);
  engine = startPinnedEngine();
  const document = (await engine.client.capabilities()) as Capabilities;
  command = document.commands.find((one) => one.name === COMMAND) as Command;
  const values = { title: "An invented paper" };
  await engine.client.run({ command: "init", values, folder: before }, () => {}).ended;
  writeFileSync(join(before, "manuscript/main.md"), SENT);
  cpSync(before, root, { recursive: true });
  writeFileSync(join(root, "manuscript/main.md"), NOW);
  rounds = new Rounds(new Turns(engine.client), noLetters());
});
afterAll(async () => {
  await engine.stop();
  rmSync(all, { recursive: true, force: true });
});

/** All the files of a folder, with what is in each. */
const files = (folder: string) =>
  readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((one) => one.isFile())
    .map((one) => join(one.parentPath, one.name))
    .map((path) => [path, readFileSync(path, "utf-8")]);

/** Has the engine do it, as a press on the page does. */
async function does(act: Act) {
  await rounds.sent.start(command, root, act);
  const { run } = rounds.sent.desk.of(command);
  if (!run) throw new Error("nothing was run");
  const kept = act.kind === "give" ? isKeptIn(run, act.round) : null;
  return { how: wentHow(run), printed: run.printed, opened: openedIn(run), kept };
}

/** The round is as an older version left it: it says what it was opened for, and has no copy. */
function older(number: number) {
  const path = join(root, `revision/round-${number}.yaml`);
  const note = readFileSync(path, "utf-8");
  const old = note.replace(/submitted_copy:\n(?: {2}.*\n)+submitted_sha256: .*\n/, "");
  expect(old).not.toBe(note);
  writeFileSync(path, old);
  rmSync(join(root, `revision/round-${number}`), { recursive: true });
}

const ACTS: Act[] = [
  { kind: "open", sent: null },
  { kind: "open", sent: before },
  { kind: "give", round: 1, sent: before },
];

test("nothing the page asks for goes out of the folder, so there is nothing to ask first", () => {
  expect(ACTS.map((act) => askedOf(command, valuesOf(act)))).toEqual([null, null, null]);
  expect(command.arguments.properties.sent?.["x-path"]).toEqual(["read", "folder"]);
});

test("a folder that is no project is refused, with why, and nothing is written", async () => {
  const [was, held] = [files(root), files(other)];
  const { how, printed } = await does({ kind: "open", sent: other });
  expect(how).toBe("not");
  expect(printed).toContain("holds no paper.yaml");
  // What is for a program to read is not for the person.
  expect(printed).not.toContain("manuscript-guard/respond/1");
  expect(files(root)).toEqual(was);
  expect(files(other)).toEqual(held);
  expect(rounds.state.told).toEqual({ isComplete: false, rounds: [] });
});

test("a round is opened from the project as it was sent, in which nothing is changed", async () => {
  const held = files(before);
  const { how, opened } = await does({ kind: "open", sent: before });
  expect([how, opened]).toEqual(["done", 1]);
  expect(files(before)).toEqual(held);
  expect(readFileSync(join(root, "revision/round-1/submitted/main.md"), "utf-8")).toBe(SENT);
  expect(readFileSync(join(root, "manuscript/main.md"), "utf-8")).toBe(NOW);
  // As the page says of it: one point as an example, and today as the day.
  const today = new Date();
  const day = [today.getFullYear(), today.getMonth() + 1, today.getDate()]
    .map((one) => String(one).padStart(2, "0"))
    .join("-");
  expect(rounds.state.told?.rounds).toMatchObject([
    {
      ...{ round: 1, received: day, sent: { isKept: true } },
      reviewers: [{ points: [{ id: "1.1", state: "unanswered" }] }],
    },
  ]);
});

test("another round leaves the first as it is, and keeps the text as it is saved", async () => {
  const first = () => files(root).filter(([path]) => path?.includes("round-1"));
  const was = first();
  expect(was).toHaveLength(2);
  const { how, opened } = await does({ kind: "open", sent: null });
  expect([how, opened]).toEqual(["done", 2]);
  expect(first()).toEqual(was);
  expect(readFileSync(join(root, "revision/round-2/submitted/main.md"), "utf-8")).toBe(NOW);
});

test("a text goes to the round that was opened for it, wherever it was asked for", async () => {
  older(1);
  older(2);
  const was = readFileSync(NOTE, "utf-8");
  const { how, kept, printed } = await does({ kind: "give", round: 1, sent: root });
  // The engine did what it was asked, and this round still has none.
  expect([how, kept]).toEqual(["done", false]);
  expect(printed).toContain("round 2 now keeps the manuscript as it was sent");
  expect(rounds.state.told?.rounds).toMatchObject([
    { round: 1, sent: { isKept: false } },
    { round: 2, sent: { isKept: true } },
  ]);
  expect(readFileSync(NOTE, "utf-8")).toBe(was);
});

test("a round with no copy is given the text it was opened for, and no other", async () => {
  rmSync(join(root, "revision/round-2.yaml"));
  rmSync(join(root, "revision/round-2"), { recursive: true });

  const was = files(root);
  const wrong = await does({ kind: "give", round: 1, sent: root });
  expect(wrong.how).toBe("not");
  expect(wrong.printed).toContain("round 1 records other text for main.md");
  expect(files(root)).toEqual(was);
  expect(rounds.state.told?.rounds).toMatchObject([{ round: 1, sent: { isKept: false } }]);

  const right = await does({ kind: "give", round: 1, sent: before });
  expect([right.how, right.kept]).toEqual(["done", true]);
  expect(rounds.state.told?.rounds).toMatchObject([{ round: 1, sent: { isKept: true } }]);
  expect(readFileSync(join(root, "revision/round-1/submitted/main.md"), "utf-8")).toBe(SENT);
});

test("an engine that stops on an error of its own does not say how the rounds are", async () => {
  rmSync(join(root, "revision"), { recursive: true });
  writeFileSync(join(root, "revision"), "a file where the folder is to be");
  const { how, opened } = await does({ kind: "open", sent: null });
  expect([how, opened]).toEqual(["unsure", null]);
});
