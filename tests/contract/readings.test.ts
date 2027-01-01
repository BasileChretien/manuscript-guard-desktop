// What the app takes for granted of a person's reading: that the engine files it as it was given, seals
// it, finds the words it quotes where the page shows numbers, and files nothing on another paper than the
// one that was read.

import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "vitest";
import { type PinnedEngine, startPinnedEngine } from "../../scripts/pinned-engine.ts";
import { Panel } from "../../src/panel/panel.ts";
import { PaperToRead } from "../../src/panel/paper-to-read.ts";
import type { Reviewer } from "../../src/panel/who.ts";
import { Turns } from "../../src/project/turns.ts";
import { Providers } from "../../src/settings/providers.ts";
import { analysed } from "../support/analysis.ts";
import { StandInKeys } from "../support/keys.ts";
import { Lab } from "../support/lab.ts";
import { StandInStore } from "../support/letters.ts";
import { wordingParts } from "../support/wordings.ts";
import { editors, type StandInEditor } from "../support/writing.ts";

const WORDS = "The mean age was {{results.age.mean}} years, as others found [@smith2020].";
const PLAIN = "We counted the reports of two years.";
const WHO = "Li Wei (李伟)";
let engine: PinnedEngine;
let lab: Lab;
let page: Panel;
let made: StandInEditor[];
let store: StandInStore;

beforeAll(async () => {
  engine = startPinnedEngine();
  lab = await Lab.open();
  await analysed(lab.folder);
});
afterAll(async () => {
  lab.close();
  await engine.stop();
});
beforeEach(() => {
  rmSync(join(lab.folder, "review"), { recursive: true, force: true });
  lab.write(`${PLAIN} ${WORDS}\n\nSee {{table.baseline}}.`);
  lab.panel();
  store = new StandInStore();
  page = pageOf();
});
// What it reads by itself has ended by then, so that the folder can go.
afterEach(() => page.wrote.look(lab.folder));

const pageOf = (): Panel => {
  const turns = new Turns(engine.client);
  const stand = editors();
  made = stand.made;
  return new Panel(turns, new Providers(turns, new StandInKeys()), {
    answers: new StandInStore(),
    reading: { text: engine.client.text, edit: stand.edit, store },
    wordings: wordingParts().parts,
  });
};
const paper = (): PaperToRead => {
  const { paper: shown } = page.readings.state;
  if (!(shown instanceof PaperToRead)) throw new Error(JSON.stringify(shown));
  return shown;
};
const reviewer = (): Reviewer => {
  const [one] = page.who.state.told?.reviewers ?? [];
  if (!one) throw new Error(JSON.stringify(page.who.state));
  return one;
};
const opens = async (who = WHO) => {
  await page.who.look(lab.folder);
  await page.readings.open(lab.folder, 1, reviewer(), who);
};
const MAIN = "manuscript/main.md";
/** The person selects these words, and says something about them. */
const finds = (words: string | null, finding: string, severity: "major" | "comment" = "major") => {
  let about = null;
  if (words !== null) {
    const sheet = paper().sheet(MAIN, "The paper");
    const editor = made.find((one) => one === sheet);
    const from = editor?.text.indexOf(words) ?? -1;
    if (!editor || from < 0) throw new Error(`no ${words}`);
    editor.select({ from, to: from + words.length });
    about = paper().selected(MAIN);
    if (!about) throw new Error("nothing is selected");
  }
  const key = page.readings.add(about);
  page.readings.typeOf(key, { severity, words: finding });
};
const said = () => page.readings.state.last?.said;
const reading = () => {
  const { told } = page.wrote.state;
  return told?.rounds[0]?.reviewers[0]?.readings[0];
};
const records = () => {
  const folder = join(lab.folder, "review", "round-1");
  return existsSync(folder) ? readdirSync(folder) : [];
};

