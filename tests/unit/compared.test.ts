import { expect, test } from "vitest";
import type { Outcome } from "../../src/engine/client.ts";
import { asksOf, comparedOf, type Report, readCompared } from "../../src/send/compared.ts";
import {
  ADDED,
  DASH,
  DIGIT,
  exitOf,
  FILE,
  MOVED,
  NAME,
  NEVER,
  PROVENANCE,
  refused,
  report,
  WORDS,
} from "../support/proof.ts";

const ends = (json: unknown, exit: number): Outcome =>
  ({ kind: "done", exit, line: ["proof"], json }) as unknown as Outcome;
const ALL = report(DIGIT, WORDS, NAME, DASH, MOVED, ADDED);

test("all that the engine says of a proof is read, in its order", () => {
  const told = comparedOf(ends(ALL, 1)) as Report;
  expect(told).toMatchObject({
    ...{ kind: "report", proof: FILE, reader: "pdftotext", pages: 9, found: 4812, total: 4900 },
    ...{ provenance: [PROVENANCE], takenOut: ["A Journal of Inventions"] },
    ...{ notCompared: ["Figure 1: a picture"], neverCompared: [NEVER] },
  });
  expect(told.changes).toEqual([DIGIT, WORDS, NAME, DASH, MOVED, ADDED]);
  expect(asksOf(told)).toEqual([DIGIT, NAME]);
});

test("why there is no report is read, with its code", () => {
  const json = refused("not-sent", "no paper in the pack");
  expect(comparedOf(ends(json, exitOf(json)))).toEqual({
    ...{ kind: "refused", code: "not-sent", error: "no paper in the pack" },
  });
});

test.each([
  ["corrections, and an end that says there is none", ALL, 0],
  ["no correction, and an end that says there is one", report(WORDS), 1],
  ["a report, and an end that says there is none", ALL, 2],
  ["no report, and an end that says there is one", refused("unreadable", "no text"), 1],
])("%s, is not read", (_, json, exit) => {
  expect(readCompared(json)).not.toBeNull();
  expect(comparedOf(ends(json, exit))).toBeNull();
});

test("a run with no end of its own says nothing of the proof", () => {
  expect(comparedOf({ kind: "stopped" } as Outcome)).toBeNull();
});

const without = (field: string) =>
  Object.fromEntries(Object.entries(ALL).filter(([name]) => name !== field));
test.each(Object.keys(ALL).filter((one) => !["written", "numbered"].includes(one)))(
  "a report with no %s is not read in part",
  (field) => {
    expect(readCompared(without(field))).toBeNull();
  },
);

test.each([
  ["a kind that the app does not know", { kind: "layout" }],
  ["a correction with nothing to ask", { ask: null }],
  ["a correction with an empty line to ask", { ask: "" }],
  ["a page that is no number", { page: "3" }],
  ["a line that is no number", { line: undefined }],
  ["no words of the proof", { printed: undefined }],
  ["no words of the document", { sent: null }],
  ["no note", { note: 1 }],
  ["no source", { source: null }],
  ["no part", { part: null }],
  ["nothing of what changed", { what: null }],
])("a report that has a change with %s is not read without it", (_, otherwise) => {
  expect(readCompared(report({ ...DIGIT, ...otherwise }))).toBeNull();
});

test("a change of a kind that the app does not know is not left out, though there is nothing to ask", () => {
  expect(readCompared(report({ ...WORDS, kind: "layout" }))).toBeNull();
});

test("something to ask for that is no correction is not taken for one, or left out", () => {
  expect(readCompared(report({ ...WORDS, ask: "P. 2: put it back." }))).toBeNull();
});

test.each([
  ["another count of corrections", { ...ALL, corrections: 3 }],
  ["a count that is less than nothing", { ...ALL, found: -1 }],
  ["a list with a number in it", { ...ALL, never_compared: [4] }],
  ["a change that is none", { ...ALL, changes: [...ALL.changes, null] }],
  ["a refusal that does not say why", refused("unreadable", "")],
  ["a refusal with no code", { ok: false, error: "no" }],
  ["a text", "none"],
  ["nothing", null],
])("%s is not read", (_, json) => {
  expect(readCompared(json)).toBeNull();
});
