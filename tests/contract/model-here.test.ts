// A model on this computer that reads somebody else's paper, against the pinned engine, which is led to
// an Ollama of the test's own. What the page asks and shows is what the engine says and does, and the
// paper is given to that Ollama alone, only after the person's yes.

import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "vitest";
import { type PinnedEngine, startPinnedEngine } from "../../scripts/pinned-engine.ts";
import { ModelHere } from "../../src/audit/model-here.ts";
import { placesOf } from "../../src/audit/model-said.ts";
import { TheirFolder } from "../../src/audit/their-folder.ts";
import { Recent } from "../../src/project/recent.ts";
import { Turns } from "../../src/project/turns.ts";
import { reading as invented, told as inventedTold } from "../support/model-here.ts";
import { row, StandInOllama } from "../support/ollama.ts";

const PAPER = `# Abstract

Of 120 participants, 45 fell, and zibeline was measured.

# Results

Falls were counted at each visit by one nurse.

# Discussion

The treatment prevents falls in everyone.
`;
const home = mkdtempSync(join(tmpdir(), "manuscript-guard-test-論文-"));
const sent = join(home, "論文.md");
const beside = join(home, "supplement.md");
let engine: PinnedEngine;
let ollama: StandInOllama;
let count = 0;

beforeAll(async () => {
  writeFileSync(sent, PAPER);
  writeFileSync(beside, "# Supplement\n\nThe nurse had been trained for two days.\n");
  ollama = await StandInOllama.open();
  engine = startPinnedEngine(ollama.environment);
  await engine.client.capabilities();
});
afterAll(async () => {
  await engine.stop();
  await ollama.close();
  rmSync(home, { recursive: true, force: true });
});
let turns: Turns;
let theirs: TheirFolder;
/** Where the person has the start of their report written, and what was opened. */
let chosen: string | null;
const opened: string[] = [];
let here: ModelHere;
beforeEach(() => {
  const shell = { marked: async () => null, copied: async () => false, ours: async () => [] };
  const list = { read: async () => [], write: async () => {} };
  turns = new Turns(engine.client);
  theirs = new TheirFolder(turns, shell, new Recent(list));
  const files = {
    place: async () => chosen,
    open: async (path: string) => void opened.push(path),
  };
  here = new ModelHere(theirs, files, () => false);
});
afterEach(() => {
  ollama.given.length = 0;
  opened.length = 0;
  ollama.models = [row("reads-here:latest")];
  ollama.version = "0.40.0";
  ollama.says = { summary: "The treatment prevents falls.", points: [] };
});

/** An invented paper, kept in a folder of its own, which each test has for itself. */
async function keeping(...papers: string[]): Promise<string> {
  count += 1;
  const place = join(home, `place-${count}`);
  mkdirSync(place);
  expect(await theirs.keep(papers.length > 0 ? papers : [sent], join(place, "review"))).toBe(true);
  return theirs.state.held?.folder ?? "";
}
/** The question about the first model there is. */
async function asked() {
  await here.look();
  here.choose({ model: here.state.models?.models[0]?.name ?? null });
  await here.ask();
  const { asks, failed } = here.state;
  if (!asks) throw new Error(`nothing is asked: ${JSON.stringify(failed)}`);
  return asks;
}

test("the models are those of this computer, with why each other cannot be used", async () => {
  ollama.models = [
    row("reads-here:latest"),
    row("mine", { remote_host: "https://ollama.com:443", remote_model: "gpt-oss:120b" }),
    row("vectors:1b", { capabilities: ["embedding"] }),
  ];
  await keeping();
  await here.look();
  const { models } = here.state;
  for (const part of Object.keys(inventedTold())) expect(models).toHaveProperty(part);
  expect(models?.silent).toBeNull();
  const [usable, ...others] = models?.models ?? [];
  expect(usable).toEqual({ name: "reads-here:latest", why: null, said: null });
  expect(others.map(({ why }) => why).sort()).toEqual(["no-text", "passed-on"]);
  for (const { said } of others) expect(said).not.toBe("");
  // The app chose none, and Ollama was told nothing of the paper.
  expect(here.state.model).toBeNull();
  expect(ollama.given).toEqual([]);
});

