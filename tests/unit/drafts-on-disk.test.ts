// What is typed for the points and not saved, on this computer: that it goes once it is saved or dropped,
// also where another program had it at that moment, and that the page knows what is still there.

import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Drafts } from "../../src/respond/drafts.ts";
import { listed, type Point, pointAt, readRounds, type Told } from "../../src/respond/told.ts";
import { AT_MOST, PAUSE } from "../../src/write/unsaved.ts";
import { StandInStore } from "../support/letters.ts";
import { NOT_DONE, point, ROOT, round, said, UNANSWERED } from "../support/respond.ts";

const OTHER = "C:\\papers\\another";
const OPEN = "Another program has it open.";

const withPoints = (first: object, second: object = NOT_DONE): Told => {
  const reviewers = [
    { id: "reviewer-1", points: [first] },
    { id: "reviewer-2", points: [second] },
  ];
  const told = readRounds(said([round(1, { reviewers })]));
  if (!told) throw new Error("the fixture is not what the engine says");
  return told;
};
const TOLD = withPoints(UNANSWERED);
const at = (place: number, told = TOLD) => {
  const one = told.rounds[0] && listed(told.rounds[0])[place];
  if (!one) throw new Error("no such point");
  return { round: 1, key: one.key, id: one.point.id, reviewer: one.reviewer };
};
const its = (place: number) => pointAt(TOLD, at(place))?.point.point as Point;
const FIRST = at(0);
const SECOND = at(1);

async function made(store = new StandInStore()) {
  const drafts = new Drafts(store);
  await drafts.enter(ROOT);
  return { drafts, store };
}

/** Two answers are typed and kept, and then a backup has the file they are in. */
async function twoTyped() {
  const { drafts, store } = await made();
  drafts.type(FIRST, its(0), { answer: "Forty adults." });
  drafts.type(SECOND, its(1), { answer: "年齢を加えた。" });
  await drafts.keepNow();
  store.opens(ROOT, OPEN);
  return { drafts, store };
}

const GOOD = { unread: null, notKept: null, notGone: null, earlier: null, elsewhere: [] };
/** What is kept of this project, as one text. */
const onDisk = (store: StandInStore, project = ROOT) =>
  `${store.kept.get(project) ?? ""} ${store.older.get(project) ?? ""}`;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test("an answer that is dropped and cannot go yet is not said to be one that could not be kept", async () => {
  const { drafts, store } = await made();
  drafts.type(FIRST, its(0), { answer: "Forty adults." });
  await drafts.keepNow();
  store.opens(ROOT, OPEN);
  drafts.drop(FIRST);
  await drafts.keepNow();
  expect(drafts.state).toEqual({ ...GOOD, all: [], notGone: OPEN });
  // Nobody does anything more.
  store.open = null;
  await vi.advanceTimersByTimeAsync(AT_MOST);
  expect(drafts.state).toEqual({ ...GOOD, all: [] });
  expect(store.kept.size).toBe(0);
});

test("one that is dropped goes, and until then is said to be there, though another is still typed", async () => {
  const { drafts, store } = await twoTyped();
  drafts.drop(FIRST);
  // Kept as it is now after the pause, and tried at once.
  await vi.advanceTimersByTimeAsync(PAUSE + 1);
  expect(drafts.state).toMatchObject({ ...GOOD, notGone: OPEN });
  expect(drafts.state.all).toHaveLength(1);
  expect(onDisk(store)).toContain("Forty adults.");
  store.open = null;
  await vi.advanceTimersByTimeAsync(AT_MOST);
  expect(drafts.state).toMatchObject(GOOD);
  expect(onDisk(store)).not.toContain("Forty adults.");
  expect(onDisk(store)).toContain("年齢を加えた。");
});

test("so does one that is saved in its round, and the part of one that is", async () => {
  const { drafts, store } = await made();
  drafts.type(FIRST, its(0), { answer: "Forty adults.", why: "No data." });
  await drafts.keepNow();
  store.opens(ROOT, OPEN);
  drafts.meet(withPoints(point("1.3", { response: "Forty adults." })));
  await drafts.keepNow();
  expect(drafts.state.all.map(({ typed }) => typed)).toEqual([{ why: "No data." }]);
  expect(drafts.state).toMatchObject({ ...GOOD, notGone: OPEN });
  store.open = null;
  await drafts.keepNow();
  expect(drafts.state).toMatchObject(GOOD);
  expect(onDisk(store)).not.toContain("Forty adults.");
});

test("an older state of what is still typed is no matter to speak of, and goes too", async () => {
  const { drafts, store } = await twoTyped();
  drafts.type(FIRST, its(0), { answer: "Forty adults, all told." });
  await drafts.keepNow();
  expect(store.older.size).toBe(1);
  expect(drafts.state).toMatchObject(GOOD);
  store.open = null;
  await drafts.keepNow();
  expect(store.older.size).toBe(0);
});

