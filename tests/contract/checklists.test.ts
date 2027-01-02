// The reporting checklist of a paper against the pinned engine: a guideline fetched from its publisher, which
// is a server on this computer, and its items answered on the page's own calls. The paper and the guideline
// are invented.

import {
  existsSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { type PinnedEngine, startPinnedEngine } from "../../scripts/pinned-engine.ts";
import type { Capabilities } from "../../src/engine/capabilities.ts";
import { PaperText } from "../../src/panel/paper-to-read.ts";
import { Turns } from "../../src/project/turns.ts";
import {
  type Answer,
  type ChecklistsOf,
  ChecklistsOfPapers,
  canAnswer,
  standingOf,
} from "../../src/send/checklist.ts";
import { itemAt, listAt } from "../../src/send/told-checklist.ts";
import { AWAY, ITEMS, item, list, told } from "../support/checklists.ts";
import { GUIDED, guided, type Publisher, publisher } from "../support/guided-paper.ts";
import { SENTENCE } from "../support/ready-paper.ts";
import { editors } from "../support/writing.ts";

const root = realpathSync.native(mkdtempSync(join(tmpdir(), "manuscript-guard-test-項目 3-")));
const { NAME } = GUIDED;
const MAIN = join(root, "manuscript", "main.md");
const PAPER = join(root, "paper.yaml");
let engine: PinnedEngine;
let document: Capabilities & { output_schemas: Record<string, unknown> };
let site: Publisher;
let lists: ChecklistsOf;
let close: () => void;

beforeAll(async () => {
  engine = startPinnedEngine();
  document = (await engine.client.capabilities()) as typeof document;
  site = await publisher();
  await guided(root, site.address);
  const { edit } = editors();
  lists = new ChecklistsOfPapers(new Turns(engine.client), {
    text: (request, params) => engine.client.text(request, params),
    edit,
  }).of(root);
});
afterAll(async () => {
  close?.();
  await engine.stop();
  await site.close();
  rmSync(root, { recursive: true, force: true });
});

const now = (id: string) => {
  const one = itemAt(lists.state.told, NAME, id);
  if (!one) throw new Error(JSON.stringify(lists.state.failed));
  return one;
};
const answers = () => readFileSync(join(root, GUIDED.ANSWERS), "utf8");
/** The person gives this answer, and says yes to it. */
async function gives(id: string, answer: Answer) {
  lists.ask({ list: NAME, item: id }, answer);
  expect(lists.state.asked).toMatchObject({ item: id });
  await lists.give();
  return lists.state.last;
}
/** The paper is on the page, with what it names as a reader sees it. */
const shownAgain = (has = "") =>
  vi.waitFor(() => {
    const { paper } = lists.state;
    if (!(paper instanceof PaperText)) throw new Error("the paper is not shown");
    expect(paper.names).toBe("shown");
    expect(paper.sheet("manuscript/main.md", "")?.here.text).toContain(has);
  }, 60_000);
const quote = (words: string, where: string | null = null): Answer => ({
  ...{ kind: "quote", quote: words, where },
});

/** What this reads of a JSON Schema. */
interface Schema {
  required: string[];
  properties: Record<string, Schema>;
  $defs: Record<string, Schema>;
}

test("the engine has the three commands with what the page gives them", () => {
  expect(canAnswer(document)).toBe(true);
});

test("the tests of the page say what the engine's schema does", () => {
  const schema = document.output_schemas["checklist.schema.json"] as Schema;
  const keys = (one: object) => Object.keys(one).toSorted();
  expect(keys(told(list(ITEMS)))).toEqual(schema.required.toSorted());
  expect(keys(item("1", "the title"))).toEqual(schema.$defs.item?.required.toSorted());
  // The page has no use for the day the document was fetched and the studies it is for, and they are there.
  expect(keys(list(ITEMS))).toEqual(schema.$defs.checklist?.required.toSorted());
  expect(keys(AWAY)).toEqual(schema.$defs.checklist?.required.toSorted());
});

test("a guideline is fetched and made a list of, and its publisher is asked once", async () => {
  await lists.look();
  expect(standingOf(lists.state)).toEqual({ kind: "left", items: 0, away: 1, unread: 0 });
  expect(listAt(lists.state.told, NAME)).toMatchObject({ state: "not-retrieved", can_fetch: true });
  expect(site.asked).toEqual([]);
  site.isGone = true;
  await lists.fetch(NAME);
  // The engine says why on the same stream as the rest, which is not its answer as data.
  expect(lists.state.fetched).toMatchObject({
    ...{ how: "not-fetched", list: NAME },
    said: expect.stringContaining("FAILED"),
  });
  site.isGone = false;
  await lists.fetch(NAME);
  expect(lists.state.fetched).toEqual({ list: NAME, how: "here", doubt: null });
  expect(site.asked).toEqual(["GET /guideline.xml", "GET /guideline.xml"]);
  const here = listAt(lists.state.told, NAME);
  expect(here).toMatchObject({ long_name: GUIDED.IN_FULL, licence: GUIDED.LICENCE });
  expect(here?.items.map(({ topic, id, text }) => [topic, id, text])).toEqual(GUIDED.ITEMS);
  expect(standingOf(lists.state)).toEqual({ kind: "left", items: 4, away: 0, unread: 0 });
  expect(existsSync(join(root, GUIDED.ANSWERS))).toBe(false);
});

test("words of the paper are written as the answer, with the heading they stand under", async () => {
  close = lists.open();
  await shownAgain();
  const shown = "The mean age was 63.4 years.";
  expect(await gives("2b", quote(shown))).toEqual({
    ...{ list: NAME, item: "2b", how: "written", kind: "quote" },
  });
  expect(now("2b")).toMatchObject({ state: "answered", where: "Results", quote: shown });
  expect(answers()).toContain(shown);
  // The first answer makes every item another, and the next is given all the same.
  expect(await gives("2a", quote("We counted people who do not exist."))).toMatchObject({
    how: "written",
  });
  expect(now("2a")).toMatchObject({ where: "Abstract" });
});

test("the title of the paper, which is in no file of its text, can be given", async () => {
  const before = answers();
  expect(await gives("1", quote("An invented paper"))).toMatchObject({ how: "not" });
  expect(lists.state.last).toMatchObject({ said: expect.stringContaining("4 words or more") });
  expect(answers()).toBe(before);
  writeFileSync(
    PAPER,
    readFileSync(PAPER, "utf8").replace("An invented paper", "A paper about invented people"),
  );
  expect(await gives("1", quote("A paper about invented people"))).toMatchObject({
    how: "written",
  });
  expect(now("1")).toMatchObject({ state: "answered", where: "Title" });
});

test("why an item does not apply is written, and a reason that is none is not", async () => {
  const before = answers();
  expect(await gives("3", { kind: "reason", reason: "n/a" })).toMatchObject({ how: "not" });
  expect(answers()).toBe(before);
  const reason = "-5 °C was the only harm, and nobody took part: 誰も参加していない";
  expect(await gives("3", { kind: "reason", reason })).toMatchObject({ how: "written" });
  expect(now("3")).toMatchObject({ state: "excluded", not_applicable: reason });
  expect(standingOf(lists.state)).toEqual({ kind: "done" });
});

test("an answer is taken back", async () => {
  expect(await gives("3", { kind: "back" })).toMatchObject({ how: "written", kind: "back" });
  expect(now("3")).toMatchObject({ state: "unanswered", not_applicable: null });
});

test("nothing is written over an answer that somebody else gave meanwhile", async () => {
  lists.ask({ list: NAME, item: "3" }, { kind: "reason", reason: "nobody took part in it" });
  const theirs = answers().replace(
    /(id: ['"]?3['"]?\n)/,
    "$1  not_applicable: they said so themselves\n",
  );
  expect(theirs).not.toBe(answers());
  writeFileSync(join(root, GUIDED.ANSWERS), theirs);
  await lists.give();
  expect(lists.state.last).toMatchObject({ how: "changed", of: "item" });
  expect(answers()).toBe(theirs);
  expect(now("3")).toMatchObject({ not_applicable: "they said so themselves" });
});

test("nothing is written once the paper is another", async () => {
  lists.ask({ list: NAME, item: "1" }, quote(SENTENCE));
  const before = answers();
  writeFileSync(MAIN, readFileSync(MAIN, "utf8").replace(SENTENCE, "They are not old at all."));
  await lists.give();
  expect(lists.state.last).toMatchObject({ how: "changed", of: "paper" });
  expect(answers()).toBe(before);
});

test("words in two places are not written until their heading is said", async () => {
  const twice = "Nobody knows how old they are.";
  writeFileSync(
    MAIN,
    readFileSync(MAIN, "utf8")
      .replace("# Methods\n", `# Methods\n\n${twice}\n`)
      .replace("# Discussion\n", `# Discussion\n\n${twice}\n`),
  );
  lists.showPaper();
  await shownAgain(twice);
  const which = { list: NAME, item: "2a" };
  expect(await gives("2a", quote(twice))).toMatchObject({
    ...{ how: "not", said: expect.stringContaining("Discussion") },
  });
  expect(lists.typedFor(which).isPlaced).toBe(true);
  expect(await gives("2a", quote(twice, "Discussion"))).toMatchObject({ how: "written" });
  expect(now("2a")).toMatchObject({ where: "Discussion", quote: twice });
});
