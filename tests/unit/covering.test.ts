// The covering letter of a paper: where it stands, followed as the files change, and its beginning.

import { expect, test } from "vitest";
import {
  CoveringLetters,
  type CoveringOf,
  canBegin,
  coveringOf,
  standingOf,
} from "../../src/send/covering.ts";
import { done, engine, project, ROOT, settled } from "../support/ai-use.ts";
import {
  ANOTHER,
  begun,
  COVERING_LETTER,
  found,
  GAPS,
  NO_JOURNAL,
  NONE,
  NUMBER,
  says,
  THERE,
  TITLE,
  told,
} from "../support/covering.ts";
import { ASKED, LETTER } from "../support/letter-journal.ts";
import { DOCUMENT } from "../support/shell.ts";

/** The page of a paper, once the engine has said this. */
async function read(json: ReturnType<typeof told> = NONE) {
  const one = engine();
  const open = project();
  const letter = new CoveringLetters(one.turns).of(ROOT);
  const leave = letter.enter(open);
  const answers = (now: ReturnType<typeof told>) => one.ends(says(now));
  await answers(json);
  return { ...one, open, letter, leave, answers };
}
const stands = (letter: CoveringOf) => standingOf(letter.state);
const codes = (letter: CoveringOf) => {
  const { stops = [], others = [] } = letter.state.told ?? {};
  return { stops: stops.map(({ code }) => code), others: others.map(({ code }) => code) };
};
const READ = { command: "covering-letter", values: { json: true }, folder: ROOT };
const BEGIN = { ...READ, values: { json: true, begin: true } };

test("it is the same for a folder however that is written, and another for another", () => {
  const all = new CoveringLetters(engine().turns);
  expect(all.of("c:\\papers\\論文\\")).toBe(all.of(ROOT));
  expect(all.of("C:/papers/two")).not.toBe(all.of(ROOT));
});

test("where it stands is read as the person comes, and nothing is begun", async () => {
  const { jobs, letter } = await read();
  // As the app's own, so that it gives way to what the person presses meanwhile.
  expect(jobs.map(({ job, own }) => [job, own])).toEqual([[READ, true]]);
  expect(stands(letter)).toEqual({ kind: "none" });
  expect(letter.state).toMatchObject({ doing: null, last: null, failed: null });
  expect(letter.state.told).toMatchObject({
    letter: { file: LETTER, isThere: false, journal: "An invented journal", round: null },
    asks: [ASKED],
  });
});

test("it is being read until the engine has answered", () => {
  const letter = new CoveringLetters(engine().turns).of(ROOT);
  letter.enter(project());
  expect(stands(letter)).toEqual({ kind: "reading" });
});

test("a paper with no journal has none, and the engine says why", async () => {
  const { letter } = await read(NO_JOURNAL);
  expect(stands(letter)).toEqual({ kind: "nowhere" });
  expect(letter.state.told).toMatchObject({
    letter: null,
    none: "there is no covering letter, and none can be begun until paper.yaml names the journal",
  });
});

test("it is done where nothing stops the pack, whatever else there is to look at", async () => {
  const { letter, answers } = await read(told());
  expect(stands(letter)).toEqual({ kind: "done" });
  void letter.look();
  await answers(found([TITLE]));
  expect(stands(letter)).toEqual({ kind: "done" });
  expect(codes(letter)).toEqual({ stops: [], others: ["letter-title-differs"] });
});

test("what stops the pack is told from what is only to look at, and counted", async () => {
  const { letter } = await read(found([TITLE, ...GAPS, NUMBER]));
  expect(stands(letter)).toEqual({ kind: "left", count: 3 });
  expect(codes(letter)).toEqual({
    stops: ["letter-gap", "letter-gap", "letter-unbound-number"],
    others: ["letter-title-differs"],
  });
});

test("it is read again when a file changes, as the app's own, and no longer once they left", async () => {
  const { jobs, open, letter, answers, leave } = await read(found(GAPS));
  await open.becomes({ changes: 1 });
  await answers(told());
  expect(jobs.map(({ own }) => own)).toEqual([true, true]);
  expect(stands(letter)).toEqual({ kind: "done" });
  leave();
  await open.becomes({ changes: 2 });
  expect(jobs).toHaveLength(2);
});

/** What the project says once something was saved in it: what was found before is old. */
const saved = () => ({ old: { next: true, check: true } });

