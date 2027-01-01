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

/** The person takes the answer of the first point back, and the engine has not said yet that it is. */
async function takesBack(store = new StandInStore(), told = answered(ANSWER)) {
  const at = await page(told, store);
  const going = at.answers.write(FOLDER, at.point("s1"), { kind: "back" });
  await settled();
  return { ...at, going, store };
}
const WORDS = ANSWER.resolution ?? "";

/** The page has read the records again. */
async function rereads({ wrote, ends }: Awaited<ReturnType<typeof page>>, told: Told) {
  const going = wrote.again(FOLDER);
  await ends(done(told));
  await going;
}

test("taking an answer back takes no place of what could not be read", async () => {
  const store = new StandInStore();
  const first = await page(answered(ANSWER), store);
  first.answers.type(FOLDER, first.point("s2").mark, COUNTED);
  await first.answers.keepNow();
  store.says = BUSY;
  const { answers, point, ends } = await page(answered(ANSWER), store);
  expect(answers.onDisk(FOLDER).unread).toEqual({ said: BUSY });
  store.says = null;
  const going = answers.write(FOLDER, point("s1"), { kind: "back" });
  await settled();
  await ends(done(written({ answer: null })));
  expect(await going).toBe(true);
  await answers.keepNow();
  expect(typed(answers, point("s2"))).toEqual(COUNTED);
  expect(kept(store).map((one: { done: string }) => one.done)).toEqual([COUNTED.done, WORDS]);
});

test("the words of an answer are kept before it is taken back, whatever is typed meanwhile", async () => {
  const { answers, point, last, store } = await takesBack();
  // The engine is asked once they are.
  expect(last().values).toMatchObject({ take_back: true });
  expect(store.kept.get(FOLDER)).toContain(WORDS);
  answers.type(FOLDER, point("s2").mark, LEFT);
  await answers.keepNow();
  // The app is closed before the engine says anything, and the record has no answer.
  const again = await page(TOLD, store);
  expect(typed(again.answers, again.point("s1"))).toEqual({ ...NONE, kind: "done", done: WORDS });
  expect(again.answers.isOther(FOLDER, again.point("s1"))).toBe(false);
  expect(typed(again.answers, again.point("s2"))).toEqual({ ...LEFT, by: null });
});

test("nothing is typed anew where the app was closed and the record has the answer still", async () => {
  const { store } = await takesBack();
  const { answers } = await page(answered(ANSWER), store);
  expect(answers.typedIn(FOLDER)).toEqual([]);
  await answers.keepNow();
  expect(store.kept.size).toBe(0);
});

test("once the engine has refused and the record was read again, no copy of the answer is left", async () => {
  const { answers, going, ends, store } = await takesBack();
  await ends(done(null, 2));
  expect(await going).toBe(false);
  await settled();
  // The record is read again by itself.
  await ends(done(answered(ANSWER)));
  await answers.keepNow();
  expect(store.kept.size).toBe(0);
  expect(answers.typedIn(FOLDER)).toEqual([]);
});

test("who closes the form once the engine has refused is told of that no more", async () => {
  const { answers, point, going, ends } = await takesBack();
  await ends(done(null, 2));
  await going;
  await settled();
  await ends(done(answered(ANSWER)));
  expect(answers.state.last?.how.kind).toBe("refused");
  answers.drop(FOLDER, point("s1").mark);
  expect(answers.state.last).toBeNull();
});

test("what the person had typed for the point is kept, and not the words of the answer", async () => {
  const store = new StandInStore();
  const { answers, point, ends } = await page(answered(ANSWER), store);
  answers.type(FOLDER, point("s1").mark, { ...NONE, kind: "done", done: "Three of us counted." });
  const going = answers.write(FOLDER, point("s1"), { kind: "back" });
  await settled();
  expect(kept(store).map((one: { done: string }) => one.done)).toEqual(["Three of us counted."]);
  await ends(done(written({ answer: null })));
  expect(await going).toBe(true);
  expect(typed(answers, point("s1"))?.done).toBe("Three of us counted.");
  // And where the app is closed before the page hears of it, no other answer is said to be there.
  const again = await page(TOLD, store);
  expect(typed(again.answers, again.point("s1"))?.done).toBe("Three of us counted.");
  expect(again.answers.isOther(FOLDER, again.point("s1"))).toBe(false);
});

test("what is thrown away after that does not come back as the answer", async () => {
  const at = await takesBack();
  const { answers, point, store } = at;
  await at.ends({ kind: "lost" });
  await at.going;
  answers.type(FOLDER, point("s1").mark, COUNTED);
  answers.drop(FOLDER, point("s1").mark);
  await answers.keepNow();
  expect(store.kept.size).toBe(0);
  await rereads(at, TOLD);
  expect(answers.typedIn(FOLDER)).toEqual([]);
});

