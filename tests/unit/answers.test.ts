// What an author answers to a point: what the engine is asked to write, what stays of what was typed, and
// when the page may say that an answer is saved.

import { expect, test } from "vitest";
import type { Job, JobEvent, Outcome } from "../../src/engine/client.ts";
import { type Act, type Answers, actOf, begun, missingOf } from "../../src/panel/answers.ts";
import { Panel } from "../../src/panel/panel.ts";
import type { Answer, Point, Told } from "../../src/panel/told.ts";
import { pointsOf } from "../../src/panel/told.ts";
import { Turns } from "../../src/project/turns.ts";
import { Providers } from "../../src/settings/providers.ts";
import { StandInKeys } from "../support/keys.ts";
import { digest, FIRST, raised, reading, SECOND, TOLD } from "../support/panel-rounds.ts";

const FOLDER = "C:/papers/論文";
const FILE = "review/round-2/statistics.yaml";
const done = (json: unknown, exit = 0): Outcome => ({ kind: "done", exit, line: [], json });
const settled = () => new Promise((then) => setTimeout(then));

const ANSWER: Answer = {
  resolution: "Two of us counted.",
  resolved_on: "2026-12-31",
  overridden: null,
  overridden_by: null,
};
const written = (given: object = {}) => ({
  schema: "manuscript-guard/review-answer/1",
  ...{ file: FILE, digest: digest("c"), id: "s1", place: 1, changed: true },
  ...{ answer: ANSWER, instead: null },
  ...given,
});
const AUTHORS = {
  schema: "manuscript-guard/approve/1",
  authors: [
    { name: "Ada Example", as: "0000-0002-1825-0097" },
    { name: "Li Wei", as: null },
  ],
};

/** An engine whose jobs the test ends, one by one, and one job at a time. */
function engine() {
  const jobs: (Job & { say: (text: string) => void; end: (outcome: Outcome) => void })[] = [];
  const run = (job: Job, on: (event: JobEvent) => void) => {
    const { promise: ended, resolve: end } = Promise.withResolvers<Outcome>();
    const say = (text: string) => on({ kind: "output", stream: "stderr", text } as JobEvent);
    jobs.push({ ...job, say, end });
    return { ended, stop: () => end({ kind: "stopped" }) };
  };
  const last = () => {
    const job = jobs.at(-1);
    if (!job) throw new Error("nothing was run");
    return job;
  };
  /** Ends the last job, once it is there. */
  const ends = async (outcome: Outcome, said = "") => {
    await settled();
    if (said !== "") last().say(said);
    last().end(outcome);
    await settled();
  };
  return { run, jobs, last, ends };
}

/** A page that has told what the readers wrote. */
async function page(told: Told = TOLD) {
  const stand = engine();
  const turns = new Turns(stand);
  const panel = new Panel(turns, new Providers(turns, new StandInKeys()));
  const { answers, wrote } = panel;
  const looked = wrote.look(FOLDER);
  await stand.ends(done(told));
  await looked;
  const point = (id: string, round = 1): Point => {
    const all = wrote.state.told?.rounds.flatMap((one) => pointsOf(one)) ?? [];
    const its = all.filter(({ raised, record }) =>
      record.file.includes(`round-${round + 1}/`) ? raised.id === id : false,
    );
    if (!its[0]) throw new Error(`no ${id}`);
    return its[0];
  };
  return { ...stand, panel, answers, wrote, point };
}
const DONE: Act = { kind: "done", words: ANSWER.resolution ?? "" };
const typed = (answers: Answers, { mark }: Point) => answers.of(FOLDER, mark);

