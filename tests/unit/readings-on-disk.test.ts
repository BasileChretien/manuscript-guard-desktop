// What a person read for the panel and did not finish, on this computer: that it goes once it is filed or
// thrown away, also where another program had it at that moment, and that the page knows what is there.

import { expect, test } from "vitest";
import type { Readings } from "../../src/panel/readings.ts";
import { StandInStore } from "../support/letters.ts";
import { FOLDER } from "../support/panel-answers.ts";
import { personPage, WHICH } from "../support/panel-readings.ts";
import { OUTSIDER } from "../support/panel-who.ts";

const OPEN = "Another program has it open.";
const OTHER = "C:/papers/other";
const GOOD = { unread: null, notKept: null, notGone: null, earlier: null, elsewhere: [] };
const FOUND = "Who counted?";
const THIRD = { ...WHICH, reviewer: "reviewer-3" };

/** What is kept of this paper, as one text. */
const onDisk = (store: StandInStore) =>
  `${store.kept.get(FOLDER) ?? ""} ${store.older.get(FOLDER) ?? ""}`;
const begins = (readings: Readings) =>
  readings.open(FOLDER, 2, { ...OUTSIDER, id: THIRD.reviewer }, "Li Wei");

/** A whole reading is kept, and another with no more than this, and then a backup has their file. */
async function twoBegun(words: Parameters<Readings["type"]>[0] = { verdict: "pass" }) {
  const store = new StandInStore();
  const one = personPage(store);
  await one.reads();
  one.readings.type({ summary: "It is short." });
  await begins(one.readings);
  one.readings.type(words);
  await one.readings.keepNow();
  store.opens(FOLDER, OPEN);
  return { ...one, store };
}

test("the last that is thrown away and cannot go is said to be there, until it is gone", async () => {
  const store = new StandInStore();
  const one = personPage(store);
  await one.reads();
  await one.readings.keepNow();
  store.opens(FOLDER, OPEN);
  one.readings.drop(WHICH);
  await one.readings.keepNow();
  expect(one.readings.onDisk(FOLDER)).toEqual({ ...GOOD, isThere: false, notGone: OPEN });
  store.open = null;
  await one.readings.keepNow();
  expect(one.readings.onDisk(FOLDER)).toEqual({ ...GOOD, isThere: false });
  expect(store.kept.size).toBe(0);
});

const KEY = 1;
test.each<[string, (readings: Readings) => void]>([
  ["a reading that is thrown away", (readings) => readings.drop(WHICH)],
  ["one of which there is no more than how the paper stands", (readings) => readings.drop(THIRD)],
  ["a point that is taken out", (readings) => readings.takeOut(KEY)],
  ["the words of a point", (readings) => readings.typeOf(KEY, { words: " " })],
  ["how serious a point is", (readings) => readings.typeOf(KEY, { severity: null })],
  ["what was made of the paper in short", (readings) => readings.type({ summary: "" })],
])("%s goes, and until then is said to be there, beside what is still begun", async (_, change) => {
  const { readings, store } = await twoBegun();
  await readings.goOn(WHICH);
  const before = store.kept.get(FOLDER);
  change(readings);
  await readings.keepNow();
  expect(readings.onDisk(FOLDER)).toEqual({ ...GOOD, isThere: true, notGone: OPEN });
  expect(store.older.get(FOLDER)).toBe(before);
  store.open = null;
  await readings.keepNow();
  expect(readings.onDisk(FOLDER)).toEqual({ ...GOOD, isThere: true });
  expect(store.older.size).toBe(0);
});

test("so does one that is filed", async () => {
  const { readings, store, selects } = await twoBegun();
  await readings.goOn(WHICH);
  expect(selects("412")).not.toBeNull();
  await readings.look();
  await readings.file();
  await readings.keepNow();
  expect(readings.of(WHICH)).toBeNull();
  expect(readings.onDisk(FOLDER)).toEqual({ ...GOOD, isThere: true, notGone: OPEN });
  expect(onDisk(store)).toContain(FOUND);
  store.open = null;
  await readings.keepNow();
  expect(onDisk(store)).not.toContain(FOUND);
});

test("an older state of what is still begun is no matter to speak of, and goes too", async () => {
  const { readings, store } = await twoBegun();
  await readings.goOn(WHICH);
  readings.type({ summary: "It is long.", verdict: "reject" });
  readings.typeOf(KEY, { words: "Who counted them?", severity: "minor" });
  await readings.keepNow();
  expect(store.older.size).toBe(1);
  expect(readings.onDisk(FOLDER)).toEqual({ ...GOOD, isThere: true });
  store.open = null;
  await readings.keepNow();
  expect(store.older.size).toBe(0);
});

test("that one of another paper could not go is said at the one they are at", async () => {
  const { readings } = await twoBegun();
  readings.drop(WHICH);
  await readings.keepNow();
  const elsewhere = [{ project: FOLDER, said: OPEN, isOver: true }];
  expect(readings.onDisk(OTHER)).toEqual({ ...GOOD, isThere: false, elsewhere });
});

test("what cannot be read can be thrown away", async () => {
  const store = new StandInStore();
  store.kept.set(FOLDER, '{"all": [{}]}');
  const { readings, who } = personPage(store);
  await who.look(FOLDER);
  expect(readings.onDisk(FOLDER)).toEqual({ ...GOOD, isThere: false, unread: { said: null } });
  readings.discard(FOLDER);
  await readings.keepNow();
  expect(readings.onDisk(FOLDER)).toEqual({ ...GOOD, isThere: false });
  expect(store.kept.size).toBe(0);
});

/** The page could not read what was kept, and reads it again as the person does this. */
async function asItIsRead(does: (readings: Readings) => Promise<void>) {
  const { store } = await twoBegun();
  store.open = null;
  store.says = OPEN;
  const one = personPage(store);
  await one.who.look(FOLDER);
  expect(one.readings.onDisk(FOLDER).unread).toEqual({ said: OPEN });
  store.says = null;
  const { promise, resolve } = Promise.withResolvers<string | null>();
  const { held } = store;
  store.held = () => promise;
  const coming = one.readings.enter(FOLDER);
  await does(one.readings);
  resolve(await held(FOLDER));
  await coming;
  await one.readings.keepNow();
  store.held = held;
  const next = personPage(store);
  await next.who.look(FOLDER);
  return [one.readings, next.readings];
}

test("what is written while the rest is still being read takes no place of it", async () => {
  const both = await asItIsRead(async (readings) => {
    await begins(readings);
    readings.type({ summary: "Another." });
  });
  for (const readings of both) {
    expect(readings.of(THIRD)).toMatchObject({ summary: "Another.", verdict: null });
    expect(readings.of(WHICH)).toMatchObject({ summary: "It is short." });
    expect(readings.begunIn(FOLDER)).toHaveLength(2);
  }
});

test("nor does a reading that is opened and has nothing in it yet", async () => {
  for (const readings of await asItIsRead(begins)) {
    expect(readings.of(THIRD)).toMatchObject({ verdict: "pass" });
    expect(readings.begunIn(FOLDER)).toHaveLength(2);
  }
});