test("an Ollama that is too old is said in the engine's words", async () => {
  ollama.version = "0.1.0";
  await keeping();
  await here.look();
  expect(here.state.models?.silent).toMatch(/0\.1\.0/);
});

test("what would be read is shown first, and nothing is given to a model before the yes", async () => {
  await keeping(sent, beside);
  const { told } = await asked();
  expect(told.files.map(({ path }) => path)).toEqual([
    "version-1/論文.md",
    "version-1/supplement.md",
  ]);
  expect(told.words).toBeGreaterThan(20);
  expect(told.model).toMatchObject({ name: "reads-here:latest", holds: 65_536 });
  expect(ollama.given).toEqual([]);
  await here.answer(false);
  expect(ollama.given).toEqual([]);
  expect(theirs.state.held?.readings).toEqual([]);
});

test("the paper's own file is read alone where the person says so", async () => {
  await keeping(sent, beside);
  here.choose({ alone: true });
  const { told } = await asked();
  expect(told.files.map(({ path }) => path)).toEqual(["version-1/論文.md"]);
  expect(told.not_read).toEqual(["version-1/supplement.md"]);
  await here.answer(true);
  expect(here.state.read?.reading.files.map(({ path }) => path)).toEqual(["version-1/論文.md"]);
  expect(ollama.given.join("")).not.toContain("trained for two days");
});

test("on the yes it is read whole, and what the model said is kept with the paper", async () => {
  const folder = await keeping();
  ollama.says = {
    summary: "The treatment prevents falls.",
    points: [
      {
        ...{ severity: "major", point: "No trial shows this." },
        quote: "The treatment prevents falls in everyone",
      },
      {
        ...{ severity: "minor", point: "How was the nurse trained?" },
        quote: "counted at each visit by one nurse",
      },
      { severity: "major", point: "It is of mice.", quote: "forty mice were bought for it" },
    ],
  };
  await asked();
  await here.answer(true);
  const { read, failed, model, asks } = here.state;
  expect(failed).toBeNull();
  expect(ollama.given).toHaveLength(1);
  expect(ollama.given[0]).toContain("zibeline");
  if (!read) throw new Error("there is no reading");
  expect(Object.keys(read.reading).sort()).toEqual(Object.keys(invented()).sort());
  // By the paper's own order, and not by the model's.
  expect(placesOf(read.reading.points).map(({ section }) => section)).toEqual([
    "Results",
    "Discussion",
  ]);
  expect(Object.keys(read.reading.points[0] ?? {}).sort()).toEqual(
    Object.keys(invented().points[0] ?? {}).sort(),
  );
  expect(read.reading.apart).toEqual([expect.objectContaining({ why: "not-in-paper" })]);
  expect(read.notKept).toBeNull();
  expect(theirs.state.held?.readings).toEqual(["readings/1.json"]);
  expect(readdirSync(join(folder, "readings"))).toEqual(["1.json"]);
  // Neither the model nor the yes is there for another reading.
  expect({ model, asks }).toEqual({ model: null, asks: null });
});

test("what changed since the question is not read on that yes", async () => {
  const folder = await keeping();
  await asked();
  writeFileSync(join(folder, "version-1", "論文.md"), `${PAPER}\nA sentence more.\n`);
  await here.answer(true);
  expect(ollama.given).toEqual([]);
  expect(here.state.read).toBeNull();
  expect(here.state.failed).toMatchObject({ what: "reading", outcome: { kind: "done", exit: 2 } });
  expect(here.state.failed?.said).toMatch(/not what was shown/);
});

