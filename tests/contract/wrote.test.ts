// What the app takes for granted of what a panel's readers wrote: that the engine says it as told.ts has
// it, and looks for the words of each point in the paper as it is now.

import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "vitest";
import { type PinnedEngine, startPinnedEngine } from "../../scripts/pinned-engine.ts";
import { Panel } from "../../src/panel/panel.ts";
import { awaited, lacksOf, pointsOf, standingOf, type Told } from "../../src/panel/told.ts";
import { Turns } from "../../src/project/turns.ts";
import { Providers } from "../../src/settings/providers.ts";
import { StandInKeys } from "../support/keys.ts";
import { Lab, VARIABLE } from "../support/lab.ts";
import { StandInStore } from "../support/letters.ts";
import { TOLD } from "../support/panel-rounds.ts";

const KEY = "invented-key-of-nobody";
const WORDS = "We counted the reports of two years.";
let engine: PinnedEngine;
let lab: Lab;

beforeAll(() => {
  engine = startPinnedEngine();
});
afterAll(() => engine.stop());
beforeEach(async () => {
  lab = await Lab.open();
});
afterEach(() => lab.close());

/** The panel as the page has it, with the key that the shell adds. */
async function panel(): Promise<Panel> {
  const keys = new StandInKeys();
  await keys.keep({ variable: VARIABLE, address: lab.address }, KEY);
  const run: PinnedEngine["client"]["run"] = (job, on) => {
    const given = job.keys?.map((one) => ({ ...one, key: KEY }));
    return engine.client.run({ ...job, ...(given && { keys: given }) }, on);
  };
  return new Panel(new Turns({ run }), new Providers({ run }, keys), new StandInStore());
}

const toldBy = ({ wrote: { state } }: Panel): Told => {
  if (!state.told || state.failed) throw new Error(JSON.stringify(state));
  return state.told;
};
const standings = (told: Told) =>
  told.rounds.map((round) =>
    pointsOf(round).map(({ raised }) => standingOf(raised, told.not_printed === null)),
  );

/** Whether `given` has every part that `shown` has, whatever each of them says. */
function hasAll(given: unknown, shown: unknown, at: string): void {
  if (Array.isArray(shown)) {
    expect(Array.isArray(given), at).toBe(true);
    const [first] = given as unknown[];
    if (first !== undefined && shown[0] !== undefined) hasAll(first, shown[0], `${at}[]`);
  } else if (typeof shown === "object" && shown !== null && given !== null) {
    for (const [part, value] of Object.entries(shown)) {
      expect(given, at).toHaveProperty(part);
      hasAll((given as Record<string, unknown>)[part], value, `${at}.${part}`);
    }
  }
}

test("once a panel has read, the app has what it wrote, as the engine says it", async () => {
  lab.write(WORDS);
  lab.finds(
    { severity: "minor", where: "Methods", finding: "Say who counted.", quote: WORDS },
    { severity: "major", finding: "Why two?", quote: "The years were chosen by chance alone." },
    { severity: "comment", finding: "A fine start." },
  );
  const one = await panel();
  await one.look(lab.folder);
  await one.send();
  const told = toldBy(one);
  hasAll(told, { ...TOLD, findings: [] }, "told");
  const [round] = told.rounds;
  expect(told.rounds).toHaveLength(1);
  expect(round).toMatchObject({ round: 1, readable: true, complete: true, outdated: false });
  expect(told.rounds_complete).toBe(1);
  const points = round ? pointsOf(round) : [];
  // One reviewer or more: the engine's own panel has several.
  const found = points.filter(({ role }) => role === points[0]?.role);
  expect(found.map(({ raised, who }) => [who, raised.severity, raised.finding])).toEqual([
    ["lab/a-model", "major", "Why two?"],
    ["lab/a-model", "minor", "Say who counted."],
    ["lab/a-model", "comment", "A fine start."],
  ]);
  expect(found.map(({ raised }) => standingOf(raised, true))).toEqual(["never", "stands", null]);
  expect(found[1]?.raised.today.places).toEqual([
    expect.objectContaining({ file: "main.md", sentence: WORDS }),
  ]);
  // The page says this one itself, by the engine's name for it.
  expect(found[0]?.raised.findings.map(({ code }) => code)).toEqual(["open-major-finding"]);
  expect(round?.findings.map(({ code }) => code)).toContain("round-one-provider");
});