test("each answer is asked for with the record it was shown in, and the point's place there", async () => {
  const { answers, jobs, ends, point } = await page();
  const its = { in_: FILE, record_digest: digest("a"), json: true };
  const begins = jobs.length;
  void answers.write(FOLDER, point("s1"), DONE);
  await settled();
  expect(jobs[begins]).toMatchObject({ command: "review", folder: FOLDER });
  expect(jobs[begins]?.values).toEqual({ answer: "s1", place: 1, done: DONE.words, ...its });
  await ends(done(written()));
  await ends(done(TOLD));
  void answers.write(FOLDER, point("s2"), { kind: "leave", words: "No.", by: "0000-0002" });
  await settled();
  expect(jobs.at(-1)?.values).toEqual({
    ...{ answer: "s2", place: 2, leave: "No.", as_: "0000-0002", ...its },
  });
  await ends(done(written({ id: "s2", place: 2 })));
  await ends(done(TOLD));
  void answers.write(FOLDER, point("s3"), { kind: "back" });
  await settled();
  expect(jobs.at(-1)?.values).toEqual({ answer: "s3", place: 3, take_back: true, ...its });
});

test("what is missing is said, and nothing is asked for before it is there", () => {
  const none = begun(null);
  expect(missingOf(none)).toEqual({ kind: true, words: false, by: false });
  expect(actOf(none)).toBeNull();
  const left = { ...none, kind: "leave" as const, done: "Of the other kind.", leave: "  " };
  expect(missingOf(left)).toEqual({ kind: false, words: true, by: true });
  expect(actOf(left)).toBeNull();
  expect(actOf({ ...left, leave: " No.\n" })).toBeNull();
  expect(actOf({ ...left, leave: " No.\n", by: "Ada" })).toEqual({
    ...{ kind: "leave", words: "No.", by: "Ada" },
  });
  // Nobody is asked who decides what was done: the record has no place for it.
  expect(actOf({ ...none, kind: "done", done: "Yes." })).toEqual({ kind: "done", words: "Yes." });
});

test("a form begins with the answer there is, but for who decides, which is asked each time", () => {
  expect(begun(ANSWER)).toEqual({ kind: "done", done: "Two of us counted.", leave: "", by: null });
  const left = { ...ANSWER, resolution: null, overridden: "No.", overridden_by: "Ada Example" };
  expect(begun(left)).toEqual({ kind: "leave", done: "", leave: "No.", by: null });
});

test("an answer is on the page at once, and the next goes with the digest the file then has", async () => {
  const { answers, wrote, panel, jobs, ends, point } = await page();
  answers.type(FOLDER, point("s1").mark, { ...begun(null), kind: "done", done: "Two of us." });
  const saved = answers.write(FOLDER, point("s1"), DONE);
  expect(panel.held).toBe(true);
  await ends(done(written()));
  expect(await saved).toBe(true);
  expect(point("s1").raised).toMatchObject({ answered: true, answer: ANSWER });
  expect(point("s1").record.digest).toBe(digest("c"));
  expect(typed(answers, point("s1"))).toBeNull();
  expect(answers.state.last?.how).toEqual({ kind: "written" });
  // No other reader's file is said to have changed.
  expect(point("a2").record.digest).toBe(digest("b"));
  // The app reads all of it again by itself, and that holds nobody up.
  expect(jobs.at(-1)?.values).toEqual({ json: true });
  expect(panel.held).toBe(false);
  expect(wrote.state.doing).toBe(false);
  void answers.write(FOLDER, point("s2"), DONE);
  await settled();
  // What the app asked by itself gave way.
  expect(jobs.at(-1)?.values).toMatchObject({ answer: "s2", record_digest: digest("c") });
  await ends(done(written({ id: "s2", place: 2, digest: digest("d") })));
  expect(jobs.at(-1)?.values).toEqual({ json: true });
  await ends(done({ ...TOLD, rounds_complete: 1 }));
  expect(wrote.state.told?.rounds_complete).toBe(1);
  expect(jobs).toHaveLength(5);
});

