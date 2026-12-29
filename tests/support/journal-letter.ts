// A letter of a journal, invented, and its division into points as the engine gives it.

export const LETTER = `Dear author,

Reviewer 1:
The paper is clear.

1. Define a case. Who was counted?
2. Say how the ages were taken.

Reviewer #2:
年齢の記載がありません。平均も示してください。

Yours sincerely,
The editor
`;

const out = (text: string, says: string, why = "heading") => ({
  ...{ kind: "left-out", text, first: 1, last: 1, doubts: [] as object[], why, says },
});
const point = (text: string, reviewer: string, id: string, label = "", doubts: object[] = []) => ({
  ...{ kind: "point", text, first: 1, last: 1, doubts, reviewer, id, named: null, section: null },
  ...{ number: label ? label.slice(0, 1) : null, label, comment: text.slice(label.length).trim() },
});
export const BEFORE = {
  code: "before-numbers",
  says: "These words stand before the first number of the reviewer's list.",
};
export const NO_NUMBER = { code: "no-number", says: "The reviewer wrote no number here." };

/** What the engine answers of it. */
export const divided = (change: object = {}) => ({
  ...{ schema: "manuscript-guard/letter/1", source: { file: null, format: "pasted" } },
  screened: { found: [], unread: [], more: 0, notes: [], said: [] as string[] },
  counts: { lines: 13, points: 4, left_out: 4, unsure: 2 },
  doubts: [] as object[],
  reviewers: [],
  pieces: [
    out("Dear author,\n\n", "what the letter says before the first remark", "opening"),
    out("Reviewer 1:\n", "a heading"),
    point("The paper is clear.\n\n", "reviewer-1", "1.0", "", [BEFORE]),
    point("1. Define a case. Who was counted?\n", "reviewer-1", "1.1", "1. "),
    point("2. Say how the ages were taken.\n\n", "reviewer-1", "1.2", "2. "),
    out("Reviewer #2:\n", "a heading"),
    point("年齢の記載がありません。平均も示してください。\n\n", "reviewer-2", "2.1", "", [
      NO_NUMBER,
    ]),
    out("Yours sincerely,\nThe editor\n", "the end of the letter", "closing"),
  ],
  ...change,
});
