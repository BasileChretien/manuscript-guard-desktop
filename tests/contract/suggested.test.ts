// A wording that a reader of the panel asks for, from the model that read the paper to the text and the
// record of its reading, as the page has it done. The model is a stand-in on this computer.

import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "vitest";
import { type PinnedEngine, startPinnedEngine } from "../../scripts/pinned-engine.ts";
import { Panel } from "../../src/panel/panel.ts";
import { type Point, pointsOf } from "../../src/panel/told.ts";
import type { Shown, Which } from "../../src/panel/wordings.ts";
import { Turns } from "../../src/project/turns.ts";
import { Providers } from "../../src/settings/providers.ts";
import { Writing } from "../../src/write/writing.ts";
import { StandInKeys } from "../support/keys.ts";
import { Lab } from "../support/lab.ts";
import { panelParts } from "../support/panel-parts.ts";
import { readPaper } from "../support/panel-read.ts";
import { editors, MAIN, noChecks, StandInFolder } from "../support/writing.ts";

const PARAGRAPH = "At first we read all of it. We counted the reports, and then the cases.";
const COUNTED = { old: "We counted", new: "Two of us counted" };
const READ = { old: "we read all of it", new: "each of us read all of it" };
const NOWHERE = { old: "They were asked twice", new: "They were asked once" };
const LONG = 120_000;

let engine: PinnedEngine;
/** The paper once it was read, and where the record of that is in it. Each test has a copy. */
let lab: Lab;
let file: string;
let folder: string;
let panel: Panel;
let writing: Writing;
/** The record, on the disk. */
let record: string;

beforeAll(async () => {
  engine = startPinnedEngine();
  lab = await Lab.open();
  lab.write(PARAGRAPH);
  lab.finds(
    { severity: "major", finding: "Say who counted.", edits: [COUNTED] },
    { severity: "minor", finding: "Say who read, and how often.", edits: [READ, NOWHERE] },
  );
  file = relative(lab.folder, (await readPaper(lab, engine)).file);
}, LONG);
afterAll(async () => {
  lab.close();
  await engine.stop();
});

beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), "manuscript-guard-desktop-論文-"));
  cpSync(lab.folder, folder, { recursive: true });
  record = join(folder, file);
  const { unsaved, aside } = new StandInFolder();
  writing = new Writing(engine.client, unsaved, aside, noChecks(), editors().edit);
  const wordings = { engine: engine.client, papers: (one: string) => writing.of(one) };
  const turns = new Turns(engine.client);
  panel = new Panel(turns, new Providers(turns, new StandInKeys()), panelParts({ wordings }));
  await rests();
}, LONG);
afterEach(async () => {
  // What it reads by itself has ended by then, so that the folder can go.
  await rests();
  rmSync(folder, { recursive: true, force: true });
}, LONG);

/** Waits until the page has read all there is to read by itself. */
const rests = async () => {
  await panel.wrote.look(folder);
  await settles();
};
const settles = () =>
  expect.poll(() => panel.wordings.state.asking || panel.held, { timeout: LONG }).toBe(false);

const onDisk = () => readFileSync(join(folder, MAIN), "utf8");
const inRecord = () => readFileSync(record, "utf8");
const points = (): Point[] => {
  const [round] = panel.wrote.state.told?.rounds ?? [];
  if (!round) throw new Error(JSON.stringify(panel.wrote.state.failed));
  return pointsOf(round);
};
/** The wording of these points that asks for these new words. */
function asked({ new: now }: { new: string }): { which: Which; shown: Shown | null; point: Point } {
  for (const point of points()) {
    for (const [at, edit] of point.raised.edits.entries()) {
      const which = { record: point.record.file, point: point.place, edit: at + 1 };
      if (edit.new === now) {
        return { which, point, shown: panel.wordings.of(folder, which, edit) };
      }
    }
  }
  throw new Error(`nobody asks for ${now}`);
}
const went = () => panel.wordings.state.last?.went;

test("each is given with its place, or with why it has none, and nothing is written by that", () => {
  expect(panel.wordings.state.failed).toBeNull();
  const { shown } = asked(COUNTED);
  expect(shown).toMatchObject({
    wording: { state: "stands", answered: false, why: null },
    taking: { proposal: { file: MAIN, section: "Methods", passage: COUNTED.old } },
    around: { before: "At first we read all of it. ", after: " the reports, and then the cases." },
  });
  expect(shown?.wording.spots).toEqual([{ file: MAIN, line: 3, section: "Methods" }]);
  expect(asked(NOWHERE).shown).toMatchObject({
    wording: { state: "no-place", why: expect.stringMatching(/\w/) },
    taking: null,
  });
  for (const one of [MAIN, file]) {
    expect(readFileSync(join(folder, one))).toEqual(readFileSync(join(lab.folder, one)));
  }
});

