// What the app takes for granted of an answer to a panel's reader: that the engine writes it in the
// reading's record and nothing else there, says what the record then has, and refuses what is not an
// author's to say.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "vitest";
import { type PinnedEngine, startPinnedEngine } from "../../scripts/pinned-engine.ts";
import { Panel } from "../../src/panel/panel.ts";
import { type Point, pointsOf, type Told } from "../../src/panel/told.ts";
import { Turns } from "../../src/project/turns.ts";
import { Providers } from "../../src/settings/providers.ts";
import { StandInKeys } from "../support/keys.ts";
import { Lab, VARIABLE } from "../support/lab.ts";

const KEY = "invented-key-of-nobody";
const WORDS = "We counted the reports of two years.";
const WHY = "Why two years?";
const WHO = "Say who counted: “one” or two?";
const ADA = { given: "Ada", family: "Example", orcid: "0000-0002-1825-0097" };
/** Two that nothing in the file tells apart. */
const TWIN = { given: "Li", family: "Wei" };
let engine: PinnedEngine;
let lab: Lab;
/** The record of the reading, as the model's words were filed in it. */
let file: string;
let filed: string;
let page: Panel;
let turns: Turns;

const authors = () => lab.authors(ADA, TWIN, TWIN);
const pageOf = (): Panel => new Panel(turns, new Providers(turns, new StandInKeys()));

/** A paper that one model has read, with a serious point, a small one and a remark. */
beforeAll(async () => {
  engine = startPinnedEngine();
  lab = await Lab.open();
  lab.panel("lab/a-model");
  authors();
  lab.write(WORDS);
  lab.finds(
    { severity: "major", finding: WHY, quote: WORDS },
    { severity: "minor", finding: WHO, quote: WORDS },
    { severity: "comment", finding: "A fine start." },
  );
  const keys = new StandInKeys();
  await keys.keep({ variable: VARIABLE, address: lab.address }, KEY);
  const run: PinnedEngine["client"]["run"] = (job, on) => {
    const given = job.keys?.map((one) => ({ ...one, key: KEY }));
    return engine.client.run({ ...job, ...(given && { keys: given }) }, on);
  };
  turns = new Turns({ run });
  const first = new Panel(turns, new Providers(turns, keys));
  await first.look(lab.folder);
  await first.send();
  const [round] = first.wrote.state.told?.rounds ?? [];
  file = join(lab.folder, round?.reviewers[0]?.readings[0]?.file ?? "");
  filed = readFileSync(file, "utf8");
});
afterAll(async () => {
  lab.close();
  await engine.stop();
});

beforeEach(async () => {
  writeFileSync(file, filed);
  authors();
  page = pageOf();
  await again();
});
// What a page reads by itself after an answer has ended by then, so that the folder can go.
afterEach(() => again());

const told = (): Told => {
  const { state } = page.wrote;
  if (!state.told || state.failed) throw new Error(JSON.stringify(state));
  return state.told;
};
const points = (): Point[] => told().rounds.flatMap(pointsOf);
const point = (finding: string): Point => {
  const one = points().find(({ raised }) => raised.finding === finding);
  if (!one) throw new Error(`no ${finding}`);
  return one;
};
/** What the checks say of the record that a person wrote in it, by their names. */
const saidOf = () =>
  told().rounds.flatMap((round) =>
    [
      ...round.findings,
      ...round.reviewers.flatMap(({ readings }) =>
        readings.flatMap((one) => [
          ...one.findings,
          ...one.raised.flatMap((each) => each.findings),
        ]),
      ),
    ].map(({ code }) => code),
  );
const again = () => page.wrote.look(lab.folder);
const last = () => page.answers.state.last?.how;

