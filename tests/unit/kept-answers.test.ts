// What is typed for the panel's points and not saved: it is on this computer until the record has it, or
// the person throws it away, and is there again after the app was closed.

import { expect, test, vi } from "vitest";
import type { Answers, Typed } from "../../src/panel/answers.ts";
import type { Answer, Point, Told } from "../../src/panel/told.ts";
import { StandInStore } from "../support/letters.ts";
import { ANSWER, done, FILE, FOLDER, page, settled, written } from "../support/panel-answers.ts";
import { TOLD } from "../support/panel-rounds.ts";

const NONE: Typed = { kind: null, done: "", leave: "", by: null };
const COUNTED: Typed = { ...NONE, kind: "done", done: "Two of us counted. 二人" };
const LEFT: Typed = { ...NONE, kind: "leave", leave: "It is said in the title.", by: "0000-0002" };
const BUSY = "The process cannot access the file";
const OTHER = "C:/papers/other";
/** What the page knows where all is as it is to be. */
const GOOD = { unread: null, notKept: null, notGone: null, earlier: null, elsewhere: [] };

const typed = (answers: Answers, { mark }: Point) => answers.of(FOLDER, mark);
const kept = (store: StandInStore) => JSON.parse(store.kept.get(FOLDER) ?? '{"all":[]}').all;

/** The records, with this answer to the first point of the last round. */
function answered(answer: Answer): Told {
  const told = structuredClone(TOLD);
  const found = told.rounds.at(-1)?.reviewers[0]?.readings[0]?.raised[0];
  if (!found) throw new Error("no point");
  found.answer = answer;
  return told;
}

/** What is there after the person typed this for the first point, and the app was closed. */
async function closedWith(words: Typed, id = "s1") {
  const store = new StandInStore();
  const { answers, point } = await page(TOLD, store);
  answers.type(FOLDER, point(id).mark, words);
  await answers.keepNow();
  return store;
}

test("what is typed is there again after the app was closed", async () => {
  const store = await closedWith(COUNTED);
  const { answers, point } = await page(TOLD, store);
  expect(typed(answers, point("s1"))).toEqual(COUNTED);
  expect(typed(answers, point("s2"))).toBeNull();
  expect(answers.isBack(FOLDER, point("s1").mark)).toBe(true);
  // What is typed further is of the same, and what is typed now for another point is not.
  answers.type(FOLDER, point("s1").mark, { ...COUNTED, done: "Three of us counted." });
  answers.type(FOLDER, point("s2").mark, COUNTED);
  expect(answers.isBack(FOLDER, point("s1").mark)).toBe(true);
  expect(answers.isBack(FOLDER, point("s2").mark)).toBe(false);
  await answers.keepNow();
  expect(kept(store)).toHaveLength(2);
});

test("who decides is not kept, and is asked again", async () => {
  const store = await closedWith(LEFT);
  expect(store.kept.get(FOLDER)).not.toContain("0000-0002");
  const { answers, point } = await page(TOLD, store);
  expect(typed(answers, point("s1"))).toEqual({ ...LEFT, by: null });
});

test("it goes once the record has it, or the person throws it away", async () => {
  const store = await closedWith(COUNTED);
  const { answers, ends, point } = await page(TOLD, store);
  answers.type(FOLDER, point("s2").mark, COUNTED);
  const saving = answers.write(FOLDER, point("s1"), { kind: "done", words: COUNTED.done });
  await settled();
  await answers.keepNow();
  // It is not in the record before the engine has said so.
  expect(kept(store)).toHaveLength(2);
  await ends(done(written({ answer: { ...ANSWER, resolution: COUNTED.done } })));
  await saving;
  await answers.keepNow();
  expect(kept(store).map((one: { mark: { id: string } }) => one.mark.id)).toEqual(["s2"]);
  answers.drop(FOLDER, point("s2").mark);
  await answers.keepNow();
  expect(store.kept.size).toBe(0);
});

test("only words are kept: a form that is open, or an answer that is the record's, is none", async () => {
  const store = new StandInStore();
  const { answers, point } = await page(answered(ANSWER), store);
  answers.type(FOLDER, point("s2").mark, { ...NONE, kind: "leave" });
  answers.type(FOLDER, point("s1").mark, { ...NONE, kind: "done", done: ANSWER.resolution ?? "" });
  await answers.keepNow();
  expect(store.kept.size).toBe(0);
});

test("one that was saved as the app was closed is not there as if it were not", async () => {
  const store = await closedWith(COUNTED);
  // The engine folds the lines of what it writes.
  const told = answered({ ...ANSWER, resolution: "Two of us\ncounted. 二人" });
  const { answers, point } = await page(told, store);
  expect(typed(answers, point("s1"))).toBeNull();
  await answers.keepNow();
  expect(store.kept.size).toBe(0);
});

test("where the point has another answer by now, both are there, and that is known", async () => {
  const store = await closedWith(COUNTED);
  const { answers, point } = await page(answered(ANSWER), store);
  expect(typed(answers, point("s1"))).toEqual(COUNTED);
  expect(answers.isOther(FOLDER, point("s1"))).toBe(true);
});

test("words of the other answer are not taken for those the record has", async () => {
  const both = { ...COUNTED, leave: "Or we leave it." };
  const store = await closedWith(both);
  const { answers, point } = await page(answered({ ...ANSWER, resolution: COUNTED.done }), store);
  expect(typed(answers, point("s1"))).toEqual(both);
});

