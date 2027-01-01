// The comments that co-authors left on the paper: what the engine says of them, and how the page shows
// each, with its place in the paper.

import "vscode-jsonrpc/node";
import { render, screen, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, describe, expect, test } from "vitest";
import { Comments } from "../../src/co-authors/Comments.tsx";
import { type Comment, type Commented, commentsOf } from "../../src/co-authors/comments.ts";
import { i18n } from "../../src/i18n/index.ts";
import { done, ROOT } from "../support/ai-use.ts";
import { ADA, BLAISE, comment, commented, reviews } from "../support/co-authors.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";

const words = (key: string, given = {}) =>
  i18n.t(`co_authors.comments.${key}` as "name", given) as string;

const shows = (...records: Commented[]) =>
  render(
    <Comments records={records} folder={ROOT}>
      {(one, record) => <p>{`answer ${record.file} ${one.place} ${one.comment.id}`}</p>}
    </Comments>,
  );
const showsOne = (more: Partial<Comment>) => shows(commented({ raised: [comment(more)] }));
const says = (key: string, given = {}) => screen.queryByText(words(key, given), { exact: false });

/** A finding as the engine prints it. */
const found = (code: string, message: string) => ({
  ...{ gate: "G11", code, severity: "fail", message, key: code },
  ...{ path: "reviews/comments/ada-example-manuscript.yaml", hint: null },
});

describe("what the engine says", () => {
  test("each record is read, with its comments in their order", () => {
    const two = commented({ raised: [comment(), comment({ id: "c2" })] });
    expect(commentsOf(reviews([two]))).toEqual([two]);
  });

  test("a comment with no answer stops a submission, and is read all the same", () => {
    expect(commentsOf(reviews([commented()], 1))).toHaveLength(1);
  });

  test("an engine that says nothing of comments is not taken for a paper with none", () => {
    const old = done({ schema: "manuscript-guard/review-rounds/1", rounds: [], findings: [] });
    expect(commentsOf(old)).toBeNull();
    expect(commentsOf(reviews([]))).toEqual([]);
  });

  test("one whose findings cannot be read is not shown as one that has none", () => {
    const odd = {
      ...commented(),
      findings: [{ ...found("comments-altered", "was changed"), severity: 3 }],
    };
    expect(commentsOf(reviews([odd as unknown as Commented]))).toBeNull();
    const raised = [{ ...comment(), findings: ["?"] } as unknown as Comment];
    expect(commentsOf(reviews([commented({ raised })]))).toBeNull();
  });

  test("another document, or none, says nothing", () => {
    expect(commentsOf(done({ schema: "manuscript-guard/approve/1" }))).toBeNull();
    expect(commentsOf({ kind: "late" })).toBeNull();
  });
});

