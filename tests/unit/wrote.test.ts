import { expect, test } from "vitest";
import type { Outcome } from "../../src/engine/client.ts";
import {
  awaited,
  type Looked,
  pointsOf,
  type Raised,
  type Round,
  standingOf,
  toldOf,
} from "../../src/panel/told.ts";
import { FIRST, looked, raised, reading, SECOND, TOLD } from "../support/panel-rounds.ts";

const said = (json: unknown, exit = 0): Outcome => ({ kind: "done", exit, line: [], json });
const keysOf = (round: Round) => pointsOf(round).map(({ who, raised: { id } }) => `${who} ${id}`);

test("what the engine said is read, with what its checks found at each level", () => {
  const told = toldOf(said(TOLD));
  expect(told?.rounds.map((one) => one.round)).toEqual([1, 2]);
  expect(told?.findings.map((one) => one.code)).toEqual(["rounds-outstanding"]);
  const [, second] = told?.rounds ?? [];
  expect(second?.findings.map((one) => one.code)).toEqual([
    "reading-missing",
    "round-one-provider",
  ]);
  const readings = second?.reviewers.flatMap((one) => one.readings) ?? [];
  expect(readings.flatMap((one) => one.findings.map(({ code }) => code))).toEqual([
    "finding-unanchored",
  ]);
  const points = readings.flatMap((one) => one.raised);
  expect(points.flatMap((one) => one.findings.map(({ code }) => code))).toEqual([
    "open-major-finding",
  ]);
  // Read, and not as the engine wrote it.
  expect(told?.findings[0]).toHaveProperty("parts");
});

test("something found that would stop a submission is no failure to say it", () => {
  expect(toldOf(said(TOLD, 1))).not.toBeNull();
  expect(toldOf(said(TOLD, 2))).toBeNull();
});

test.each<[string, Outcome]>([
  ["another document", said({ ...TOLD, schema: "manuscript-guard/review-rounds/2" })],
  ["no document", said(null)],
  ["an end with none", { kind: "lost" }],
])("%s is not read as one", (_, outcome) => {
  expect(toldOf(outcome)).toBeNull();
});

const broken = [{ code: "of-a-later-engine" }] as never;
const withPoint = (change: Partial<Raised>): Round => ({
  ...FIRST,
  reviewers: [
    { id: "a", role: null, asked: [], readings: [reading("One", [raised("1", change)])] },
  ],
});
test.each<[string, object]>([
  ["the review", { findings: broken }],
  ["a round", { rounds: [{ ...FIRST, findings: broken }] }],
  [
    "a reading",
    {
      rounds: [
        {
          ...FIRST,
          reviewers: [
            {
              id: "a",
              role: null,
              asked: [],
              readings: [reading("One", [], { findings: broken })],
            },
          ],
        },
      ],
    },
  ],
  ["a point", { rounds: [withPoint({ findings: broken })] }],
])("nothing is shown where what was found of %s cannot be read", (_, change) => {
  expect(toldOf(said({ ...TOLD, ...change }))).toBeNull();
});

test("the major points come first, and those of one severity stay in the engine's order", () => {
  expect(keysOf(SECOND)).toEqual([
    "mistral/large s2",
    "A colleague a1",
    "mistral/large s1",
    "A colleague a2",
    "mistral/large s3",
  ]);
});

test("a point is that of its reader and reviewer, who goes by a role where one is given", () => {
  const [point] = pointsOf(SECOND);
  expect(point).toMatchObject({ who: "mistral/large", role: "Statistician" });
  expect(pointsOf(FIRST)[0]?.role).toBe("statistics");
  const keys = pointsOf(SECOND).map((one) => one.key);
  expect(new Set(keys).size).toBe(keys.length);
});

test("others about the same sentence are said of the points that are, and of no other", () => {
  const others = pointsOf(SECOND).map(({ raised: { id }, others: who }) => [id, who]);
  expect(others).toEqual([
    ["s2", []],
    ["a1", []],
    ["s1", ["A colleague"]],
    ["a2", ["mistral/large"]],
    ["s3", []],
  ]);
});

test("one reader is said once of a point about two sentences, and never of itself", () => {
  const about = (...readers: [string, string, string][]) => ({
    readers: readers.map(([who, reviewer, id]) => ({ who, findings: [{ reviewer, id }] })),
  });
  const s1: [string, string, string] = ["mistral/large", "statistics", "s1"];
  const a2: [string, string, string] = ["A colleague", "adversarial", "a2"];
  const places = [about(s1, a2), about(a2, s1)];
  const twice = pointsOf({ ...SECOND, shared: { places } });
  expect(twice.find(({ raised: { id } }) => id === "s1")?.others).toEqual(["A colleague"]);
  // Another reviewer can have a point of the same name.
  const other = about(["mistral/large", "adversarial", "s1"], a2);
  const none = pointsOf({ ...SECOND, shared: { places: [other] } });
  expect(none.find(({ raised: { id } }) => id === "s1")?.others).toEqual([]);
});

test("those asked of whom no reading counts are named, with the reviewer they were to be", () => {
  expect(awaited(SECOND)).toEqual([{ reader: "lab/a-model", role: "Statistician" }]);
  expect(awaited(FIRST)).toEqual([]);
});

type Quote = Looked["quote"];
test.each<[Quote, Quote, boolean, ReturnType<typeof standingOf>]>([
  ["none", "none", true, null],
  ["not-found", "not-found", true, "never"],
  ["too-short", "too-short", true, "short"],
  ["found", "found", true, "stands"],
  ["found", "not-found", true, "gone"],
  // Where the paper could not be printed, words can be there and not be found.
  ["found", "not-found", false, "not-known"],
  ["not-found", "not-found", false, "never"],
  ["found", "found", false, "stands"],
  ["found", "not-checked", true, "not-known"],
  // An engine from before the check was made did not look when it was filed.
  ["not-checked", "found", true, "stands"],
  ["not-checked", "not-found", true, "not-there"],
  ["not-checked", "not-checked", true, "not-known"],
])("words %s when filed and %s today, printed %s: %s", (filed, today, isPrinted, standing) => {
  const point = raised("1", { filed: looked(filed), today: looked(today) });
  expect(standingOf(point, isPrinted)).toBe(standing);
});