test("two points of one name are told apart by their place", async () => {
  const [reviewer] = SECOND.reviewers;
  if (!reviewer) throw new Error("no reviewer");
  const twins = reading("mistral/large", [raised("s1"), raised("s1", { finding: "Another." })]);
  const rounds = [{ ...SECOND, reviewers: [{ ...reviewer, readings: [twins] }] }];
  const { answers, wrote, jobs, ends } = await page({ ...TOLD, rounds });
  const [first, second] = wrote.state.told?.rounds.flatMap((one) => pointsOf(one)) ?? [];
  if (!first || !second) throw new Error("no two");
  answers.type(FOLDER, second.mark, { ...begun(null), kind: "done", done: "Of the second." });
  expect(typed(answers, first)).toBeNull();
  void answers.write(FOLDER, second, DONE);
  await settled();
  expect(jobs.at(-1)?.values).toMatchObject({ answer: "s1", place: 2 });
  await ends(done(written({ place: 2 })));
  const now = wrote.state.told?.rounds.flatMap((one) => pointsOf(one)) ?? [];
  expect(now.map((one) => one.raised.answered)).toEqual([false, true]);
});

test("a refusal writes nothing, has the engine's words, and leaves what was typed", async () => {
  const { answers, ends, point } = await page();
  const words = { ...begun(null), kind: "done" as const, done: "Two of us counted." };
  answers.type(FOLDER, point("s1").mark, words);
  const saved = answers.write(FOLDER, point("s1"), DONE);
  await ends(done(null, 2), "a comment on line 9 of the file stands there\n");
  expect(await saved).toBe(false);
  await ends(done(TOLD));
  expect(answers.state.last?.how).toMatchObject({
    ...{ kind: "refused", why: "engine", said: "a comment on line 9 of the file stands there\n" },
  });
  expect(typed(answers, point("s1"))).toEqual(words);
  expect(point("s1").raised.answered).toBe(false);
});

test("where somebody else wrote in the file meanwhile, that is said, and both are there", async () => {
  const { answers, ends, point } = await page();
  const words = { ...begun(null), kind: "done" as const, done: "Two of us counted." };
  answers.type(FOLDER, point("s1").mark, words);
  void answers.write(FOLDER, point("s1"), DONE);
  await ends(done(null, 2), "statistics.yaml has changed since it was read");
  const theirs = { ...ANSWER, resolution: "Of a co-author." };
  const [first, second] = [FIRST, SECOND].map((one) => structuredClone(one));
  const now = second?.reviewers[0]?.readings[0];
  if (!first || !second || !now?.raised[0]) throw new Error("no reading");
  now.digest = digest("e");
  now.raised[0] = { ...now.raised[0], answered: true, answer: theirs };
  await ends(done({ ...TOLD, rounds: [first, second] }));
  expect(answers.state.last?.how).toMatchObject({ kind: "refused", why: "changed" });
  expect(point("s1").raised.answer).toEqual(theirs);
  expect(typed(answers, point("s1"))).toEqual(words);
  // Once it is shown, the next try is held to what it says now.
  expect(point("s1").record.digest).toBe(digest("e"));
});

const CUT: Outcome[] = [{ kind: "stopped" }, { kind: "late" }, done(null, 3), done(null)];

test.each(CUT)("one that ended as %j is not said to be saved, nor not to be", async (ending) => {
  const { answers, ends, point } = await page();
  answers.type(FOLDER, point("s1").mark, { ...begun(null), kind: "done", done: "Two of us." });
  const saved = answers.write(FOLDER, point("s1"), DONE);
  await ends(ending);
  expect(await saved).toBe(false);
  expect(answers.state.last?.how).toMatchObject({ kind: "refused", why: "not-known" });
  await ends(done(TOLD));
  expect(answers.state.last?.how).toMatchObject({ kind: "refused", why: "not-known" });
  expect(typed(answers, point("s1"))).not.toBeNull();
});

