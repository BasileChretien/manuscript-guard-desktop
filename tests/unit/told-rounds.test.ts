import { expect, test } from "vitest";
import { firstOpen, listed, readRounds } from "../../src/respond/told.ts";
import {
  against,
  claim,
  NOT_DONE,
  point,
  round,
  said,
  unreadable,
  unsure,
} from "../support/respond.ts";

test("the rounds are read as the engine gives them", () => {
  const told = readRounds(said([round(), unreadable(2)]));
  expect(told?.isComplete).toBe(false);
  expect(told?.rounds).toMatchObject([
    {
      ...{ round: 1, file: "revision/round-1.yaml", readable: true, received: "2026-12-29" },
      sent: { folder: "revision/round-1/submitted", isKept: true, document: null, files: [] },
      reviewers: [
        {
          id: "reviewer-1",
          points: [
            { id: "1.1", state: "answered", claims: [{ kind: "text", findings: [] }] },
            {
              ...{ id: "1.2", state: "refused", answer: "We have defined it.", why: "" },
              claims: [
                { quote: "A case was any adult.", findings: [{ code: "quoted-text-absent" }] },
                { kind: "results", name: "n_cases", findings: [] },
              ],
              findings: [],
            },
            { id: "1.3", state: "unanswered", answer: "", findings: [{ gate: "G13" }] },
          ],
        },
        { id: "reviewer-2", points: [{ why: "We have no data from another country." }] },
      ],
    },
    { round: 2, readable: false, reviewers: [], findings: [{ severity: "fail" }] },
  ]);
  expect(readRounds(said([]))).toEqual({ isComplete: false, rounds: [] });
  expect(readRounds(said([round()], { complete: true }))?.isComplete).toBe(true);
});

test.each<[string, unknown]>([
  ["nothing", null],
  ["another schema", said([], { schema: "manuscript-guard/respond/2" })],
  ["no word on whether all is done", said([], { complete: null })],
  ["no list", said([], { rounds: null })],
  ["a round that is none", said(["round" as never])],
  ["a round with no number", said([round(1, { round: "1" })])],
  ["a round with no file", said([round(1, { file: null })])],
  ["a round that may be readable or not", said([round(1, { readable: undefined })])],
  ["a round with no word on its journal", said([round(1, { journal: undefined })])],
  ["a round with no word on its editor", said([round(1, { editor: 1 })])],
  ["a round with no word on what was decided", said([round(1, { decision: [] })])],
  ["a round with no word on its day", said([round(1, { received_on: 20261229 })])],
  ["a round with no word on what was sent", said([round(1, { sent: null })])],
  [
    "a copy that may be kept or not",
    said([round(1, { sent: { folder: "a", document: null, files: [] } })]),
  ],
  ["a copy with no folder", said([round(1, { sent: { kept: true, document: null, files: [] } })])],
  [
    "a copy with no word on its document",
    said([round(1, { sent: { folder: "a", kept: true, files: [] } })]),
  ],
  [
    "a copy with no word on its files",
    said([round(1, { sent: { folder: "a", kept: true, document: null } })]),
  ],
  ["a finding of a round that is none", said([round(1, { findings: [{}] })])],
  ["a reviewer with no name", said([round(1, { reviewers: [{ id: "", points: [] }] })])],
  ["a reviewer with no points", said([round(1, { reviewers: [{ id: "a" }] })])],
  ...[
    { id: 1 },
    { state: "half" },
    { comment: null },
    { where: undefined },
    { response: null },
    { rebutted: null },
    { claims: null },
    { findings: [{ message: "a" }] },
    { claims: [claim({ kind: "table" })] },
    { claims: [claim({ name: 1 })] },
    { claims: [claim({ quote: undefined })] },
    { claims: [claim({ section: undefined })] },
    { claims: [claim({ note: undefined })] },
    { claims: [claim({ findings: undefined })] },
    { claims: [claim({ unsure: undefined })] },
    { claims: [claim({ unsure: unsure({ finding: undefined }) })] },
    { claims: [claim({ unsure: unsure({ signed: undefined }) })] },
    { claims: [claim({ unsure: unsure({ nearest: 1 }) })] },
    { claims: [claim({ unsure: unsure({ filled: undefined }) })] },
    { claims: [claim({ unsure: unsure({ filled: null }) })] },
    { claims: [claim({ unsure: unsure({ signed: { by: "Ada" } }) })] },
  ].map((wrong): [string, unknown] => [
    `a point with ${JSON.stringify(wrong)}`,
    said([round(1, { reviewers: [{ id: "a", points: [point("1"), point("2", wrong)] }] })]),
  ]),
])("%s cannot be read, and then no part of it is shown", (_, json) => {
  expect(readRounds(json)).toBeNull();
});

const listOf = (...points: object[]) => {
  const [one] = readRounds(said([round(1, { reviewers: [{ id: "a", points }] })]))?.rounds ?? [];
  return one ? listed(one) : [];
};

test("each point has a name of its own that holds from one reading to the next", () => {
  const was = listOf(point("1"), point("1", { comment: "Another." }), point("2"));
  expect(new Set(was.map(({ key }) => key)).size).toBe(3);
  const now = listOf(point("0"), point("1"), point("1"), point("2"));
  expect(now.slice(1).map(({ key }) => key)).toEqual(was.map(({ key }) => key));
  // Two reviewers number their points alike, and what becomes of one is nothing to the other.
  const keysOf = (...names: string[]) => {
    const reviewers = names.map((id) => ({ id, points: [point("1")] }));
    const told = readRounds(said([round(1, { reviewers })]));
    return told?.rounds.flatMap(listed).map(({ key }) => key) ?? [];
  };
  expect(new Set(keysOf("a", "b")).size).toBe(2);
  expect(keysOf("b")).toEqual(keysOf("a", "b").slice(1));
});

test("the point to begin with is the first that is left to do", () => {
  const begin = (...points: object[]) => firstOpen(listOf(...points))?.point.id;
  const refused = point("2", { state: "refused", findings: [against("a", "b")] });
  expect(begin(point("1"), refused, point("3", { state: "unanswered" }))).toBe("2");
  expect(begin(point("1"), point("3", { state: "unanswered" }), refused)).toBe("3");
  expect(begin(NOT_DONE, point("3"))).toBe("2.1");
  expect(begin()).toBeUndefined();
});
