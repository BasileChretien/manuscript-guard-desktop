// The comments of the co-authors beside the points of the panel's readers: one place has what is typed for
// both, and the panel's page says nothing untrue of what is typed for a comment.

import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { i18n } from "../../src/i18n/index.ts";
import { begun } from "../../src/panel/answers.ts";
import { type Mark, placedIn, withAnswer } from "../../src/panel/told.ts";
import { Wrote } from "../../src/panel/Wrote.tsx";
import { comment, commented } from "../support/co-authors.ts";
import { ANSWER, FILE, FOLDER, page } from "../support/panel-answers.ts";
import { digest, TOLD } from "../support/panel-rounds.ts";
import { wordings } from "../support/wordings.ts";

const RECORD = commented({ raised: [comment(), comment({ finding: "And the others?" })] });
const ALL = { ...TOLD, comments: [RECORD] };
const LEFT = i18n.t("wrote.answer.left");
/** Her second comment, which has the name of the first. */
const SECOND = placedIn(RECORD)[1] as ReturnType<typeof placedIn>[number];

/** The panel's page, where words were typed for this. */
async function typedFor(mark: Mark) {
  const { answers, wrote } = await page(ALL);
  answers.type(FOLDER, mark, { ...begun(null), kind: "done", done: "Half of it" });
  const worded = { wordings: wordings().store, isOpen: false, write: () => {} };
  const given = { wrote, answers, worded, folder: FOLDER };
  render(<Wrote {...given} held show={() => {}} ask={() => {}} />);
  return answers;
}

test("what is typed for a comment is not said on the panel's page to be of no record", async () => {
  const answers = await typedFor(SECOND.mark);
  expect(answers.of(FOLDER, SECOND.mark)?.done).toBe("Half of it");
  expect(screen.queryByText(LEFT)).toBeNull();
  // It is for no point of the page, so it is in no form there.
  expect(screen.queryByText("Half of it")).toBeNull();
});

test("what is typed for one that is on record no more is said there", async () => {
  await typedFor({ ...SECOND.mark, nth: 2 });
  expect(screen.getByText(LEFT)).toBeVisible();
  expect(screen.getByText("Half of it")).toBeVisible();
});

test("two comments of one name are told apart, and neither is a point of the same name", () => {
  expect(placedIn(RECORD).map(({ mark, place }) => [mark.nth, place])).toEqual([
    [0, 1],
    [1, 2],
  ]);
  expect(placedIn({ ...RECORD, file: FILE })[0]?.mark).not.toEqual(placedIn(RECORD)[0]?.mark);
});

test("an answer is given to its comment alone, and the count of those with none follows", () => {
  const change = { file: RECORD.file, place: 2, digest: digest("b"), answer: ANSWER };
  const now = withAnswer(ALL, change);
  expect(now.comments[0]).toMatchObject({
    ...{ digest: digest("b"), counts: { raised: 2, open: 1 } },
    raised: [
      { answered: false, answer: null },
      { answered: true, answer: ANSWER },
    ],
  });
  expect(now.rounds).toEqual(ALL.rounds);
  expect(withAnswer(now, { ...change, answer: null }).comments[0]?.counts.open).toBe(2);
  const elsewhere = { ...change, file: FILE, place: 1 };
  expect(withAnswer(ALL, elsewhere).comments).toEqual(ALL.comments);
});
