// What the app takes for granted of who reads a round: that the engine says it before anything is written,
// writes each change alone, and writes none over a panel that somebody else changed.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "vitest";
import { type PinnedEngine, startPinnedEngine } from "../../scripts/pinned-engine.ts";
import { Panel } from "../../src/panel/panel.ts";
import { type PanelOfRound, type Reviewer, wordsOf } from "../../src/panel/who.ts";
import { Turns } from "../../src/project/turns.ts";
import { Providers } from "../../src/settings/providers.ts";
import { StandInKeys } from "../support/keys.ts";
import { Lab } from "../support/lab.ts";
import { panelParts } from "../support/panel-parts.ts";
import { readPaper } from "../support/panel-read.ts";

let engine: PinnedEngine;
let lab: Lab;
let page: Panel;

beforeAll(() => {
  engine = startPinnedEngine();
});
afterAll(() => engine.stop());
beforeEach(async () => {
  lab = await Lab.open();
  page = pageOf();
});
afterEach(() => lab.close());

const pageOf = (): Panel => {
  const turns = new Turns(engine.client);
  return new Panel(turns, new Providers(turns, new StandInKeys()), panelParts());
};
const file = (round = 1) => join(lab.folder, `review/panel-${round}.yaml`);
const told = (): PanelOfRound => {
  const { told: now, failed } = page.who.state;
  if (!now || failed) throw new Error(JSON.stringify(page.who.state));
  return now;
};
const reviewer = (id: string): Reviewer => {
  const one = told().reviewers.find((each) => each.id === id);
  if (!one) throw new Error(`no ${id}`);
  return one;
};
const ids = () => told().reviewers.map(({ id }) => id);
const look = () => page.who.look(lab.folder);

test("a paper that nobody has read begins with the engine's own reviewers, and nothing is written", async () => {
  await look();
  expect(told()).toMatchObject({ round: 1, digest: null, from: "starter", before: null });
  expect(told().reviewers.length).toBeGreaterThan(1);
  for (const one of told().reviewers) {
    expect(one.remit).not.toBe("");
    expect(one).toMatchObject({ read: false, asked: [{ reader: null, read: false }] });
  }
  expect(existsSync(file())).toBe(false);
  const before = ids();
  expect(await page.who.change({ kind: "start" })).toBe(true);
  expect(told()).toMatchObject({ round: 1, from: "file" });
  expect(ids()).toEqual(before);
  expect(existsSync(file())).toBe(true);
});

test("a person's own reviewer is added, given readers, and taken out", async () => {
  await look();
  const before = ids();
  const words = { role: "統計家", remit: "Whether “the counts” add up:\nall of them.", why: "" };
  page.who.type(lab.folder, null, words);
  expect(await page.who.change({ kind: "add", words })).toBe(true);
  expect(page.who.of(lab.folder, null)).toBeNull();
  // The first change writes the reviewers that the round begins with too.
  expect(ids()).toEqual([...before, "reviewer-2"]);
  expect(reviewer("reviewer-2")).toMatchObject({ role: "統計家", remit: words.remit, why: null });
  const readers = ["lab/a-model", "Li Wei (李伟)"];
  const asked = { kind: "readers", reviewer: reviewer("reviewer-2"), readers } as const;
  expect(await page.who.change(asked)).toBe(true);
  expect(reviewer("reviewer-2").asked).toEqual(readers.map((reader) => ({ reader, read: false })));
  const none = { kind: "readers", reviewer: reviewer("reviewer-2"), readers: [] } as const;
  expect(await page.who.change(none)).toBe(true);
  expect(reviewer("reviewer-2").asked).toEqual([{ reader: null, read: false }]);
  const other = { role: "", remit: "The counts.", why: "They matter." };
  const change = { kind: "words", reviewer: reviewer("reviewer-2"), words: other } as const;
  expect(await page.who.change(change)).toBe(true);
  expect(reviewer("reviewer-2")).toMatchObject({
    role: null,
    remit: "The counts.",
    why: other.why,
  });
  expect(await page.who.change({ kind: "out", reviewer: reviewer("reviewer-2") })).toBe(true);
  expect(ids()).toEqual(before);
  // What the page has by what the engine printed is what the file says once it is read.
  const shown = told();
  await look();
  // Which command it was that changed it is the engine's to say each time.
  expect({ ...told(), changed: true }).toEqual(shown);
});