test(
  "one that is accepted is in the text, and is the answer to its point",
  async () => {
    const text = onDisk();
    await panel.wordings.take(asked(COUNTED).which);
    expect(went()).toMatchObject({ kind: "taken", how: "as proposed", words: COUNTED.new });
    expect(onDisk()).toBe(text.replace(COUNTED.old, COUNTED.new));
    expect(writing.of(folder).state.open[0]?.text).toBe(onDisk());
    expect(inRecord()).toContain(COUNTED.new);
    await rests();
    const { shown, point } = asked(COUNTED);
    expect(shown).toMatchObject({ wording: { state: "reads-so", answered: true }, taking: null });
    expect(point.raised.answered).toBe(true);
    expect(point.raised.answer?.resolution).toContain(COUNTED.new);
  },
  LONG,
);

test(
  "the person's own words go in its place, and the record says that they are theirs",
  async () => {
    const { which } = asked(COUNTED);
    panel.wordings.word(which, "Both of us counted");
    await panel.wordings.take(which);
    expect(went()).toMatchObject({ kind: "taken", how: "changed" });
    expect(onDisk()).toContain("Both of us counted the reports");
    await rests();
    const { answer } = asked(COUNTED).point.raised;
    expect(answer?.resolution).toContain("“Both of us counted”, in the author's own words");
  },
  LONG,
);

test(
  "one that is refused writes nothing, and is offered no more",
  async () => {
    const [text, was] = [onDisk(), inRecord()];
    await panel.wordings.refuse(asked(COUNTED).which);
    expect(went()).toEqual({ kind: "refused", isWritten: false });
    expect([onDisk(), inRecord()]).toEqual([text, was]);
    await rests();
    expect(asked(COUNTED).shown).toMatchObject({
      wording: { state: "stands", answered: false },
      ...{ taking: null, isRefused: true },
    });
    expect(asked(COUNTED).point.raised.answered).toBe(false);
  },
  LONG,
);

test(
  "where the paragraph, the words or the record have changed since, nothing is written",
  async () => {
    const { which } = asked(COUNTED);
    const was = inRecord();
    const changed = onDisk().replace("all of it", "half of it");
    writeFileSync(join(folder, MAIN), changed);
    await panel.wordings.take(which);
    expect(went()).toEqual({ kind: "moved" });
    expect([onDisk(), inRecord()]).toEqual([changed, was]);
    await rests();
    // Somebody else answers the point.
    const answers = `${was.replace(
      /^(\s*)finding: Say who counted\.$/m,
      "$&\n$1resolution: It is said.\n$1resolved_on: 2026-12-31",
    )}`;
    expect(answers).not.toBe(was);
    writeFileSync(record, answers);
    await panel.wordings.take(which);
    expect(went()).toMatchObject({ kind: "not-taken", trouble: { why: "answered" } });
    expect([onDisk(), inRecord()]).toEqual([changed, answers]);
    await rests();
    expect(asked(COUNTED).shown).toMatchObject({ wording: { answered: true }, taking: null });
  },
  LONG,
);

test(
  "of a point that asks for two, the one that is refused is told with the one that is taken",
  async () => {
    writeFileSync(join(folder, MAIN), `${onDisk()}\nThey were asked twice.\n`);
    await rests();
    await panel.wordings.take(asked(READ).which);
    await rests();
    expect(asked(NOWHERE).shown).toMatchObject({
      wording: { answered: true },
      taking: { proposal: { passage: NOWHERE.old } },
    });
    await panel.wordings.refuse(asked(NOWHERE).which);
    expect(went()).toEqual({ kind: "refused", isWritten: true });
    await rests();
    const { answer } = asked(READ).point.raised;
    expect(answer?.resolution).toContain("each of us read all of it");
    expect(answer?.resolution).toMatch(/“They were asked twice” was refused/);
  },
  LONG,
);

test(
  "and it is so where the records were not read again between the two",
  async () => {
    writeFileSync(join(folder, MAIN), `${onDisk()}\nThey were asked twice.\n`);
    await rests();
    const { which } = asked(NOWHERE);
    await panel.wordings.take(asked(READ).which);
    await panel.wordings.refuse(which);
    expect(went()).toEqual({ kind: "refused", isWritten: true });
    expect(inRecord()).toMatch(/“They were asked twice”\s+was\s+refused/);
  },
  LONG,
);

test(
  "one that was taken is said to be in the text until the old words are back",
  async () => {
    const before = onDisk();
    await panel.wordings.take(asked(COUNTED).which);
    await rests();
    expect(went()).toMatchObject({ kind: "taken", file: MAIN });
    writeFileSync(join(folder, MAIN), before);
    await rests();
    expect(went()).toBeUndefined();
    // Its point keeps the answer, as the page says.
    expect(asked(COUNTED).shown?.wording.answered).toBe(true);
  },
  LONG,
);

test("a round that is not there is refused in the engine's words", async () => {
  await panel.wordings.ask(folder, 7);
  expect(panel.wordings.state.failed).toMatchObject({
    kind: "refused",
    said: expect.stringMatching(/round 7/),
  });
});