test("it is said to be, once the file has it", async () => {
  const { answers, ends, point } = await page();
  answers.type(FOLDER, point("s1").mark, { ...begun(null), kind: "done", done: DONE.words });
  void answers.write(FOLDER, point("s1"), DONE);
  await ends({ kind: "late" });
  const now = structuredClone(TOLD);
  const its = now.rounds[1]?.reviewers[0]?.readings[0];
  if (!its?.raised[0]) throw new Error("no reading");
  its.raised[0] = { ...its.raised[0], answered: true, answer: ANSWER };
  its.digest = digest("c");
  await ends(done(now));
  expect(answers.state.last?.how).toEqual({ kind: "written" });
  expect(typed(answers, point("s1"))).toBeNull();
});

test.each<Outcome>([
  { kind: "busy", command: "check", isElsewhere: true },
  { kind: "refused", said: "no" },
  { kind: "stopped", isUnbegun: true },
])(
  "one that never began, as %j, is said not to be saved, and nothing is read again",
  async (ending) => {
    const { answers, jobs, ends, point } = await page();
    void answers.write(FOLDER, point("s1"), DONE);
    await ends(ending);
    expect(answers.state.last?.how).toMatchObject({ kind: "refused", why: "engine" });
    expect(jobs).toHaveLength(2);
  },
);

test("what is typed while an answer is being saved is no part of it, and stays", async () => {
  const { answers, ends, point } = await page();
  const { mark } = point("s1");
  const words = { ...begun(null), kind: "done" as const, done: "Two of us counted." };
  answers.type(FOLDER, mark, words);
  void answers.write(FOLDER, point("s1"), DONE);
  answers.type(FOLDER, mark, { ...words, done: "Two of us counted, twice." });
  await ends(done(written()));
  expect(typed(answers, point("s1"))?.done).toBe("Two of us counted, twice.");
});

test("an answer that is taken back is in the form again, for the next one", async () => {
  const { answers, ends, point } = await page();
  const a1 = point("a1");
  void answers.write(FOLDER, a1, { kind: "back" });
  const instead = "The sentence is about an earlier trial.";
  await ends(done(written({ file: a1.record.file, id: "a1", place: 1, answer: null, instead })));
  expect(point("a1").raised).toMatchObject({ answered: false, answer: null });
  expect(typed(answers, a1)).toEqual({ kind: "leave", done: "", leave: instead, by: null });
});

test("what was typed there already is not taken away by that", async () => {
  const { answers, ends, point } = await page();
  const a1 = point("a1");
  const words = { ...begun(null), kind: "done" as const, done: "The sentence is gone." };
  answers.type(FOLDER, a1.mark, words);
  void answers.write(FOLDER, a1, { kind: "back" });
  await ends(done(written({ file: a1.record.file, place: 1, answer: null, instead: "Old." })));
  expect(typed(answers, a1)).toEqual(words);
});

test("one is written at a time, none where the file could not be read, and none beside other work", async () => {
  const { panel, answers, wrote, jobs, ends, point } = await page();
  void answers.write(FOLDER, point("s1"), DONE);
  expect(await answers.write(FOLDER, point("s2"), DONE)).toBe(false);
  await Promise.all([wrote.look(FOLDER), panel.look(FOLDER)]);
  expect(jobs).toHaveLength(2);
  await ends(done(written()));
  await ends(done(TOLD));
  const unread = { ...point("s1"), record: { file: FILE, digest: null } };
  expect(await answers.write(FOLDER, unread, DONE)).toBe(false);
  expect(jobs).toHaveLength(3);
});

test("what is typed is of its paper, however its folder is written", async () => {
  const { answers, point } = await page();
  const { mark } = point("s1");
  const words = { ...begun(null), kind: "done" as const, done: "Two of us." };
  answers.type(FOLDER, mark, words);
  expect(answers.of("c:\\papers\\論文\\", mark)).toEqual(words);
  expect(answers.of("C:/papers/another", mark)).toBeNull();
  expect(answers.typedIn("C:/papers/another")).toEqual([]);
  answers.drop("c:\\papers\\論文\\", mark);
  expect(answers.typedIn(FOLDER)).toEqual([]);
});