test("after a save it is from before, and is read again, also where nothing is heard of the folder", async () => {
  const { jobs, open, letter, answers } = await read(told());
  expect(letter.state.old).toBe(false);
  await open.becomes(saved());
  expect(letter.state.old).toBe(true);
  expect(jobs).toHaveLength(2);
  // Saved once more meanwhile: what comes now is from before that, and it is read a third time.
  await open.becomes(saved());
  await answers(found([NUMBER]));
  expect(letter.state.old).toBe(true);
  await answers(found(GAPS));
  expect(jobs).toHaveLength(3);
  expect(letter.state.old).toBe(false);
  expect(stands(letter)).toEqual({ kind: "left", count: 2 });
});

test("while files change it is from before, and it is read once they are still", async () => {
  const { jobs, open, letter, answers } = await read(told());
  await open.becomes({ ...saved(), changing: true, changes: 1 });
  // The app saves something among them.
  await open.becomes(saved());
  expect(letter.state.old).toBe(true);
  expect(jobs).toHaveLength(1);
  await open.becomes({ ...saved(), changing: false, changes: 2 });
  await answers(told());
  expect(jobs).toHaveLength(2);
  expect(letter.state.old).toBe(false);
});

test("what the app itself finds in the project is no change of the letter", async () => {
  const { jobs, open, letter } = await read(told());
  // A file changed while the project was read, so what was found is old at once.
  await open.becomes({ ...saved(), report: {} as never });
  await open.becomes({ ...saved(), next: {} as never });
  await open.becomes({ old: { next: false, check: false } });
  expect(letter.state.old).toBe(false);
  expect(jobs).toHaveLength(1);
});

test("who comes again is told that it may be from before, until it is read", async () => {
  const { open, letter, answers, leave } = await read(told());
  leave();
  letter.enter(open);
  expect(letter.state.old).toBe(true);
  await answers(told());
  expect(letter.state.old).toBe(false);
});

test("a reading from before they came again does not put the older state back as of now", async () => {
  const { jobs, open, letter, answers, leave } = await read(told());
  void letter.look();
  leave();
  letter.enter(open);
  expect(jobs).toHaveLength(3);
  // The look from before, and then the one since they came.
  jobs[1]?.end(says(found([NUMBER])));
  await settled();
  expect(stands(letter)).toEqual({ kind: "left", count: 1 });
  expect(letter.state.old).toBe(true);
  await answers(told());
  expect(letter.state.old).toBe(false);
  expect(stands(letter)).toEqual({ kind: "done" });
});

test("a reading that gave way to what the person runs is made again after it", async () => {
  const { jobs, open, letter, answers, ends } = await read(found(GAPS));
  await open.becomes({ changes: 1 });
  await ends({ kind: "stopped" });
  expect(stands(letter)).toEqual({ kind: "left", count: 2 });
  await answers(told());
  expect(jobs).toHaveLength(3);
  expect(stands(letter)).toEqual({ kind: "done" });
});

test("one that could not be read is not known, and what was said before is kept for when it is", async () => {
  const { letter, ends, answers } = await read(found(GAPS));
  void letter.look();
  await ends(done(null, 2), "paper.yaml cannot be read");
  expect(stands(letter)).toEqual({ kind: "unknown" });
  expect(letter.state.failed).toMatchObject({ said: "paper.yaml cannot be read" });
  expect(codes(letter).stops).toHaveLength(2);
  void letter.look();
  await answers(told());
  expect(letter.state.failed).toBeNull();
  expect(stands(letter)).toEqual({ kind: "done" });
});

test("it is begun by one call alone, and what it still lacks is known at once", async () => {
  const { jobs, letter, answers } = await read();
  void letter.begin();
  expect(letter.state.doing).toBe("writing");
  // A second press while it is written begins nothing.
  void letter.begin();
  void letter.look();
  expect(jobs.slice(1).map(({ job, own }) => [job, own])).toEqual([[BEGIN, false]]);
  await answers(begun());
  expect(jobs).toHaveLength(2);
  expect(letter.state).toMatchObject({ doing: null, last: { kind: "begun" } });
  // The engine says `ok` of one that it has just begun, gaps and all.
  expect(stands(letter)).toEqual({ kind: "left", count: 2 });
});

test("that it was begun is said through the reading that its file brings, and not once they come again", async () => {
  const { letter, open, answers } = await read();
  void letter.begin();
  await answers(begun());
  await open.becomes({ changes: 1 });
  await answers(found(GAPS));
  expect(letter.state.last).toEqual({ kind: "begun" });
  letter.enter(open);
  expect(letter.state.last).toBeNull();
});

