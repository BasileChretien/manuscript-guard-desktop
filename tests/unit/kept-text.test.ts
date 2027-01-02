// What is known of a project's text on this computer, where the shell is heard late.

import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { KeptTexts } from "../../src/respond/kept-text.ts";
import { AT_MOST, PAUSE } from "../../src/write/unsaved.ts";
import { StandInStore } from "../support/letters.ts";

const ROOT = "C:\\papers\\one";
const OPEN = "Another program has it open.";
const names = (text: string) => text.split(" ").map((one) => one.split("=")[0]);
/** Of texts such as `a=1 b=2`, in which one that has no name any more is over. */
const hasLost = (before: string, now: string) =>
  names(before).some((one) => !names(now).includes(one));

function made() {
  const store = new StandInStore();
  const texts = new KeptTexts(store, () => {}, hasLost);
  const text = texts.of(ROOT);
  const keep = async (now: string) => {
    text.keep(now);
    await vi.advanceTimersByTimeAsync(PAUSE + 1);
  };
  /** The older one goes the next time, and the window does not hear of it until it is told to. */
  const hearsLate = () => {
    const heard = Promise.withResolvers<void>();
    const { dropOlder } = store;
    store.dropOlder = async (project) => {
      store.dropOlder = dropOlder;
      await dropOlder(project);
      await heard.promise;
    };
    return async () => {
      heard.resolve();
      await vi.advanceTimersByTimeAsync(1);
    };
  };
  return { store, texts, text, keep, hearsLate };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test("an older state from since is not taken for what was over and has gone", async () => {
  const { store, text, keep, hearsLate } = made();
  await keep("a=1 b=1");
  const hear = hearsLate();
  await keep("b=1");
  expect(store.older.size).toBe(0);
  // The next one leaves an older state of itself behind, which has nothing that is over.
  store.opens(ROOT, OPEN);
  await keep("b=2");
  expect(store.older.get(ROOT)).toBe("b=1");
  await hear();
  await vi.advanceTimersByTimeAsync(AT_MOST);
  expect(text.notGone).toBeNull();
  store.open = null;
  await text.now();
  expect(store.older.size).toBe(0);
});

test("nor is it where all of it had gone by then", async () => {
  const { store, text, keep, hearsLate } = made();
  await keep("a=1 b=1");
  const hear = hearsLate();
  await keep("a=2 b=1");
  await keep("b=1");
  text.drop();
  await vi.advanceTimersByTimeAsync(1);
  expect(store.kept.size).toBe(0);
  await keep("c=1");
  store.opens(ROOT, OPEN);
  await keep("c=2");
  await hear();
  await vi.advanceTimersByTimeAsync(AT_MOST);
  expect(store.older.get(ROOT)).toBe("c=1");
  expect(text.notGone).toBeNull();
});

test("what is over stays known to be there through each change of the rest", async () => {
  const { store, texts, text, keep } = made();
  await keep("a=1 b=1");
  store.opens(ROOT, OPEN);
  await keep("b=1");
  expect(text.notGone).toBe(OPEN);
  await keep("b=2");
  await keep("b=3");
  expect(texts.seenFrom(ROOT)).toEqual({
    ...{ notKept: null, notGone: OPEN, earlier: null, elsewhere: [] },
  });
  store.open = null;
  await text.now();
  expect(text.notGone).toBeNull();
});

test("nothing is there once it was dropped, so what is new has lost nothing of it", async () => {
  const { store, text, keep } = made();
  await keep("a=1");
  text.drop();
  await vi.advanceTimersByTimeAsync(1);
  await keep("b=1");
  store.opens(ROOT, OPEN);
  await keep("b=2");
  expect(store.older.get(ROOT)).toBe("b=1");
  expect(text.notGone).toBeNull();
});

test("nor has one that is the first since all was dropped, whatever a backup left there", async () => {
  const { store, text, keep } = made();
  await keep("a=1");
  text.drop();
  await vi.advanceTimersByTimeAsync(1);
  store.older.set(ROOT, "x");
  store.open = { letter: "x", says: OPEN };
  await keep("b=1");
  expect(text.notGone).toBeNull();
});
