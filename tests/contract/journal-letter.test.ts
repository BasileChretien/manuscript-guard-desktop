// A letter of a journal, divided and put in a round, against the pinned engine: the page reads what the
// engine gives, what the person makes of it is taken, and no line of it can be lost on the way.

import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join as pathOf } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type PinnedEngine, startPinnedEngine } from "../../scripts/pinned-engine.ts";
import { Turns } from "../../src/project/turns.ts";
import {
  type Division,
  join,
  leaveOut,
  rename,
  split,
  startsIn,
  whole,
} from "../../src/respond/division.ts";
import { JournalLetter } from "../../src/respond/journal-letter.ts";
import { COMMAND } from "../../src/respond/rounds.ts";
import { type Round, readRounds } from "../../src/respond/told.ts";
import { divided, LETTER } from "../support/journal-letter.ts";
import { StandInStore } from "../support/letters.ts";

const root = realpathSync.native(mkdtempSync(pathOf(tmpdir(), "manuscript-guard-test-論文 4-")));
const NOTE = pathOf(root, "revision/round-1.yaml");
/** The first start of an engine takes minutes on a busy computer. */
const LONG = 300_000;
let engine: PinnedEngine;
let letter: JournalLetter;

/** The last round, as the engine reads it now. */
async function round(): Promise<Round> {
  const job = { command: COMMAND, values: { json: true }, folder: root };
  const outcome = await engine.client.run(job, () => {}).ended;
  const told = outcome.kind === "done" ? readRounds(outcome.json) : null;
  return told?.rounds.at(-1) ?? expect.unreachable("no round was read");
}

const division = (): Division => letter.state.division ?? expect.unreachable("nothing is divided");
const at = (id: string) =>
  division().pieces.findIndex((one) => one.kind === "point" && one.id === id);
/** Each point of a round by its name, and the comment as the engine reads it. */
const points = ({ reviewers }: Round) =>
  reviewers.flatMap((by) => by.points.map(({ id, comment }) => `${by.id} ${id} ${comment}`));

beforeAll(async () => {
  engine = startPinnedEngine();
  const run = async (command: string, values: object) => {
    const job = { command, values: { ...values }, folder: root };
    expect(await engine.client.run(job, () => {}).ended).toMatchObject({ kind: "done", exit: 0 });
  };
  await run("init", { title: "An invented paper" });
  await run(COMMAND, { open: true });
  const { text } = engine.client;
  const quiet = { saving: () => () => {}, look: () => {} };
  letter = new JournalLetter(
    { text, run: new Turns(engine.client).run },
    new StandInStore(),
    quiet,
  );
  await letter.enter(root);
}, LONG);
afterAll(async () => {
  await engine.stop();
  rmSync(root, { recursive: true, force: true });
});

test("a pasted letter is divided as the tests of the page have it", async () => {
  await letter.paste(LETTER.replaceAll("\n", "\r\n"));
  expect(letter.state.failed).toBeNull();
  expect(whole(division())).toBe(LETTER);
  const told = ({ pieces }: { pieces: readonly object[] }) =>
    pieces.map((one) => {
      const { kind, text, reviewer, id, label } = one as Record<string, unknown>;
      return { kind, text, reviewer, id, label };
    });
  const invented = divided();
  expect(told(division())).toEqual(told({ pieces: invented.pieces as object[] }));
  const codes = (list: readonly { doubts: readonly object[] }[]) =>
    list.map(({ doubts }) => doubts.map((one) => (one as { code: string }).code));
  expect(codes(division().pieces)).toEqual(codes(invented.pieces as { doubts: object[] }[]));
});

test("what the person made of it goes in the round, in the reviewers' words", async () => {
  const begins = startsIn(division().pieces[at("1.1")] ?? expect.unreachable())[0]?.offset;
  letter.change(split(division(), at("1.1"), begins as number));
  letter.change(leaveOut(division(), at("1.0")));
  letter.change(rename(division(), at("2.1"), { reviewer: "editor", id: "E1" }));
  const before = await round();
  await letter.put(before);
  expect(letter.state).toMatchObject({ failed: null, entered: { round: 1, added: 4, kept: 0 } });
  // The empty point that the round began with is gone.
  expect(points(await round())).toEqual([
    "reviewer-1 1.1 Define a case.",
    "reviewer-1 1.1b Who was counted?",
    "reviewer-1 1.2 Say how the ages were taken.",
    "editor E1 年齢の記載がありません。平均も示してください。",
  ]);
});

test("a letter that is given twice adds nothing that is there, and says so", async () => {
  await letter.paste(LETTER);
  letter.change(join(division(), at("2.1") - 2));
  letter.change(leaveOut(division(), at("1.1")));
  letter.change(rename(division(), at("1.2"), { reviewer: "reviewer-3", id: "3.1" }));
  letter.change(leaveOut(division(), at("1.0")));
  await letter.put(await round());
  expect(letter.state).toMatchObject({ failed: null, entered: { added: 1, kept: 0 } });
});

test("a name that is there with other words is refused, and nothing is written", async () => {
  await letter.paste(LETTER);
  const before = readFileSync(NOTE);
  await letter.put(await round());
  expect(letter.state.failed).toMatchObject({ what: "entering", outcome: { kind: "refused" } });
  expect(readFileSync(NOTE)).toEqual(before);
  expect(letter.state.division).not.toBeNull();
});

test("a round that was saved since is not written", async () => {
  const before = await round();
  const saved = `${readFileSync(NOTE, "utf-8")}# a note of mine\n`;
  writeFileSync(NOTE, saved);
  await letter.put(before);
  expect(letter.state.failed).toEqual({ what: "changed" });
  expect(readFileSync(NOTE, "utf-8")).toBe(saved);
});

test("the engine takes no letter with a line missing", async () => {
  const { digest } = await round();
  const { pieces, ...more } = division();
  const params = { folder: root, digest, round: 1, text: LETTER };
  const answer = await engine.client.text("letter/enter", {
    ...params,
    divided: { ...more, pieces: pieces.slice(1) },
  });
  expect(answer).toMatchObject({ kind: "refused" });
});

test("a letter in a file is divided the same, and a file that is not there is said", async () => {
  const before = letter.state.division;
  const file = pathOf(root, "lettre reçue 手紙.txt");
  await letter.open(file);
  expect(letter.state.failed).toMatchObject({ what: "dividing", outcome: { kind: "done" } });
  const { printed } = letter.state.failed as { printed: string };
  expect(printed).toContain("does not exist");
  expect(letter.state.division).toBe(before);
  writeFileSync(file, LETTER);
  await letter.open(file);
  expect(letter.state.failed).toBeNull();
  expect(whole(division())).toBe(LETTER);
});