test("a finished reading is filed whole and sealed, with each point where the paper prints it", async () => {
  await opens();
  expect(paper().files.map(({ file }) => file)).toEqual([MAIN]);
  expect(paper().names).toBe("shown");
  finds(PLAIN, "Why two years?\n\nSay “why”.");
  finds(WORDS, "Whose age: all of them?");
  finds(null, "A fine start.", "comment");
  page.readings.type({ verdict: "major-revision", summary: "It is not said what was counted." });
  await page.readings.look();
  expect(said()).toMatchObject({
    kind: "given",
    value: { findings: [{ quote: "found" }, { quote: "found" }, { quote: null }] },
  });
  expect(records()).toEqual([]);
  await page.readings.file();
  expect(page.readings.state).toMatchObject({ at: null, paper: null, begun: [] });
  expect(records()).toHaveLength(1);
  expect(page.readings.state.filed?.file).toBe(`review/round-1/${records()[0]}`);
  // The page has read what was filed, as it reads what a model wrote.
  expect(reading()).toMatchObject({
    ...{ who: WHO, verdict: "major-revision", summary: "It is not said what was counted." },
    raised: [
      { severity: "major", finding: "Why two years?\n\nSay “why”." },
      { severity: "major", finding: "Whose age: all of them?" },
      { severity: "comment", finding: "A fine start." },
    ],
  });
  expect(reading()?.findings.map(({ code }) => code) ?? []).not.toContain("reading-unsealed");
  expect(
    reading()?.raised.flatMap(({ findings }) => findings.map(({ code }) => code)),
  ).not.toContain("finding-unanchored");
  // And the reviewer is one that was read.
  expect(page.who.state.told).toMatchObject({ round: 2 });
  expect(await store.held(lab.folder)).toBeNull();
});

test("a point made less serious after that is said to be a reading that was changed", async () => {
  await opens();
  finds(PLAIN, "Why two years?");
  page.readings.type({ verdict: "reject" });
  await page.readings.look();
  await page.readings.file();
  const file = join(lab.folder, page.readings.state.filed?.file ?? "");
  const filed = readFileSync(file, "utf8");
  expect(filed).toContain("severity: major");
  writeFileSync(file, filed.replace("severity: major", "severity: minor"));
  await page.wrote.look(lab.folder);
  const codes = page.wrote.state.told?.rounds.flatMap((round) => [
    ...round.findings,
    ...round.reviewers.flatMap(({ readings }) => readings.flatMap((one) => one.findings)),
  ]);
  expect(codes?.map(({ code }) => code)).toContain("reading-altered");
});

test("the engine says which words it cannot look for, and files nothing by saying so", async () => {
  await opens();
  finds("two years", "Which two?");
  finds("See {{table.baseline}}.", "It says too little.");
  page.readings.type({ verdict: "minor-revision" });
  await page.readings.look();
  expect(said()).toMatchObject({
    kind: "given",
    value: { findings: [{ quote: "too-short", words: 2 }, { quote: "too-short" }] },
  });
  expect(records()).toEqual([]);
});

test("nothing is filed on a paper that has changed since it was shown", async () => {
  await opens();
  finds(PLAIN, "Why two years?");
  page.readings.type({ verdict: "minor-revision" });
  await page.readings.look();
  lab.write("We counted the reports of three years, and of no other.");
  await page.readings.file();
  expect(said()).toEqual({ kind: "changed" });
  expect(records()).toEqual([]);
  // What they found is there, and is of the paper as it is now once they say so.
  await page.readings.show();
  expect(page.readings.isOther).toBe(true);
  const [found] = page.readings.begunIn(lab.folder)[0]?.found ?? [];
  if (!found?.about) throw new Error("it is gone");
  expect(paper().placeOf(found.about)).toBeNull();
  await page.readings.look();
  expect(said()).toBeUndefined();
  page.readings.accept();
  await page.readings.look();
  expect(said()).toMatchObject({ kind: "given", value: { findings: [{ quote: "not-found" }] } });
  await page.readings.file();
  expect(records()).toHaveLength(1);
});

test("a reading that is there is not filed twice, and one that was kept meanwhile goes", async () => {
  await opens();
  // The engine writes lines of its own, and what is filed is known again all the same.
  finds(PLAIN, `Why two years?\n\n${"Nobody says why these two were taken. ".repeat(6)}`);
  finds(WORDS, "Whose age?  ");
  finds(null, " A fine\nstart. ", "comment");
  const summary = ` It holds.\n\n${"What was counted is not said in full. ".repeat(6)}`;
  page.readings.type({ verdict: "minor-revision", summary });
  await page.readings.keepNow();
  const kept = await store.held(lab.folder);
  if (kept === null) throw new Error("nothing was kept");
  await page.readings.look();
  await page.readings.file();
  expect(records()).toHaveLength(1);
  // The app was closed before it knew.
  await store.keep(lab.folder, kept);
  page = pageOf();
  await page.wrote.look(lab.folder);
  await page.who.look(lab.folder);
  expect(page.readings.begunIn(lab.folder)).toEqual([]);
  // The same person, as the same reviewer, once more.
  await page.readings.open(lab.folder, 1, { ...reviewer(), id: "statistics" }, WHO);
  finds(PLAIN, "Something else.");
  page.readings.type({ verdict: "pass" });
  await page.readings.look();
  expect(said()).toMatchObject({ kind: "refused", said: expect.stringContaining("already") });
  expect(records()).toHaveLength(1);
});