test("words that a change took out of the paper are gone, and the round is of an earlier text", async () => {
  lab.panel("lab/a-model");
  lab.write(WORDS);
  lab.finds({ severity: "minor", finding: "Say who counted.", quote: WORDS });
  const one = await panel();
  await one.look(lab.folder);
  await one.send();
  expect(standings(toldBy(one))).toEqual([["stands"]]);
  lab.write("Two of us read every report of the event.");
  await one.wrote.look(lab.folder);
  const told = toldBy(one);
  expect(standings(told)).toEqual([["gone"]]);
  const [round] = told.rounds;
  if (!round) throw new Error("no round");
  // Everybody asked has read, and it does not count.
  expect(round).toMatchObject({ complete: true, outdated: true, superseded_by: null });
  expect(told.rounds_complete).toBe(0);
  expect(lacksOf(round)).toEqual({ isChanged: true, isUncovered: false });
  expect(told.rounds[0]?.reviewers[0]?.readings[0]?.raised[0]?.filed.places).toHaveLength(1);
});

test("a file that came since is on nobody's list, until a later round reads it all", async () => {
  lab.panel("lab/a-model");
  lab.write(WORDS);
  const one = await panel();
  await one.look(lab.folder);
  await one.send();
  lab.write("Nobody has read this.", "other.md");
  await one.wrote.look(lab.folder);
  const uncovered = toldBy(one);
  const [first] = uncovered.rounds;
  if (!first) throw new Error("no round");
  expect(first).toMatchObject({ complete: true, outdated: true, superseded_by: null });
  expect(lacksOf(first)).toEqual({ isChanged: false, isUncovered: true });
  // The page says that the checks name the file.
  const says = first.findings.find(({ code }) => code === "review-uncovered")?.message;
  expect(says).toContain("other.md");
  expect(uncovered.rounds_complete).toBe(0);
  await one.look(lab.folder);
  await one.send();
  const told = toldBy(one);
  const [was, later] = told.rounds;
  if (!was || !later) throw new Error("no second round");
  expect(was).toMatchObject({ complete: true, outdated: true, superseded_by: later.round });
  expect(lacksOf(was)).toEqual({ isChanged: false, isUncovered: false });
  // The earlier one counts again.
  expect(told.rounds_complete).toBe(2);
});

test("two readers of one sentence are found there, and one who has not read is awaited", async () => {
  lab.reads("lab/a-model", "lab/b-model");
  lab.panel("lab/a-model", "lab/b-model", "A colleague");
  lab.write(WORDS);
  lab.finds({ severity: "minor", finding: "Say who counted.", quote: WORDS });
  const one = await panel();
  await one.look(lab.folder);
  await one.send();
  const [round] = toldBy(one).rounds;
  if (!round) throw new Error("no round");
  expect(new Map(pointsOf(round).map(({ who, others }) => [who, others]))).toEqual(
    new Map([
      ["lab/a-model", ["lab/b-model"]],
      ["lab/b-model", ["lab/a-model"]],
    ]),
  );
  expect(awaited(round)).toEqual([{ reader: "A colleague", role: "Statistician" }]);
  expect(round.complete).toBe(false);
  // It is that round that is asked for again.
  await one.look(lab.folder, round.round);
  expect(one.state.phase).toMatchObject({ kind: "shown", asked: 1, sending: { round: 1 } });
});

test("a paper that nobody has read has no round, and a folder with no paper says why", async () => {
  const one = await panel();
  await one.wrote.look(lab.folder);
  expect(toldBy(one).rounds).toEqual([]);
  await one.wrote.look(import.meta.dirname);
  expect(one.wrote.state).toMatchObject({ told: null, failed: { outcome: { exit: 2 } } });
  expect(one.wrote.state.failed?.said).not.toBe("");
});