test("the authors are asked for by themselves, and again each time, with the last kept meanwhile", async () => {
  const { panel, answers, jobs, ends } = await page();
  void answers.askAuthors(FOLDER);
  expect(answers.state.authors).toMatchObject({ folder: FOLDER, list: null, isAsking: true });
  expect(panel.held).toBe(false);
  await settled();
  expect(jobs.at(-1)).toMatchObject({ command: "approve", values: { json: true } });
  await ends(done(AUTHORS));
  expect(answers.state.authors).toMatchObject({ list: AUTHORS.authors, isAsking: false });
  void answers.askAuthors(FOLDER);
  expect(answers.state.authors).toMatchObject({ list: AUTHORS.authors, isAsking: true });
  await ends(done(null, 2), "authors.yaml is no YAML");
  expect(answers.state.authors).toMatchObject({
    ...{ list: AUTHORS.authors, failed: { said: "authors.yaml is no YAML" } },
  });
  void answers.askAuthors("C:/papers/another");
  expect(answers.state.authors).toMatchObject({ folder: "C:/papers/another", list: null });
});

test("a person who reads again is not answered twice", async () => {
  const { answers, wrote, jobs, ends, point } = await page();
  void answers.write(FOLDER, point("s1"), DONE);
  await ends(done(written()));
  // The app is reading by itself, and that is no longer wanted.
  const looked = wrote.look(FOLDER);
  expect(wrote.state.doing).toBe(true);
  await ends(done(TOLD));
  await looked;
  await settled();
  expect(jobs.filter(({ values }) => values.answer === undefined)).toHaveLength(3);
  expect(wrote.state).toMatchObject({ doing: false, failed: null });
});

test("what the app reads by itself gives way to the person, and is read once they are done", async () => {
  const { panel, answers, wrote, jobs, ends, point } = await page();
  void answers.write(FOLDER, point("s1"), DONE);
  await ends(done(written()));
  void answers.askAuthors(FOLDER);
  expect(jobs).toHaveLength(3);
  const looked = panel.look(FOLDER);
  await settled();
  expect(jobs.at(-1)?.values).toMatchObject({ dry_run: true });
  await ends(done(null, 2));
  await looked;
  const own = [jobs.at(-1)?.command];
  const answer = (command: string | undefined) =>
    done(command === "approve" ? AUTHORS : { ...TOLD, rounds_complete: 1 });
  await ends(answer(own[0]));
  own.push(jobs.at(-1)?.command);
  await ends(answer(own[1]));
  expect(own.toSorted()).toEqual(["approve", "review"]);
  expect(wrote.state.told?.rounds_complete).toBe(1);
  expect(answers.state.authors).toMatchObject({ list: AUTHORS.authors, isAsking: false });
  expect(jobs).toHaveLength(6);
});

test("who the authors are is asked for again where the person started something meanwhile", async () => {
  const { panel, answers, jobs, ends } = await page();
  void answers.askAuthors(FOLDER);
  await settled();
  const looked = panel.look(FOLDER);
  await ends(done(null, 2));
  await looked;
  expect(answers.state.authors).toMatchObject({ list: null, isAsking: true });
  expect(jobs.at(-1)?.command).toBe("approve");
  await ends(done(AUTHORS));
  expect(answers.state.authors).toMatchObject({ list: AUTHORS.authors, isAsking: false });
});

test("the authors of one paper are never those of another that was asked about first", async () => {
  const { answers, jobs, ends } = await page();
  const other = "C:/papers/another";
  void answers.askAuthors(FOLDER);
  await settled();
  void answers.askAuthors(other);
  await settled();
  expect(jobs.at(-1)).toMatchObject({ command: "approve", folder: other });
  expect(answers.state.authors).toMatchObject({ folder: other, list: null, isAsking: true });
  await ends(done({ ...AUTHORS, authors: [] }));
  expect(answers.state.authors).toMatchObject({ folder: other, list: [], isAsking: false });
  expect(jobs).toHaveLength(3);
});

