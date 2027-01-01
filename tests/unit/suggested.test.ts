import { expect, test } from "vitest";
import type { Talked } from "../../src/engine/client.ts";
import { readProposal } from "../../src/engine/proposed.ts";
import { offered } from "../../src/engine/suggested.ts";
import { ASKED, CHANGE, given, noPlace, not, offering, RECORD } from "../support/wordings.ts";
import { MAIN } from "../support/writing.ts";

const asked = async (answer: Talked) => {
  const requests: unknown[] = [];
  const talk = async (request: string, params: object) => {
    requests.push([request, params]);
    return answer;
  };
  return { got: await offered({ talk }, "C:/papers/論文", 2), requests };
};

test("the wordings of one round are asked for, each read with its place and what would be written", async () => {
  const left_out = [{ file: "review/round-2/adversarial.yaml", why: "altered" }];
  const { got, requests } = await asked(given(offering({ left_out })));
  expect(requests).toEqual([["review/suggestions", { folder: "C:/papers/論文", round: 2 }]]);
  expect(got).toEqual({
    kind: "given",
    value: {
      wordings: [
        {
          ...{ record: RECORD, point: 1, edit: 1, old: "We counted", new: "Two of us counted" },
          ...{ state: "stands", why: null, answered: false },
          spots: [{ file: MAIN, line: 3, section: "Methods" }],
          change: readProposal(CHANGE),
        },
      ],
      leftOut: [{ record: "review/round-2/adversarial.yaml", why: "altered" }],
    },
  });
});

test("a change is that of the wording it is counted for", async () => {
  const second = { ...ASKED, edit: 2, old: "all of it", new: "each of them" };
  const { got } = await asked(
    given(
      offering({
        suggestions: [second, ASKED],
        proposals: [{ suggestion: 2, change: CHANGE }],
      }),
    ),
  );
  const wordings = got.kind === "given" ? got.value.wordings : [];
  expect(wordings.map(({ edit, change }) => [edit, change?.id ?? null])).toEqual([
    [2, null],
    [1, CHANGE.proposal],
  ]);
});

test("one that has no place has the engine's reason", async () => {
  const { got } = await asked(given(noPlace()));
  expect(got).toMatchObject({
    value: {
      wordings: [{ state: "no-place", why: "The text has these words nowhere.", change: null }],
    },
  });
});

const one = (change: object) => offering({ suggestions: [{ ...ASKED, ...change }] });
test.each([
  ["nothing", null],
  [
    "another schema",
    { ...offering(), suggestions: { ...offering().suggestions, schema: "another/1" } },
  ],
  ["no list of changes", { ...offering(), proposals: undefined }],
  ["a change that cannot be read", offering({ proposals: [{ suggestion: 1, change: {} }] })],
  ["a change of none of them", offering({ proposals: [{ suggestion: 2, change: CHANGE }] })],
  ["a change of no number", offering({ proposals: [{ suggestion: "1", change: CHANGE }] })],
  ["no new words", one({ new: undefined })],
  ["no old words", one({ old: 3 })],
  ["a record of no name", one({ file: null })],
  ["a point of no number", one({ place: 0 })],
  ["a wording of no number", one({ edit: "1" })],
  ["a state the app does not know", one({ state: "elsewhere" })],
  ["places that cannot be read", one({ places: null })],
  ["a place with no line", one({ places: [{ file: MAIN, section: null }] })],
  ["no word on whether it is answered", one({ answered: null })],
  ["a reason that cannot be read", noPlace({ why: { code: "one", says: 3 } })],
  ["no reason why it has no place", noPlace({ why: null })],
  [
    "a reason the app does not know for a reading",
    offering({ left_out: [{ file: "a", why: "" }] }),
  ],
])("an answer with %s is not shown as if it were read", async (_what, answer) => {
  expect((await asked(given(answer))).got).toEqual({ kind: "unreadable" });
});

test("what the engine refuses is given as it says it", async () => {
  const { got } = await asked(not(-32602));
  expect(got).toMatchObject({ kind: "refused", said: "the engine says why" });
});