test("a model that is stopped leaves nothing, and the folder is free again", async () => {
  await keeping();
  await asked();
  ollama.says = null;
  const given = ollama.asked();
  const ends = here.answer(true);
  await given;
  // What the app does by itself in a paper of the person's own goes on beside it.
  const own = { command: "check", values: { json: true }, folder: home };
  const { ended } = turns.own(
    own,
    () => {},
    () => {},
  );
  expect(await ended).toMatchObject({ kind: "done" });
  // Nothing else is done with this paper meanwhile, and another one is not opened.
  expect(await theirs.open(join(home, "another"))).toBe(false);
  expect(theirs.state.putOff).toEqual([join(home, "another")]);
  theirs.leave();
  expect(theirs.state.held).not.toBeNull();
  here.stop();
  await ends;
  expect(here.state.failed).toMatchObject({ outcome: { kind: "stopped" }, isKept: false });
  expect(theirs.state).toMatchObject({ doing: null, held: { readings: [] } });
});

test("one that is stopped is not said to be kept for the sake of one before it", async () => {
  await keeping();
  await asked();
  await here.answer(true);
  expect(theirs.state.held?.readings).toEqual(["readings/1.json"]);
  await asked();
  ollama.says = null;
  const given = ollama.asked();
  const ends = here.answer(true);
  await given;
  here.stop();
  await ends;
  expect(here.state.failed).toMatchObject({ outcome: { kind: "stopped" }, isKept: false });
  expect(theirs.state.held?.readings).toEqual(["readings/1.json"]);
});

test("a model that gives nothing of use is said in the engine's words", async () => {
  await keeping();
  await asked();
  ollama.says = { nonsense: true } as never;
  await here.answer(true);
  expect(here.state.failed).toMatchObject({ outcome: { kind: "done", exit: 1 }, isKept: false });
  expect(here.state.failed?.said).toMatch(/cannot be used/);
});

test("the start of a report is made of what it said, and no model is asked for it", async () => {
  const folder = await keeping();
  ollama.says = {
    summary: "The treatment prevents falls.",
    points: [
      {
        ...{ severity: "major", point: "No trial shows this." },
        quote: "The treatment prevents falls in everyone",
      },
    ],
  };
  await asked();
  await here.answer(true);
  expect(here.canDraft).toBe(true);
  // The folder is opened again, as on another day: the page has nothing of what was said.
  theirs.leave();
  await theirs.open(folder);
  expect(here.state.read).toBeNull();
  expect(here.canDraft).toBe(true);
  ollama.given.length = 0;
  chosen = join(folder, "my report.docx");
  await here.draftReport("論文");
  expect(here.state).toMatchObject({ failed: null, draft: { path: chosen, notOpened: null } });
  expect(opened).toEqual([chosen]);
  expect(readFileSync(chosen).subarray(0, 2).toString()).toBe("PK");
  expect(ollama.given).toEqual([]);
  expect(here.state.read?.reading.points.map(({ point }) => point)).toEqual([
    "No trial shows this.",
  ]);
  // It is in the folder, and goes with it.
  expect(theirs.state.held?.other).toEqual(["my report.docx"]);

  // A second one is not written over what the person may have changed.
  const first = readFileSync(chosen);
  await here.draftReport("論文");
  expect(here.state.failed).toMatchObject({ what: "drafting" });
  expect(here.state.failed?.said).toMatch(/there already/);
  expect(here.state.draft).toBeNull();
  expect(readFileSync(chosen)).toEqual(first);
  expect(opened).toHaveLength(1);
});

test("what a model said is named and goes as the paper is deleted", async () => {
  const folder = await keeping();
  await asked();
  await here.answer(true);
  await theirs.askToDelete();
  expect(theirs.state.asks?.files.map(({ path }) => path)).toContain("readings/1.json");
  await theirs.answer(true);
  expect(theirs.state).toMatchObject({ held: null, went: { deleted: true } });
  expect(here.state).toMatchObject({ read: null, models: null, model: null });
  expect(readdirSync(join(folder, ".."))).toEqual([]);
});