test("each kind of answer is in the record as the page then shows it, and the seal holds", async () => {
  const { answers } = page;
  expect(saidOf()).toContain("open-major-finding");
  const done = "Two years: “all there are”.\nThe Methods say it.";
  expect(await answers.write(lab.folder, point(WHY), { kind: "done", words: done })).toBe(true);
  // What the page has at once, by what the engine printed, is what the record says once it is read.
  const shown = points().map(({ raised, record: its }) => [raised.answer, its.digest]);
  expect(shown[0]?.[0]).toMatchObject({ overridden: null, overridden_by: null });
  await again();
  expect(points().map(({ raised, record: its }) => [raised.answer, its.digest])).toEqual(shown);
  expect(saidOf()).not.toContain("open-major-finding");
  const act = { kind: "leave", words: "One is enough.", by: ADA.orcid } as const;
  expect(await answers.write(lab.folder, point(WHO), act)).toBe(true);
  await again();
  expect(point(WHO).raised).toMatchObject({
    ...{ answered: true },
    answer: { resolution: null, overridden: "One is enough.", overridden_by: "Ada Example" },
  });
  expect(saidOf()).not.toContain("reading-altered");
  expect(saidOf()).not.toContain("reading-unsealed");
  // Each line that was there is there still, in its order.
  const now = readFileSync(file, "utf8").split("\n");
  let from = 0;
  for (const line of filed.split("\n")) {
    const at = now.indexOf(line, from);
    expect(at, line).toBeGreaterThanOrEqual(from);
    from = at + 1;
  }
  expect(await answers.write(lab.folder, point(WHO), { kind: "back" })).toBe(true);
  expect(await answers.write(lab.folder, point(WHY), { kind: "back" })).toBe(true);
  await again();
  expect(points().every(({ raised }) => !raised.answered && raised.answer === null)).toBe(true);
  expect(saidOf()).not.toContain("reading-altered");
  expect(saidOf()).toContain("open-major-finding");
});

test("a point made less serious by hand is said to be a reading that was changed", async () => {
  expect(filed).toContain("severity: major");
  writeFileSync(file, filed.replace("severity: major", "severity: minor"));
  await again();
  expect(saidOf()).toContain("reading-altered");
});

test("an answer is not written over another's, and both are there", async () => {
  const shown = point(WHO);
  const elsewhere = pageOf();
  await elsewhere.wrote.look(lab.folder);
  const theirs = { kind: "done", words: "A co-author's own." } as const;
  expect(await elsewhere.answers.write(lab.folder, shown, theirs)).toBe(true);
  elsewhere.wrote.pause();
  const mine = { kind: "done" as const, done: "Two of us.", leave: "", by: null };
  page.answers.type(lab.folder, shown.mark, mine);
  const saved = await page.answers.write(lab.folder, shown, { kind: "done", words: "Two of us." });
  expect(saved).toBe(false);
  expect(last()).toMatchObject({ kind: "refused", outcome: { exit: 2 } });
  await again();
  expect(point(WHO).raised.answer?.resolution).toBe("A co-author's own.");
  expect(page.answers.of(lab.folder, shown.mark)).toEqual(mine);
  // With no change in between it is written.
  expect(
    await page.answers.write(lab.folder, point(WHO), { kind: "done", words: "Two of us." }),
  ).toBe(true);
});

test("only an author can leave a point as it is, and the page has them from the engine", async () => {
  const leave = (by: string) =>
    page.answers.write(lab.folder, point(WHY), { kind: "leave", words: "No.", by });
  for (const nobody of ["lab/a-model", "a-model", "Li Wei"]) {
    expect(await leave(nobody), nobody).toBe(false);
    expect(last()).toMatchObject({ kind: "refused", why: "engine", outcome: { exit: 2 } });
    expect(readFileSync(file, "utf8")).toBe(filed);
  }
  await page.answers.askAuthors(lab.folder);
  expect(page.answers.state.authors).toMatchObject({
    failed: null,
    list: [
      { name: "Ada Example", as: ADA.orcid },
      { name: "Li Wei", as: null },
      { name: "Li Wei", as: null },
    ],
  });
  expect(await leave(ADA.orcid)).toBe(true);
});

test("of two points of one name, the one that was shown is answered", async () => {
  const ids = points().map(({ raised }) => raised.id);
  const [first, second] = ids;
  if (!first || !second) throw new Error("no two");
  writeFileSync(file, filed.replace(`id: ${second}`, `id: ${first}`));
  await again();
  expect(points().filter(({ raised }) => raised.id === first)).toHaveLength(2);
  expect(await page.answers.write(lab.folder, point(WHO), { kind: "done", words: "Two." })).toBe(
    true,
  );
  await again();
  expect(point(WHO).raised.answer?.resolution).toBe("Two.");
  expect(point(WHY).raised.answer).toBeNull();
});

test("where the authors cannot be told, the engine says why", async () => {
  writeFileSync(join(lab.folder, "authors.yaml"), "authors: [\n");
  await page.answers.askAuthors(lab.folder);
  const { failed, list } = page.answers.state.authors ?? {};
  expect(list).toBeNull();
  expect(failed?.said).not.toBe("");
});
