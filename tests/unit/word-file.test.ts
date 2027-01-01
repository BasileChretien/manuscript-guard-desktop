// A Word file that came back: it is asked what it brings with nothing written, and what was shown is
// written on the person's yes or not at all.

import { expect, test } from "vitest";
import { CoAuthors } from "../../src/co-authors/co-authors.ts";
import { bringsNew, namesIn, showsWord, type WordLook } from "../../src/co-authors/word-file.ts";
import { done, engine, project, ROOT, settled } from "../support/ai-use.ts";
import {
  ADA,
  approved,
  BLAISE,
  brings,
  IMPORTS,
  inWord,
  NOBODY_YET,
  noted,
  PRINT,
  reviews,
  stands,
  wrote,
} from "../support/co-authors.ts";
import { panelOf } from "../support/panel-answers.ts";
import { command } from "../support/shell.ts";

const FILE = "C:\\back\\paper.docx";
const LOOKS = { command: "import", values: { document: FILE, json: true }, folder: ROOT };
const WRITES = { ...LOOKS, values: { ...LOOKS.values, apply: true, agreed: PRINT } };

async function read({ showsWord: shows = true } = {}) {
  const one = engine();
  const all = new CoAuthors(one.turns, panelOf(one.turns));
  const people = all.of(ROOT);
  people.enter(project(), { showsWord: shows });
  const last = () => one.jobs.at(-1)?.job;
  const stand = async () => {
    await settled();
    await one.ends(stands(NOBODY_YET));
    await one.ends(approved());
    if (last()?.command === "review") await one.ends(reviews([]));
  };
  await stand();
  const drop = async (said: WordLook = brings(), exit = 1) => {
    people.take([FILE]);
    await settled();
    await one.ends(inWord(said, exit));
  };
  const yes = async () => {
    void people.putIn();
    await settled();
  };
  return { ...one, people, last, stand, drop, yes };
}

test("a Word file is asked what it brings, and nothing is written", async () => {
  const { drop, last, people } = await read();
  await drop();
  expect(last()).toEqual(LOOKS);
  expect(people.state.inWord).toMatchObject({ file: FILE, look: brings(), went: null });
  expect(people.state.word).toBeNull();
});

test("an engine that cannot be held to it is not asked, and the tool is led to", async () => {
  const { jobs, people } = await read({ showsWord: false });
  const before = jobs.length;
  people.take([FILE]);
  await settled();
  expect(jobs).toHaveLength(before);
  expect(people.state).toMatchObject({ word: FILE, inWord: null });
  expect(showsWord(IMPORTS)).toBe(true);
  expect(showsWord(command("import", "take a Word file back"))).toBe(false);
  expect(showsWord(null)).toBe(false);
});

test("the yes writes what was shown, and then where they stand is read", async () => {
  const { drop, ends, last, people, stand, yes } = await read();
  await drop();
  await yes();
  expect(last()).toEqual(WRITES);
  await ends(inWord(wrote(), 0));
  expect(people.state.inWord?.went).toBe("recorded");
  expect(last()).toMatchObject({ command: "checker", values: { verb: "status" } });
  await stand();
  // What is in the paper is not written twice.
  await yes();
  expect(last()).not.toEqual(WRITES);
});

test("where it is no more what was shown, nothing is written and the new one is there", async () => {
  const { drop, ends, last, people, stand, yes } = await read();
  await drop();
  await yes();
  const now = brings({ agreed: false, fingerprint: "b".repeat(16), changes: [] });
  await ends(inWord(now, 1));
  await stand();
  expect(people.state.inWord).toMatchObject({ look: now, went: "changed" });
  await yes();
  expect(last()).toEqual({ ...WRITES, values: { ...WRITES.values, agreed: "b".repeat(16) } });
});

test("a comment that could not be put on record is not said to be written", async () => {
  const { drop, ends, people, yes } = await read();
  const [record] = brings().records;
  if (!record) throw new Error("no record");
  await drop(brings({ changes: [] }), 0);
  await yes();
  const refused = "the record is open in another program";
  await ends(inWord(wrote({ changes: [], records: [{ ...record, new: [], refused }] }), 1));
  expect(people.state.inWord?.went).toBe("refused");
});