test("nothing is written over a panel that somebody else changed, and what was typed stays", async () => {
  await look();
  await page.who.change({ kind: "start" });
  const [first] = told().reviewers;
  if (!first) throw new Error("nobody");
  const theirs = `${readFileSync(file(), "utf8")}# A co-author's own line.\n`;
  writeFileSync(file(), theirs);
  const words = { role: "Mine", remit: "What I say.", why: "" };
  page.who.type(lab.folder, first.id, words);
  expect(await page.who.change({ kind: "words", reviewer: first, words })).toBe(false);
  expect(page.who.state.last).toMatchObject({
    ...{ about: first.id, kind: "words" },
    how: { kind: "refused", why: "engine", said: expect.stringContaining("changed") },
  });
  expect(readFileSync(file(), "utf8")).toBe(theirs);
  expect(page.who.of(lab.folder, first.id)).toEqual(words);
  // What is shown is what is there now, so the same words can be written over that.
  expect(await page.who.change({ kind: "words", reviewer: reviewer(first.id), words })).toBe(true);
  expect(readFileSync(file(), "utf8")).toContain("# A co-author's own line.");
});

test("what a co-author said of a reviewer meanwhile is not put back", async () => {
  await look();
  await page.who.change({ kind: "start" });
  const [first] = told().reviewers;
  if (!first) throw new Error("nobody");
  const words = { ...wordsOf(first), remit: "What I say." };
  page.who.type(lab.folder, first.id, words);
  // They have the same paper open, in an app of their own.
  const mine = page;
  page = pageOf();
  await look();
  const theirs = { ...wordsOf(first), role: "Theirs", why: "A reason\nof theirs." };
  const change = { kind: "words", reviewer: reviewer(first.id), words: theirs } as const;
  expect(await page.who.change(change)).toBe(true);
  page = mine;
  expect(await page.who.change({ kind: "words", reviewer: first, words })).toBe(false);
  const now = page.who.of(lab.folder, first.id);
  if (!now) throw new Error("what was typed is gone");
  const again = { kind: "words", reviewer: reviewer(first.id), words: now } as const;
  expect(await page.who.change(again)).toBe(true);
  expect(reviewer(first.id)).toMatchObject({ ...theirs, remit: "What I say." });
  expect(page.who.of(lab.folder, first.id)).toBeNull();
});

test("what the engine takes for no reviewer is not written, and it says why", async () => {
  await look();
  const words = { role: "Nobody", remit: " ", why: "" };
  expect(await page.who.change({ kind: "add", words })).toBe(false);
  expect(page.who.state.last?.how).toMatchObject({ kind: "refused", why: "engine" });
  expect(existsSync(file())).toBe(false);
});

test("a reviewer that was read stays, and the round after begins with the reviewers of that one", async () => {
  await readPaper(lab, engine);
  await look();
  // Everybody that was asked has read: it is the next that comes.
  expect(told()).toMatchObject({ round: 2, digest: null, from: "before", before: 1 });
  expect(told().starts.toSorted()).toEqual(["before", "starter"]);
  expect(ids()).toEqual(["statistics"]);
  await page.who.look(lab.folder, "starter");
  expect(told()).toMatchObject({ round: 2, from: "starter" });
  expect(ids()).not.toEqual(["statistics"]);
  expect(await page.who.change({ kind: "start" })).toBe(true);
  const [one] = told().reviewers;
  if (!one) throw new Error("nobody");
  expect(told()).toMatchObject({ round: 2, from: "file" });
  // Asked again for either way to begin, the engine says what is written.
  await page.who.look(lab.folder, "before");
  expect(told()).toMatchObject({ round: 2, from: "file" });
  expect(ids()).toContain(one.id);
});

test("a reviewer that one of two readers has read as is shown as read, and cannot be taken out", async () => {
  await readPaper(lab, engine);
  const panel = readFileSync(file(), "utf8");
  writeFileSync(file(), panel.replace("readers: [lab/a-model]", "readers: [lab/a-model, Li Wei]"));
  await look();
  expect(told().round).toBe(1);
  expect(reviewer("statistics")).toMatchObject({
    read: true,
    asked: [
      { reader: "lab/a-model", read: true },
      { reader: "Li Wei", read: false },
    ],
  });
  expect(await page.who.change({ kind: "out", reviewer: reviewer("statistics") })).toBe(false);
  expect(page.who.state.last?.how).toMatchObject({ kind: "refused", why: "engine" });
});