test.each<[string, boolean]>([
  ["while the engine writes", false],
  ["once it gave no answer", true],
])(
  "who closes a form with nothing typed in it, %s, throws no words of the answer away",
  async (_, isLost) => {
    const at = await takesBack();
    const { answers, point, ends, store } = at;
    if (isLost) {
      await ends({ kind: "lost" });
      await at.going;
    }
    answers.drop(FOLDER, point("s1").mark);
    // That it is not known whether the record has the answer is said until it is.
    const how = { kind: "refused", why: "not-known" };
    expect(answers.state.last).toEqual(
      isLost ? expect.objectContaining({ how: expect.objectContaining(how) }) : null,
    );
    await answers.keepNow();
    expect(store.kept.get(FOLDER)).toContain(WORDS);
    // The app is closed, and the record is without them.
    const again = await page(TOLD, store);
    expect(typed(again.answers, again.point("s1"))?.done).toBe(WORDS);
    if (!isLost) return;
    await rereads(at, TOLD);
    expect(typed(answers, point("s1"))?.done).toBe(WORDS);
  },
);

test("where what was typed for the same point can be read again only now, nothing is taken back", async () => {
  const store = new StandInStore();
  const first = await page(answered(ANSWER), store);
  first.answers.type(FOLDER, first.point("s1").mark, { ...COUNTED, done: "Three of us counted." });
  await first.answers.keepNow();
  store.says = BUSY;
  const { answers, point, ends, last } = await page(answered(ANSWER), store);
  store.says = null;
  const going = answers.write(FOLDER, point("s1"), { kind: "back" });
  await settled();
  const isAsked = last()?.values?.take_back === true;
  if (isAsked) await ends(done(written({ answer: null })));
  await going;
  await answers.keepNow();
  const left = JSON.stringify([typed(answers, point("s1")), store.kept.get(FOLDER)]);
  expect(left).toContain("Three of us counted.");
  // The words of the answer are in the record still, or are kept.
  expect(!isAsked || left.includes(WORDS)).toBe(true);
  expect(answers.busy).toBe(false);
});

test("the words of two answers are kept where of neither it can be told", async () => {
  const at = await takesBack();
  const { answers, point, ends, store } = at;
  await ends({ kind: "lost" });
  await at.going;
  const next = answers.write(FOLDER, point("s2"), { kind: "back" });
  await settled();
  await ends({ kind: "lost" });
  await next;
  expect(store.kept.get(FOLDER)).toContain(WORDS);
  // What is typed for another paper, and heard of it, has nothing to do with these.
  answers.type(OTHER, point("s2").mark, LEFT);
  answers.heard(OTHER, answered(ANSWER));
  await answers.keepNow();
  expect(store.kept.get(OTHER)).not.toContain(WORDS);
  expect(store.kept.get(FOLDER)).toContain(WORDS);
  await rereads(at, TOLD);
  expect(typed(answers, point("s1"))?.done).toBe(WORDS);
});

test.each<[string, Typed, string]>([
  ["what is typed for the point since stays", COUNTED, COUNTED.done],
  ["a form that was only opened has the words of the answer", NONE, WORDS],
])("where it is known later, %s", async (_, since, left) => {
  const at = await takesBack();
  const { answers, point, ends, store } = at;
  await ends({ kind: "lost" });
  await at.going;
  answers.type(FOLDER, point("s1").mark, since);
  // Once another is asked for, nothing more is said of the first.
  const next = answers.write(FOLDER, point("s2"), { kind: "back" });
  await settled();
  await ends({ kind: "lost" });
  await next;
  await rereads(at, TOLD);
  await answers.keepNow();
  expect(typed(answers, point("s1"))?.done).toBe(left);
  expect(kept(store).filter((one: { mark: { id: string } }) => one.mark.id === "s1")).toEqual([
    expect.objectContaining({ done: left }),
  ]);
});

test("once another answer is saved, nothing is left of the one that was taken back", async () => {
  const { answers, point, going, ends, store } = await takesBack();
  await ends(done(written({ answer: null })));
  await going;
  // The records are not read again yet.
  const next = answers.write(FOLDER, point("s1"), { kind: "done", words: COUNTED.done });
  await settled();
  await ends(done(written({ answer: { ...ANSWER, resolution: COUNTED.done } })));
  expect(await next).toBe(true);
  await answers.keepNow();
  expect(store.kept.size).toBe(0);
});

test("where it cannot be told, the copy stays until the record says", async () => {
  for (const [now, left] of [
    [answered(ANSWER), 0],
    [TOLD, 1],
  ] as const) {
    const at = await takesBack();
    const { answers, store } = at;
    await at.ends({ kind: "lost" });
    expect(await at.going).toBe(false);
    await answers.keepNow();
    expect(store.kept.get(FOLDER)).toContain(WORDS);
    await rereads(at, now);
    await answers.keepNow();
    expect(kept(store)).toHaveLength(left);
  }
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