test("how the yes went is told also where another file came meanwhile, which waits", async () => {
  const { drop, ends, jobs, last, people, stand, yes } = await read();
  await drop();
  await yes();
  const another = ["C:\\back\\another.docx"];
  people.take(another);
  await settled();
  const now = brings({ agreed: false, fingerprint: "b".repeat(16), changes: [] });
  await ends(inWord(now, 1));
  await stand();
  expect(people.state).toMatchObject({
    inWord: { file: FILE, look: now, went: "changed" },
    waiting: another,
  });
  expect(jobs.filter(({ job }) => job.values.document === another[0])).toEqual([]);
  people.take(another);
  await settled();
  expect(people.state.waiting).toBeNull();
  expect(last()?.values).toMatchObject({ document: another[0] });
});

test("where the engine gave no answer to the yes, what was shown is no more agreed to", async () => {
  const { drop, ends, last, people, stand, yes } = await read();
  await drop();
  await yes();
  await ends({ kind: "lost" });
  await stand();
  expect(people.state.inWord).toMatchObject({ look: null, went: "not-known" });
  await yes();
  expect(last()).not.toEqual(WRITES);
});

test("where the engine refuses the yes, what it said is kept", async () => {
  const { drop, ends, people, yes } = await read();
  await drop();
  await yes();
  await ends(done(null, 2), "manuscript-guard: main.md could not be written\n");
  expect(people.state.inWord).toMatchObject({
    went: "refused",
    failed: { said: "manuscript-guard: main.md could not be written\n" },
  });
});

test("changes made to an older text are read all the same where the person asks, and written so", async () => {
  const { drop, ends, last, people, yes } = await read();
  await drop();
  void people.bringWord(FILE, true);
  await settled();
  const forced = { ...LOOKS, values: { ...LOOKS.values, force: true } };
  expect(last()).toEqual(forced);
  await ends(inWord(brings(), 1));
  await yes();
  expect(last()).toEqual({ ...WRITES, values: { ...WRITES.values, force: true } });
});

test("another file that comes meanwhile is the one that is shown", async () => {
  const { ends, last, people } = await read();
  people.take([FILE]);
  await settled();
  people.take(["C:\\back\\other.docx"]);
  await settled();
  await ends(inWord(brings(), 1));
  expect(people.state.inWord).toMatchObject({ file: "C:\\back\\other.docx", look: null });
  expect(last()?.values).toMatchObject({ document: "C:\\back\\other.docx" });
});

test("it is left as it is, but not while it is being written", async () => {
  const { drop, ends, people, yes } = await read();
  await drop();
  await yes();
  people.leaveWord();
  expect(people.state.inWord).not.toBeNull();
  await ends(inWord(wrote(), 0));
  const other = await read();
  await other.drop();
  other.people.leaveWord();
  expect(other.people.state.inWord).toBeNull();
});

test("each name in it is said once, and an empty one is none", () => {
  const comments = [noted(), noted({ key: "c2", by: ADA }), noted({ key: "c3", by: " " })];
  expect(namesIn(brings({ comments }))).toEqual([ADA, BLAISE]);
  expect(namesIn(brings({ changed_by: [], comments: [] }))).toEqual([]);
});

test("there is something to write in a change, a new comment, an answer or a reply, and not otherwise", () => {
  const nothing = { changes: [], records: [] };
  const [record] = brings().records;
  if (!record) throw new Error("no record");
  const kept = { ...record, new: [], kept: 2 };
  const answer = { finding: "F1", closes: true, says: "done" };
  expect(bringsNew(brings(nothing))).toBe(false);
  expect(bringsNew(brings({ ...nothing, records: [kept] }))).toBe(false);
  expect(bringsNew(brings({ ...nothing, records: [{ ...record, refused: "no" }] }))).toBe(false);
  expect(bringsNew(brings({ ...nothing, records: [{ ...kept, extended: ["c0"] }] }))).toBe(true);
  expect(bringsNew(brings({ ...nothing, answers: [{ ...answer, closes: false }] }))).toBe(false);
  expect(bringsNew(brings({ ...nothing, answers: [answer] }))).toBe(true);
  const reply = { entry: "Smith 2020", by: ADA, text: "yes" };
  expect(bringsNew(brings({ ...nothing, reference_replies: [reply] }))).toBe(true);
  expect(bringsNew(brings({ changes: [] }))).toBe(true);
});
