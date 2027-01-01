// What is typed for the panel's points and not saved, on this computer: that it goes once it is saved or
// thrown away, also where another program had it at that moment, and that the page knows what is there.

import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Answers, Typed } from "../../src/panel/answers.ts";
import type { Point } from "../../src/panel/told.ts";
import { AT_MOST, PAUSE } from "../../src/write/unsaved.ts";
import { StandInStore } from "../support/letters.ts";
import { ANSWER, done, FOLDER, page, written } from "../support/panel-answers.ts";
import { TOLD } from "../support/panel-rounds.ts";

const NONE: Typed = { kind: null, done: "", leave: "", by: null };
const COUNTED: Typed = { ...NONE, kind: "done", done: "Two of us counted. 二人" };
const TITLED: Typed = { ...NONE, kind: "leave", leave: "It is said in the title." };
const OPEN = "Another program has it open.";
const OTHER = "C:/papers/other";
const GOOD = { unread: null, notKept: null, notGone: null, earlier: null, elsewhere: [] };

const typed = (answers: Answers, { mark }: Point) => answers.of(FOLDER, mark);
/** What is kept of this paper, as one text. */
const onDisk = (store: StandInStore) =>
  `${store.kept.get(FOLDER) ?? ""} ${store.older.get(FOLDER) ?? ""}`;

beforeEach(() => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }));
afterEach(() => vi.useRealTimers());

/** The page, with the time that its engine takes. */
async function opened(store = new StandInStore()) {
  const coming = page(TOLD, store);
  await vi.advanceTimersByTimeAsync(1);
  return { ...(await coming), store };
}

/** Two answers are typed and kept, and then a backup has the file they are in. */
async function twoTyped() {
  const at = await opened();
  at.answers.type(FOLDER, at.point("s1").mark, COUNTED);
  at.answers.type(FOLDER, at.point("s2").mark, TITLED);
  await at.answers.keepNow();
  at.store.opens(FOLDER, OPEN);
  return at;
}

/** The app was closed before the first of them could go. */
async function closedBefore() {
  const { answers, point, store } = await twoTyped();
  answers.drop(FOLDER, point("s1").mark);
  await answers.keepNow();
  return store;
}

test("one that is thrown away goes, and until then is said to be there, though another is still typed", async () => {
  const { answers, point, store } = await twoTyped();
  answers.drop(FOLDER, point("s1").mark);
  await vi.advanceTimersByTimeAsync(PAUSE + 1);
  expect(answers.onDisk(FOLDER)).toEqual({ ...GOOD, isThere: true, notGone: OPEN });
  expect(onDisk(store)).toContain(COUNTED.done);
  // Nobody does anything more.
  store.open = null;
  await vi.advanceTimersByTimeAsync(AT_MOST);
  expect(answers.onDisk(FOLDER)).toEqual({ ...GOOD, isThere: true });
  expect(onDisk(store)).not.toContain(COUNTED.done);
  expect(onDisk(store)).toContain(TITLED.leave);
});

test("so does one that the record has", async () => {
  const { answers, point, store, ends } = await twoTyped();
  const saving = answers.write(FOLDER, point("s1"), { kind: "done", words: COUNTED.done });
  const ending = ends(done(written({ answer: { ...ANSWER, resolution: COUNTED.done } })));
  await vi.advanceTimersByTimeAsync(2);
  await Promise.all([saving, ending]);
  await answers.keepNow();
  expect(answers.onDisk(FOLDER)).toEqual({ ...GOOD, isThere: true, notGone: OPEN });
  store.open = null;
  await answers.keepNow();
  expect(answers.onDisk(FOLDER)).toEqual({ ...GOOD, isThere: true });
  expect(onDisk(store)).not.toContain(COUNTED.done);
});

const BOTH: Typed = { ...COUNTED, leave: TITLED.leave };
test.each<[string, Typed]>([
  ["what was done", { ...BOTH, done: " " }],
  ["why it is left", { ...BOTH, leave: " " }],
])("so do the words of %s where those of the other answer stay", async (_, words) => {
  const { answers, point, store } = await opened();
  const { mark } = point("s1");
  answers.type(FOLDER, mark, BOTH);
  await answers.keepNow();
  store.opens(FOLDER, OPEN);
  answers.type(FOLDER, mark, words);
  await answers.keepNow();
  expect(answers.onDisk(FOLDER)).toEqual({ ...GOOD, isThere: true, notGone: OPEN });
});

test("an older state of what is still typed is no matter to speak of, and goes too", async () => {
  const { answers, point, store } = await twoTyped();
  answers.type(FOLDER, point("s1").mark, { ...COUNTED, done: "Three of us counted." });
  await answers.keepNow();
  expect(store.older.size).toBe(1);
  expect(answers.onDisk(FOLDER)).toEqual({ ...GOOD, isThere: true });
  store.open = null;
  await answers.keepNow();
  expect(store.older.size).toBe(0);
});

test("that one of another paper could not go is said at the one they are at", async () => {
  const { answers, point, store } = await twoTyped();
  answers.drop(FOLDER, point("s1").mark);
  await answers.keepNow();
  const elsewhere = [{ project: FOLDER, said: OPEN, isOver: true }];
  expect(answers.onDisk(OTHER)).toEqual({ ...GOOD, isThere: false, elsewhere });
  store.open = null;
  await answers.keepNow();
  expect(answers.onDisk(OTHER)).toEqual({ ...GOOD, isThere: false });
});