test("the answer it began from is kept with it", async () => {
  const store = new StandInStore();
  const first = await page(answered(ANSWER), store);
  first.answers.type(FOLDER, first.point("s1").mark, { ...COUNTED, done: "Three of us." });
  await first.answers.keepNow();
  const { answers, point } = await page(answered(ANSWER), store);
  expect(answers.isOther(FOLDER, point("s1"))).toBe(false);
});

test("what cannot be kept is said, and is tried again", async () => {
  const store = new StandInStore();
  const { answers, point } = await page(TOLD, store);
  expect(answers.onDisk(FOLDER)).toEqual({ ...GOOD, isThere: false });
  store.says = BUSY;
  answers.type(FOLDER, point("s1").mark, COUNTED);
  // The page is told as it goes wrong, and not only as the person types.
  const told = vi.fn();
  answers.subscribe(told);
  await answers.keepNow();
  expect(answers.onDisk(FOLDER)).toEqual({ ...GOOD, isThere: true, notKept: BUSY });
  expect(told).toHaveBeenCalled();
  expect(answers.onDisk(OTHER)).toEqual({ ...GOOD, isThere: false });
  store.says = null;
  await answers.keepNow();
  expect(answers.onDisk(FOLDER)).toEqual({ ...GOOD, isThere: true });
  // A copy that cannot go is another matter: nothing that was typed is lost by that.
  store.says = BUSY;
  answers.drop(FOLDER, point("s1").mark);
  await answers.keepNow();
  expect(answers.onDisk(FOLDER)).toEqual({ ...GOOD, isThere: false, notGone: BUSY });
});

/** A copy that is as the app makes it, but for this. */
const copyWith = (change: object) => {
  const mark = { file: FILE, id: "s1", nth: 0 };
  return JSON.stringify({
    all: [{ mark, kind: "done", done: "Two.", leave: "", from: null, ...change }],
  });
};

test("a copy as the app makes it is read", async () => {
  const store = new StandInStore();
  store.kept.set(FOLDER, copyWith({}));
  const { answers, point } = await page(TOLD, store);
  expect(answers.onDisk(FOLDER)).toEqual({ ...GOOD, isThere: true });
  expect(typed(answers, point("s1"))).toMatchObject({ kind: "done", done: "Two." });
});

test.each([
  ["is no JSON", '{"all": ['],
  ["has no list", '{"answers": []}'],
  ["is of no point", copyWith({ mark: { file: FILE, nth: 0 } })],
  ["has an answer of another kind", copyWith({ kind: "maybe" })],
  ["has no words", copyWith({ done: 2 })],
  ["began from what is no answer", copyWith({ from: { resolution: 2 } })],
])("a copy that %s is said, and stays until something is typed", async (_, copy) => {
  const store = new StandInStore();
  store.kept.set(FOLDER, copy);
  const { answers, point } = await page(TOLD, store);
  expect(answers.onDisk(FOLDER)).toEqual({ ...GOOD, isThere: false, unread: { said: null } });
  answers.type(FOLDER, point("s1").mark, { ...NONE, kind: "leave" });
  answers.drop(FOLDER, point("s1").mark);
  await answers.keepNow();
  expect(store.kept.get(FOLDER)).toBe(copy);
  answers.type(FOLDER, point("s1").mark, COUNTED);
  expect(answers.onDisk(FOLDER).unread).toBeNull();
  await answers.keepNow();
  expect(kept(store)).toHaveLength(1);
});

test("one that Windows did not let be read is read when the person looks again", async () => {
  const store = await closedWith(COUNTED);
  store.says = BUSY;
  const { answers, wrote, ends, point } = await page(TOLD, store);
  expect(answers.onDisk(FOLDER).unread).toEqual({ said: BUSY });
  expect(typed(answers, point("s1"))).toBeNull();
  store.says = null;
  const looks = wrote.look(FOLDER);
  await ends(done(TOLD));
  await looks;
  expect(answers.onDisk(FOLDER)).toEqual({ ...GOOD, isThere: true });
  expect(typed(answers, point("s1"))).toEqual(COUNTED);
});

test("it is read once: what was thrown away since does not come back", async () => {
  const store = await closedWith(COUNTED);
  const { answers, wrote, ends, point } = await page(TOLD, store);
  store.says = BUSY;
  answers.drop(FOLDER, point("s1").mark);
  await answers.keepNow();
  store.says = null;
  const looks = wrote.look(FOLDER);
  await ends(done(TOLD));
  await looks;
  expect(typed(answers, point("s1"))).toBeNull();
});

test("the words are there before the points are shown", async () => {
  const store = await closedWith(COUNTED);
  const { promise, resolve } = Promise.withResolvers<void>();
  const slow = { ...store, held: () => promise.then(() => store.held(FOLDER)) };
  const { wrote, answers, looked, ends } = await page(TOLD, slow, { isWaiting: true });
  await ends(done(TOLD));
  expect(wrote.state.told).toBeNull();
  resolve();
  await looked;
  expect(wrote.state.told).not.toBeNull();
  expect(answers.typedIn(FOLDER)).toHaveLength(1);
});

test("the words of each paper are its own", async () => {
  const store = await closedWith(COUNTED);
  const { answers, point } = await page(TOLD, store);
  answers.type(OTHER, point("s1").mark, LEFT);
  await answers.keepNow();
  expect(kept(store)[0]).toMatchObject({ mark: { file: FILE, id: "s1" }, done: COUNTED.done });
  expect(store.kept.get(OTHER)).toContain(LEFT.leave);
  answers.drop(OTHER, point("s1").mark);
  await answers.keepNow();
  expect([...store.kept.keys()]).toEqual([FOLDER]);
});