describe("the page", () => {
  afterEach(async () => void (await i18n.changeLanguage("en")));

  test("says that there is none, and how one comes", () => {
    shows();
    expect(says("none")).toBeVisible();
  });

  test("shows whose they are, in which document, and how many wait", () => {
    const answered = comment({ id: "c2", answered: true, answer: null });
    shows(
      commented({ raised: [comment(), answered] }),
      commented({ commenter: BLAISE, document: "supplementary", file: "b.yaml" }),
    );
    const [ada, blaise] = screen.getAllByRole("heading", { level: 3 });
    expect(ada).toHaveTextContent(ADA);
    expect(blaise).toHaveTextContent(BLAISE);
    expect(says("in.manuscript")).toBeVisible();
    expect(says("in.supplementary")).toBeVisible();
    expect(says("count", { count: 2, open: 1 })).toBeVisible();
  });

  test("the name is a label of Word, and is not said to be who wrote it", () => {
    shows(commented());
    expect(says("label")).toBeVisible();
  });

  test("a comment is there word for word, with the words it was made on", () => {
    showsOne({ finding: "First line.\n\nSecond <b>line</b>." });
    const [one] = screen.getAllByRole("listitem");
    expect(one).toHaveTextContent("Second <b>line</b>.");
    expect(one).toHaveTextContent("the 1,204 patients");
    expect(one).toHaveTextContent("manuscript/methods.md");
    expect(one).toHaveTextContent(i18n.t("findings.line", { line: 12 }));
  });

  test("one with no words is said to have none", () => {
    showsOne({ finding: "" });
    expect(says("no_words")).toBeVisible();
  });

  test("one made at a point says on what", () => {
    showsOne({ anchored: "", block: "table" });
    expect(says("at_point.table")).toBeVisible();
    expect(says("on_words")).toBeNull();
  });

  test("a paragraph that cannot be told from another is not given a place", () => {
    showsOne({ at: null });
    expect(says("nowhere")).toBeVisible();
    expect(says("stands_in")).toBeNull();
  });

  test.each([
    ["as-filed", null],
    ["changed", "changed"],
    ["not-known", "changed_unknown"],
  ] as const)("a paragraph that is %s", (paragraph, key) => {
    showsOne({ paragraph });
    for (const one of ["changed", "changed_unknown"])
      if (one === key) expect(says(one)).toBeVisible();
      else expect(says(one)).toBeNull();
  });

  test("a thread marked resolved in Word, and a reply, are no answer", () => {
    showsOne({
      resolved_in_word: true,
      replies: [{ by: BLAISE, date: "2026-12-29T10:00:00Z", text: "Yes, all of it." }],
    });
    expect(says("resolved")).toBeVisible();
    const replies = screen.getByRole("list", { name: words("replies") });
    expect(replies).toHaveTextContent(BLAISE);
    expect(replies).toHaveTextContent("Yes, all of it.");
    expect(screen.getByText(i18n.t("wrote.unanswered"))).toBeVisible();
  });

  test("nothing is said of a thread or of replies where there is none", () => {
    shows(commented());
    expect(says("resolved")).toBeNull();
    expect(screen.queryByRole("list", { name: words("replies") })).toBeNull();
  });

  test("one made on the co-author's page is not said to come from Word", () => {
    showsOne({ on_the_page: true });
    expect(says("from_page")).toBeVisible();
  });

  test("how serious it is, where the authors have said so", () => {
    showsOne({ severity: "major" });
    expect(screen.getByText(i18n.t("wrote.severity.major"))).toBeVisible();
  });

  test("each has a place for its answer, by its record and its place in it", () => {
    shows(commented({ raised: [comment({ id: "same" }), comment({ id: "same" })] }));
    const { file } = commented();
    for (const at of [1, 2]) expect(screen.getByText(`answer ${file} ${at} same`)).toBeVisible();
  });

  test("what the checks say of a record is shown, and that it has no answer only once", () => {
    const raised = [
      { ...comment(), findings: [found("comment-unanswered", "nobody has answered")] },
    ];
    const record = {
      ...commented(),
      raised,
      findings: [found("comments-altered", "was changed since it was filed")],
    };
    shows(...(commentsOf(reviews([record as unknown as Commented])) ?? []));
    expect(screen.getByText(/was changed since it was filed/)).toBeVisible();
    expect(screen.queryByText(/nobody has answered/)).toBeNull();
  });

  test("nothing on it stays in English, and nothing is out of reach", async () => {
    await i18n.changeLanguage(INVENTED);
    const { container } = shows(
      commented({
        raised: [
          comment({ replies: [{ by: BLAISE, date: null, text: "Yes." }], resolved_in_word: true }),
          comment({ id: "c2", at: null, paragraph: "changed", anchored: "", finding: "" }),
          comment({ id: "c3", paragraph: "not-known", on_the_page: true, date: "2026-12-29" }),
        ],
      }),
    );
    for (const one of container.querySelectorAll("p")) {
      if (one.textContent?.startsWith("answer ")) one.remove();
    }
    expect(notTranslated(container)).toEqual([]);
    const { violations } = await axe.run(container, { rules: { region: { enabled: false } } });
    expect(violations.map(({ id }) => id)).toEqual([]);
  });

  test("the comments of one record are told from those of another", () => {
    shows(commented(), commented({ commenter: BLAISE, file: "b.yaml" }));
    const [one] = screen.getAllByRole("list", { name: ADA });
    if (!one) throw new Error("no list of hers");
    expect(within(one).getAllByRole("listitem")).toHaveLength(1);
  });
});