test("what is typed after all was dropped hides not that the last of it is still there", async () => {
  const { drafts, store } = await twoTyped();
  drafts.drop(FIRST);
  drafts.drop(SECOND);
  await drafts.keepNow();
  expect(drafts.state).toMatchObject({ all: [], notGone: OPEN });
  drafts.type(FIRST, its(0), { answer: "Another." });
  expect(drafts.state.notGone).toBe(OPEN);
  await drafts.keepNow();
  expect(drafts.state).toMatchObject({ ...GOOD, notGone: OPEN });
  store.open = null;
  await drafts.keepNow();
  expect(drafts.state).toMatchObject(GOOD);
  expect(onDisk(store)).toContain("Another.");
  expect(onDisk(store)).not.toContain("Forty adults.");
});

test("that one of another project could not go is said at the one they are at", async () => {
  const { drafts, store } = await twoTyped();
  drafts.drop(FIRST);
  await drafts.enter(OTHER);
  await drafts.keepNow();
  const elsewhere = [{ project: ROOT, said: OPEN, isOver: true }];
  expect(drafts.state).toEqual({ ...GOOD, all: [], elsewhere });
  await drafts.enter(ROOT);
  expect(drafts.state).toMatchObject({ ...GOOD, notGone: OPEN });
  await drafts.enter(OTHER);
  store.open = null;
  await drafts.keepNow();
  expect(drafts.state).toEqual({ ...GOOD, all: [] });
  expect(onDisk(store)).not.toContain("Forty adults.");
});

/** The app was closed before what was dropped could go, with another still typed. */
async function closedBefore() {
  const { drafts, store } = await twoTyped();
  drafts.drop(FIRST);
  await drafts.keepNow();
  return store;
}

test("where the app was closed before it could go, it goes once somebody is at the page again", async () => {
  const store = await closedBefore();
  store.open = null;
  const { drafts } = await made(store);
  await drafts.keepNow();
  expect(drafts.state).toMatchObject(GOOD);
  expect(drafts.of(SECOND)?.typed).toEqual({ answer: "年齢を加えた。" });
  expect(onDisk(store)).not.toContain("Forty adults.");
});

test("what was typed before the app began is known to be over once it is dropped", async () => {
  const store = await closedBefore();
  store.open = null;
  const { drafts } = await made(store);
  drafts.type(FIRST, its(0), { answer: "Another." });
  await drafts.keepNow();
  const { drafts: next } = await made(store);
  await next.keepNow();
  store.opens(ROOT, OPEN);
  next.drop(FIRST);
  await next.keepNow();
  expect(next.state).toMatchObject({ ...GOOD, notGone: OPEN });
});

test("what is typed is kept at once as the person goes to another project", async () => {
  const { drafts, store } = await made();
  drafts.type(FIRST, its(0), { answer: "Forty adults." });
  await drafts.enter(OTHER);
  await vi.advanceTimersByTimeAsync(0);
  expect(onDisk(store)).toContain("Forty adults.");
});

test("where it cannot go then either, that is said, as of a copy that may have such words", async () => {
  const { drafts, store } = await made(await closedBefore());
  await drafts.keepNow();
  expect(drafts.state).toMatchObject({ ...GOOD, earlier: OPEN });
  await drafts.enter(OTHER);
  const elsewhere = [{ project: ROOT, said: OPEN, isOver: false }];
  expect(drafts.state).toEqual({ ...GOOD, all: [], elsewhere });
  await drafts.enter(ROOT);
  expect(drafts.state).toMatchObject({ ...GOOD, earlier: OPEN });
  store.open = null;
  await drafts.keepNow();
  expect(drafts.state).toMatchObject(GOOD);
});

test("of that copy and of one that is dropped since, one thing is said and not two", async () => {
  const { drafts, store } = await made(await closedBefore());
  drafts.type(FIRST, its(0), { answer: "Another." });
  await drafts.keepNow();
  expect(drafts.state).toMatchObject({ ...GOOD, earlier: OPEN });
  drafts.drop(FIRST);
  await drafts.keepNow();
  expect(drafts.state).toMatchObject({ ...GOOD, notGone: OPEN });
  store.open = null;
  await drafts.keepNow();
  expect(drafts.state).toMatchObject(GOOD);
});

test("what could not be read is said to be unread until something is typed in its place", async () => {
  const { drafts, store } = await twoTyped();
  store.says = "Access is denied.";
  const { drafts: next } = await made(store);
  expect(next.state).toMatchObject({ all: [], unread: { said: "Access is denied." } });
  store.says = null;
  next.type(FIRST, its(0), { answer: "Another." });
  expect(next.state.unread).toBeNull();
  await next.keepNow();
  // What they are is not known, and that they are there is said.
  expect(next.state).toMatchObject({ ...GOOD, earlier: OPEN });
  expect(drafts.state.all).toHaveLength(2);
});