test("one that somebody else wrote meanwhile is left as it is, and is read", async () => {
  const { jobs, letter, answers } = await read();
  void letter.begin();
  await answers(ANOTHER);
  expect(letter.state.doing).toBe("answered");
  expect(jobs.at(-1)?.job).toEqual(READ);
  await answers(found([NUMBER]));
  expect(letter.state).toMatchObject({
    doing: null,
    last: { kind: "not", outcome: { exit: 2 } },
  });
  // What the engine finds is asked for, since it looks for nothing where it begins none.
  expect(stands(letter)).toEqual({ kind: "left", count: 1 });
});

test.each([
  ["it is there", found(GAPS), { kind: "begun" }],
  ["it is not", NONE, { kind: "not", outcome: { kind: "late" } }],
] as const)("with no answer, what is there says whether it was begun: %s", async (_, now, last) => {
  const { letter, ends, answers } = await read();
  void letter.begin();
  await ends({ kind: "late" });
  await answers(now);
  expect(letter.state.last).toMatchObject(last);
});

test.each([
  ["it is there", found(GAPS), { kind: "begun" }],
  ["it is not", NONE, { kind: "not", said: "results.json cannot be read" }],
] as const)(
  "nor does an end that cannot be read say that none was begun: %s",
  async (_, now, last) => {
    const { jobs, letter, ends, answers } = await read();
    void letter.begin();
    // The engine writes the letter first, and reads the paper's results after it.
    await ends(done(null, 2), "results.json cannot be read");
    expect(jobs.at(-1)?.job).toEqual(READ);
    await answers(now);
    expect(letter.state.last).toMatchObject(last);
  },
);

test("where such an end is all that comes, it is not known whether one was begun", async () => {
  const { letter, ends, open, answers } = await read();
  void letter.begin();
  await ends(done(null, 2), "results.json cannot be read");
  await ends(done(null, 2), "results.json cannot be read");
  expect(letter.state.last).toMatchObject({
    ...{ kind: "not-known", said: "results.json cannot be read" },
  });
  await open.becomes({ changes: 1 });
  await answers(found(GAPS));
  expect(letter.state.last).toEqual({ kind: "begun" });
});

test("where the engine took no such job, none was begun", async () => {
  const { letter, ends, answers } = await read();
  void letter.begin();
  await ends({ kind: "busy", command: "check", isElsewhere: true });
  await answers(found(GAPS));
  expect(letter.state.last).toMatchObject({ kind: "not", outcome: { kind: "busy" } });
});

test("where neither is known it says so, until it is", async () => {
  const { letter, ends, open, answers } = await read();
  void letter.begin();
  await ends({ kind: "lost" });
  await ends(done(null, 2));
  expect(letter.state.last).toMatchObject({ kind: "not-known", outcome: { kind: "lost" } });
  await open.becomes({ changes: 1 });
  await ends(done(null, 2));
  expect(letter.state.last).toMatchObject({ kind: "not-known" });
  await open.becomes({ changes: 2 });
  await answers(found(GAPS));
  expect(letter.state.last).toEqual({ kind: "begun" });
});

test.each([
  ["another document", { ...told(), schema: "manuscript-guard/check/1" }],
  ["a finding it cannot read", found([{ severity: "grave" }])],
  ["a letter that is not in order, and nothing against it", told({ ok: false })],
  ["a letter that is in order, and something against it", told({ findings: GAPS })],
  ["no letter, and not why", told({ ok: false, letter: { ...THERE, exists: false } })],
])("it takes nothing for an answer that is %s", (_, json) => {
  expect(coveringOf(done(json, json.ok ? 0 : 1))).toBeNull();
});

test("there is a line for it where the engine has the command, with both its switches", () => {
  const having = (commands: object[]) =>
    canBegin({ ...DOCUMENT, commands } as Parameters<typeof canBegin>[0]);
  expect(having([COVERING_LETTER])).toBe(true);
  expect(having([])).toBe(false);
  const { json } = COVERING_LETTER.arguments.properties;
  const older = { ...COVERING_LETTER, arguments: { ...COVERING_LETTER.arguments } };
  expect(having([{ ...older, arguments: { ...older.arguments, properties: { json } } }])).toBe(
    false,
  );
});