test("where the app was closed before it could go, it goes once somebody is at the page again", async () => {
  const store = await closedBefore();
  store.open = null;
  const { answers, point } = await opened(store);
  await answers.keepNow();
  expect(answers.onDisk(FOLDER)).toEqual({ ...GOOD, isThere: true });
  expect(typed(answers, point("s2"))).toEqual(TITLED);
  expect(onDisk(store)).not.toContain(COUNTED.done);
});

test("where it cannot go then either, that is said, as of a copy that may have such words", async () => {
  const { answers, store } = await opened(await closedBefore());
  await answers.keepNow();
  expect(answers.onDisk(FOLDER)).toEqual({ ...GOOD, isThere: true, earlier: OPEN });
  store.open = null;
  await answers.keepNow();
  expect(answers.onDisk(FOLDER)).toEqual({ ...GOOD, isThere: true });
});

test("what is damaged can be thrown away, and the page is told", async () => {
  const store = new StandInStore();
  store.kept.set(FOLDER, '{"all": [{}]}');
  const { answers } = await opened(store);
  expect(answers.onDisk(FOLDER)).toEqual({ ...GOOD, isThere: false, unread: { said: null } });
  store.opens(FOLDER, OPEN);
  const told = vi.fn();
  answers.subscribe(told);
  answers.discard(FOLDER);
  expect(told).toHaveBeenCalled();
  await answers.keepNow();
  expect(answers.onDisk(FOLDER)).toEqual({ ...GOOD, isThere: false, notGone: OPEN });
  store.open = null;
  await answers.keepNow();
  expect(answers.onDisk(FOLDER)).toEqual({ ...GOOD, isThere: false });
  expect(store.kept.size).toBe(0);
});

test("nothing that can be read is thrown away with it", async () => {
  const { answers, point, store } = await twoTyped();
  store.open = null;
  answers.discard(FOLDER);
  await answers.keepNow();
  expect(typed(answers, point("s1"))).toEqual(COUNTED);
  expect(store.kept.size).toBe(1);
});

/** The page could not read what was kept, and reads it again as the person types this for the first point. */
async function typesAsItIsRead(
  words: Typed,
  then: (at: Answers, point: Point) => void = () => {},
  ends: (read: PromiseWithResolvers<string | null>, kept: string | null) => void = (read, kept) =>
    read.resolve(kept),
) {
  const { store } = await twoTyped();
  store.open = null;
  store.says = OPEN;
  const at = await opened(store);
  expect(at.answers.onDisk(FOLDER).unread).toEqual({ said: OPEN });
  store.says = null;
  const read = Promise.withResolvers<string | null>();
  const { held } = store;
  store.held = () => read.promise;
  const looks = at.wrote.look(FOLDER);
  const ending = at.ends(done(TOLD));
  const first = at.point("s1");
  at.answers.type(FOLDER, first.mark, words);
  then(at.answers, first);
  ends(read, await held(FOLDER));
  await vi.advanceTimersByTimeAsync(2);
  await Promise.all([looks, ending]);
  await at.answers.keepNow();
  store.held = held;
  return { ...at, next: await opened(store) };
}

test("what is typed while the rest is still being read takes no place of it", async () => {
  const words = { ...COUNTED, done: "Three of us counted." };
  const { answers, point, next } = await typesAsItIsRead(words);
  for (const one of [answers, next.answers]) {
    expect(typed(one, point("s1"))).toEqual(words);
    expect(typed(one, point("s2"))).toEqual(TITLED);
    expect(one.typedIn(FOLDER)).toHaveLength(2);
  }
});

test("nor does a form that has no words yet", async () => {
  const { answers, point, next } = await typesAsItIsRead({ ...NONE, kind: "leave" });
  for (const one of [answers, next.answers]) {
    expect(typed(one, point("s1"))).toEqual(COUNTED);
    expect(one.typedIn(FOLDER)).toHaveLength(2);
  }
});

test("nor what is typed and thrown away meanwhile", async () => {
  const { answers, point, next } = await typesAsItIsRead(TITLED, (at, { mark }) =>
    at.drop(FOLDER, mark),
  );
  for (const one of [answers, next.answers]) {
    expect(typed(one, point("s2"))).toEqual(TITLED);
  }
});

test.each<[string, (read: PromiseWithResolvers<string | null>) => void]>([
  ["fails", (read) => read.reject({ code: "not-kept", quoted: OPEN })],
  ["gives no answers", (read) => read.resolve("{")],
])(
  "what is typed while the rest is being read has taken its place where that %s",
  async (_, ends) => {
    const words = { ...COUNTED, done: "Three of us counted." };
    const { answers, point, store } = await typesAsItIsRead(words, () => {}, ends);
    expect(answers.onDisk(FOLDER)).toEqual({ ...GOOD, isThere: true });
    // There is nothing that could not be read, and so nothing to throw away.
    answers.discard(FOLDER);
    await answers.keepNow();
    expect(typed(answers, point("s1"))).toEqual(words);
    expect(onDisk(store)).toContain(words.done);
  },
);