test("so are those that could be read before, and no longer once the person was back", async () => {
  const { drafts, store } = await made();
  drafts.type(FIRST, its(0), { answer: "Forty adults." });
  await drafts.keepNow();
  await drafts.enter(OTHER);
  store.says = OPEN;
  await drafts.enter(ROOT);
  expect(drafts.state).toMatchObject({ all: [], unread: { said: OPEN } });
  // They can be read again, and cannot go yet. Nobody saved or dropped them.
  store.says = null;
  store.opens(ROOT, OPEN);
  drafts.type(SECOND, its(1), { answer: "Another." });
  await drafts.keepNow();
  expect(onDisk(store)).toContain("Forty adults.");
  expect(drafts.state).toMatchObject({ ...GOOD, earlier: OPEN });
  store.open = null;
  await drafts.keepNow();
  expect(drafts.state).toMatchObject(GOOD);
  expect(onDisk(store)).not.toContain("Forty adults.");
});

test("what is damaged can be thrown away", async () => {
  const store = new StandInStore();
  store.kept.set(ROOT, '{"all": [{"round": "one"}]}');
  const { drafts } = await made(store);
  expect(drafts.state).toEqual({ ...GOOD, all: [], unread: { said: null } });
  store.opens(ROOT, OPEN);
  drafts.discard();
  await drafts.keepNow();
  expect(drafts.state).toEqual({ ...GOOD, all: [], notGone: OPEN });
  store.open = null;
  await drafts.keepNow();
  expect(drafts.state).toEqual({ ...GOOD, all: [] });
  expect(store.kept.size).toBe(0);
});

test("nothing that can be read is thrown away with it", async () => {
  const { drafts, store } = await twoTyped();
  drafts.discard();
  await drafts.keepNow();
  expect(drafts.state.all).toHaveLength(2);
  expect(store.kept.size).toBe(1);
});

/** Two answers were typed before, and are still being read as another is typed for the first point. */
async function typedEarly() {
  const { store } = await twoTyped();
  store.open = null;
  const read = Promise.withResolvers<string | null>();
  const { held } = store;
  store.held = () => read.promise;
  const drafts = new Drafts(store);
  const coming = drafts.enter(ROOT);
  // The shell has begun to read by then.
  await vi.advanceTimersByTimeAsync(0);
  const kept = await held(ROOT);
  drafts.type(FIRST, its(0), { answer: "Another." });
  return { drafts, store, read, coming, held, kept };
}

test("what is typed while the rest is still being read takes no place of it", async () => {
  const { drafts, store, read, coming, held, kept } = await typedEarly();
  read.resolve(kept);
  await coming;
  await vi.advanceTimersByTimeAsync(PAUSE);
  expect(drafts.of(FIRST)?.typed).toEqual({ answer: "Another." });
  expect(drafts.of(SECOND)?.typed).toEqual({ answer: "年齢を加えた。" });
  store.held = held;
  const { drafts: next } = await made(store);
  expect(next.state.all).toEqual(drafts.state.all);
});

test("nor does it where the person drops it again before the rest is there", async () => {
  const { drafts, store, read, coming, kept } = await typedEarly();
  drafts.drop(FIRST);
  await drafts.keepNow();
  read.resolve(kept);
  await coming;
  await drafts.keepNow();
  expect(drafts.state.all).toHaveLength(2);
  expect(onDisk(store)).toContain("年齢を加えた。");
});

test.each<[string, (read: PromiseWithResolvers<string | null>) => void]>([
  ["fails", (read) => read.reject({ code: "not-kept", quoted: OPEN })],
  ["gives no answers", (read) => read.resolve("{")],
])(
  "what is typed while the rest is being read has taken its place where that %s",
  async (_, ends) => {
    const { drafts, store, read, coming } = await typedEarly();
    ends(read);
    await coming;
    expect(drafts.state).toMatchObject({ ...GOOD, all: [{ typed: { answer: "Another." } }] });
    // There is nothing that could not be read, and so nothing to throw away.
    drafts.discard();
    await drafts.keepNow();
    expect(drafts.of(FIRST)?.typed).toEqual({ answer: "Another." });
    expect(onDisk(store)).toContain("Another.");
    // Nor is there once the person wants none of it.
    const other = await typedEarly();
    other.drafts.drop(FIRST);
    ends(other.read);
    await other.coming;
    await other.drafts.keepNow();
    expect(other.drafts.state).toEqual({ ...GOOD, all: [] });
    expect(other.store.kept.size).toBe(0);
  },
);

test.each<[string, (read: PromiseWithResolvers<string | null>, kept: string | null) => void]>([
  ["is there", (read, kept) => read.resolve(kept)],
  ["could not be read", (read) => read.reject({ code: "not-kept", quoted: OPEN })],
])("nothing is said at the next project of what %s late of the one before", async (_, ends) => {
  const { drafts, store, read, coming, held, kept } = await typedEarly();
  store.held = held;
  await drafts.enter(OTHER);
  ends(read, kept);
  await coming;
  await drafts.keepNow();
  expect(drafts.state).toEqual({ ...GOOD, all: [] });
  expect(store.kept.has(OTHER)).toBe(false);
});