test("what is said of the last one goes with the words it is about", async () => {
  const { answers, ends, point } = await page();
  const { mark } = point("s1");
  answers.type(FOLDER, mark, { ...begun(null), kind: "done", done: "Two of us." });
  void answers.write(FOLDER, point("s1"), DONE);
  await ends(done(null, 2), "a comment on line 9");
  await ends(done(TOLD));
  // Another point's words are none of its own.
  answers.drop(FOLDER, point("s2").mark);
  expect(answers.state.last?.how).toMatchObject({ kind: "refused" });
  answers.drop(FOLDER, mark);
  expect(answers.state.last).toBeNull();
});

test("an answer is said to be saved for as long as the record has it", async () => {
  const { answers, wrote, ends, point } = await page();
  void answers.write(FOLDER, point("s1"), DONE);
  await ends(done(written()));
  const now = structuredClone(TOLD);
  const its = now.rounds[1]?.reviewers[0]?.readings[0];
  if (!its?.raised[0]) throw new Error("no reading");
  its.raised[0] = { ...its.raised[0], answered: true, answer: ANSWER };
  await ends(done(now));
  expect(answers.state.last?.how).toEqual({ kind: "written" });
  its.raised[0] = { ...its.raised[0], answer: { ...ANSWER, resolution: "A co-author's own." } };
  void wrote.look(FOLDER);
  await ends(done(now));
  expect(answers.state.last).toBeNull();
});

/** The same rounds, where this point has another answer, which somebody else wrote. */
const theirs = (answer: Answer | null, letter = "e"): Told => {
  const now = structuredClone(TOLD);
  const its = now.rounds[1]?.reviewers[0]?.readings[0];
  if (!its?.raised[0]) throw new Error("no reading");
  its.raised[0] = { ...its.raised[0], answered: answer !== null, answer };
  its.digest = digest(letter);
  return now;
};

test("an answer that came while the person was typing is known to be one they did not begin from", async () => {
  const { answers, wrote, ends, point } = await page();
  const words = { ...begun(null), kind: "done" as const, done: "Two of us." };
  answers.type(FOLDER, point("s1").mark, words);
  expect(answers.isOther(FOLDER, point("s1"))).toBe(false);
  void wrote.look(FOLDER);
  await ends(done(theirs({ ...ANSWER, resolution: "A co-author's own." })));
  expect(answers.isOther(FOLDER, point("s1"))).toBe(true);
  // It is so for as long as they go on with what they typed.
  answers.type(FOLDER, point("s1").mark, { ...words, done: "Two of us counted." });
  expect(answers.isOther(FOLDER, point("s1"))).toBe(true);
  answers.drop(FOLDER, point("s1").mark);
  expect(answers.isOther(FOLDER, point("s1"))).toBe(false);
  answers.type(FOLDER, point("s1").mark, words);
  expect(answers.isOther(FOLDER, point("s1"))).toBe(false);
});

test("the person's own answer is none of those, whatever they typed since they saved it", async () => {
  const { answers, ends, point } = await page();
  const { mark } = point("s1");
  const words = { ...begun(null), kind: "done" as const, done: DONE.words };
  answers.type(FOLDER, mark, words);
  void answers.write(FOLDER, point("s1"), DONE);
  answers.type(FOLDER, mark, { ...words, done: `${DONE.words} Twice.` });
  await ends(done(written()));
  expect(typed(answers, point("s1"))).not.toBeNull();
  expect(answers.isOther(FOLDER, point("s1"))).toBe(false);
  await ends(done(theirs(ANSWER, "c")));
  expect(answers.isOther(FOLDER, point("s1"))).toBe(false);
});
