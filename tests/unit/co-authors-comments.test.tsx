// The comments that co-authors left on the paper: what the engine says of them, and how the page shows
// each, with its place in the paper.

import "vscode-jsonrpc/node";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, test } from "vitest";
import { Comments } from "../../src/co-authors/Comments.tsx";
import type { Outcome } from "../../src/engine/client.ts";
import { i18n } from "../../src/i18n/index.ts";
import type { Comment, Commented } from "../../src/panel/comments.ts";
import type { Panel } from "../../src/panel/panel.ts";
import { toldOf } from "../../src/panel/told.ts";
import { done, engine, ROOT, settled } from "../support/ai-use.ts";
import { ADA, BLAISE, comment, commented, reviews } from "../support/co-authors.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import { StandInStore } from "../support/letters.ts";
import { AUTHORS, panelOf } from "../support/panel-answers.ts";
import { digest } from "../support/panel-rounds.ts";
import { OUTSIDER } from "../support/panel-who.ts";

const words = (key: string, given = {}) =>
  i18n.t(`co_authors.comments.${key}` as "name", given) as string;
/** What the form says of a comment. */
const ofAnswer = (key: string, given: Record<string, unknown> = {}) => {
  const asked: Record<string, unknown> = { context: "comment", ...given };
  return i18n.t(`wrote.answer.${key}` as "name", asked) as string;
};
const commentsOf = (outcome: Outcome) => toldOf(outcome)?.comments ?? null;

/** The comments of the paper, once the engine has said them, and what a person does there. */
async function page(
  said: Outcome | null,
  { store = new StandInStore(), isRecording = false } = {},
) {
  const one = engine();
  const panel = panelOf(one.turns, store);
  const ends = (how: Outcome, why?: string) =>
    act(async () => {
      await settled();
      await one.ends(how, why);
    });
  void panel.wrote.look(ROOT);
  const shown = render(<Comments reviews={panel} folder={ROOT} isRecording={isRecording} />);
  if (said) await ends(said);
  const user = userEvent.setup();
  const press = (name: string | RegExp) => user.click(screen.getByRole("button", { name }));
  const chooses = (kind: "done" | "leave") =>
    user.click(screen.getByRole("radio", { name: ofAnswer(`kinds.${kind}`) }));
  const types = (kind: "done" | "leave", text: string) =>
    user.type(screen.getByRole("textbox", { name: ofAnswer(`words.${kind}`) }), text);
  const last = () => one.jobs.at(-1)?.job;
  return { ...one, ...shown, panel, user, press, chooses, types, ends, last };
}
const shows = (...records: Commented[]) => page(reviews(records));
const showsOne = (more: Partial<Comment>) => shows(commented({ raised: [comment(more)] }));
const says = (key: string, given = {}) => screen.queryByText(words(key, given), { exact: false });
/** The button that opens the form of the comment of these words. */
const OPENS = ofAnswer("open_for", { point: comment().finding });

const DONE = {
  ...{ resolution: "We say so now.", resolved_on: "2027-01-01" },
  ...{ overridden: null, overridden_by: null },
};
const LEFT = {
  ...{ resolution: null, resolved_on: "2027-01-01" },
  ...{ overridden: "It is the whole cohort.", overridden_by: ADA },
};
/** What the engine says once it has written an answer. */
const wrote = (answer: object | null, given = {}) =>
  done({
    schema: "manuscript-guard/review-answer/1",
    ...{ file: commented().file, digest: digest("b"), id: "c1", place: 1, changed: true },
    ...{ answer, instead: null },
    ...given,
  });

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

  test("an engine that says nothing of comments says its rounds all the same", () => {
    const old = done({ schema: "manuscript-guard/review-rounds/1", rounds: [], findings: [] });
    expect(toldOf(old)).toMatchObject({ rounds: [], comments: [] });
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

  test("does not say that there is none where a record could not be read", async () => {
    const said = reviews([]);
    const why = "reviews/comments/ada-example-manuscript.yaml: what is written cannot be read";
    const json = {
      ...(said as { json: object }).json,
      findings: [found("comments-unreadable", why)],
    };
    await page(done(json));
    expect(screen.getByText(why, { exact: false })).toBeVisible();
    expect(says("none")).toBeNull();
  });

  test("says that there is none, and how one comes", async () => {
    await shows();
    expect(says("none")).toBeVisible();
  });

  test("shows whose they are, in which document, and how many wait", async () => {
    const answered = comment({ id: "c2", answered: true, answer: null });
    await shows(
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

  test("the name is a label of Word, and is not said to be who wrote it", async () => {
    await shows(commented());
    expect(says("label")).toBeVisible();
  });

  test("a comment is there word for word, with the words it was made on", async () => {
    await showsOne({ finding: "First line.\n\nSecond <b>line</b>." });
    const [one] = screen.getAllByRole("listitem");
    expect(one).toHaveTextContent("Second <b>line</b>.");
    expect(one).toHaveTextContent("the 1,204 patients");
    expect(one).toHaveTextContent("manuscript/methods.md");
    expect(one).toHaveTextContent(i18n.t("findings.line", { line: 12 }));
  });

  test("one with no words is said to have none", async () => {
    await showsOne({ finding: "" });
    expect(says("no_words")).toBeVisible();
  });

  test("one made at a point says on what", async () => {
    await showsOne({ anchored: "", block: "table" });
    expect(says("at_point.table")).toBeVisible();
    expect(says("on_words")).toBeNull();
  });

  test("a paragraph that cannot be told from another is not given a place", async () => {
    await showsOne({ at: null });
    expect(says("nowhere")).toBeVisible();
    expect(says("stands_in")).toBeNull();
  });

  test.each([
    ["as-filed", null],
    ["changed", "changed"],
    ["not-known", "changed_unknown"],
  ] as const)("a paragraph that is %s", async (paragraph, key) => {
    await showsOne({ paragraph });
    for (const one of ["changed", "changed_unknown"])
      if (one === key) expect(says(one)).toBeVisible();
      else expect(says(one)).toBeNull();
  });

  test("a thread marked resolved in Word, and a reply, are no answer", async () => {
    await showsOne({
      resolved_in_word: true,
      replies: [{ by: BLAISE, date: "2026-12-29T10:00:00Z", text: "Yes, all of it." }],
    });
    expect(says("resolved")).toBeVisible();
    const replies = screen.getByRole("list", { name: words("replies") });
    expect(replies).toHaveTextContent(BLAISE);
    expect(replies).toHaveTextContent("Yes, all of it.");
    expect(screen.getByText(i18n.t("wrote.unanswered"))).toBeVisible();
  });

  test("nothing is said of a thread or of replies where there is none", async () => {
    await shows(commented());
    expect(says("resolved")).toBeNull();
    expect(screen.queryByRole("list", { name: words("replies") })).toBeNull();
  });

  test("one made on the co-author's page is not said to come from Word", async () => {
    await showsOne({ on_the_page: true });
    expect(says("from_page")).toBeVisible();
  });

  test("how serious it is, where the authors have said so", async () => {
    await showsOne({ severity: "major" });
    expect(screen.getByText(i18n.t("wrote.severity.major"))).toBeVisible();
  });

  test("what the checks say of a record is shown, and that it has no answer only once", async () => {
    const raised = [
      { ...comment(), findings: [found("comment-unanswered", "nobody has answered")] },
    ];
    const record = {
      ...commented(),
      raised,
      findings: [found("comments-altered", "was changed since it was filed")],
    };
    await shows(record as unknown as Commented);
    expect(screen.getByText(/was changed since it was filed/)).toBeVisible();
    expect(screen.queryByText(/nobody has answered/)).toBeNull();
  });

  test("nothing on it stays in English, and nothing is out of reach", async () => {
    await i18n.changeLanguage(INVENTED);
    const { container, user, chooses } = await shows(
      commented({
        raised: [
          comment({ replies: [{ by: BLAISE, date: null, text: "Yes." }], resolved_in_word: true }),
          comment({ id: "c2", at: null, paragraph: "changed", anchored: "", finding: "" }),
          comment({ id: "c3", paragraph: "not-known", on_the_page: true, date: "2026-12-29" }),
          comment({ id: "c4", finding: "Say how.", answered: true, answer: DONE }),
        ],
      }),
    );
    const [opens] = screen.getAllByRole("button", { name: /Is this the whole cohort/ });
    if (!opens) throw new Error("no form can be opened");
    await user.click(opens);
    await chooses("done");
    expect(notTranslated(container)).toEqual([]);
    const { violations } = await axe.run(container, { rules: { region: { enabled: false } } });
    expect(violations.map(({ id }) => id)).toEqual([]);
  });

  test("the comments of one record are told from those of another", async () => {
    await shows(commented(), commented({ commenter: BLAISE, file: "b.yaml" }));
    const [one] = screen.getAllByRole("list", { name: ADA });
    if (!one) throw new Error("no list of hers");
    expect(within(one).getAllByRole("listitem")).toHaveLength(1);
  });
});

describe("an answer", () => {
  afterEach(async () => void (await i18n.changeLanguage("en")));

  test("that the text was changed is written in the record of the comment, and is there at once", async () => {
    const at = await shows(commented());
    await at.press(OPENS);
    await at.chooses("done");
    await at.types("done", DONE.resolution);
    await at.press(ofAnswer("save"));
    const { file, digest: was } = commented();
    expect(at.last()).toEqual({
      ...{ command: "review", folder: ROOT },
      values: {
        ...{ answer: "c1", in_: file, place: 1, done: DONE.resolution },
        ...{ record_digest: was, json: true },
      },
    });
    expect(screen.getByText(ofAnswer("saving"))).toBeVisible();
    await at.ends(wrote(DONE));
    const [one] = screen.getAllByRole("listitem");
    expect(one).toHaveTextContent(DONE.resolution);
    expect(one).toHaveTextContent(i18n.t("wrote.answered"));
    expect(one).toHaveTextContent(ofAnswer("saved"));
    expect(one).toHaveAttribute("data-severity", "info");
    expect(says("count", { count: 1, open: 0 })).toBeVisible();
    // The app reads them again by itself, and nothing waits for that.
    expect(at.jobs.at(-1)).toMatchObject({ own: true, job: { values: { json: true } } });
  });

  test("that it is left says who decides, whom nobody has filled in", async () => {
    const at = await shows(commented());
    await at.press(OPENS);
    await at.chooses("leave");
    expect(at.last()?.command).toBe("approve");
    await at.ends(done(AUTHORS));
    await at.types("leave", LEFT.overridden);
    const before = at.jobs.length;
    await at.press(ofAnswer("save"));
    expect(at.jobs).toHaveLength(before);
    await at.press(new RegExp(ofAnswer("by")));
    await at.user.click(screen.getByRole("option", { name: ADA }));
    await at.press(ofAnswer("save"));
    expect(at.last()?.values).toMatchObject({
      ...{ leave: LEFT.overridden, as_: "0000-0002-1825-0097", in_: commented().file },
    });
    await at.ends(wrote(LEFT));
    expect(screen.getAllByRole("listitem")[0]).toHaveTextContent(LEFT.overridden);
    expect(screen.getAllByRole("listitem")[0]).toHaveTextContent(ADA);
  });

  test("goes to the comment it was typed for, where two have one name", async () => {
    const raised = [comment(), comment({ finding: "And the others?" })];
    const at = await shows(commented({ raised }));
    await at.press(ofAnswer("open_for", { point: "And the others?" }));
    await at.chooses("done");
    await at.types("done", "Both.");
    await at.press(ofAnswer("save"));
    expect(at.last()?.values).toMatchObject({ answer: "c1", place: 2 });
    await at.ends(wrote({ ...DONE, resolution: "Both." }, { place: 2 }));
    const [first, second] = screen.getAllByRole("listitem");
    expect(first).toHaveTextContent(i18n.t("wrote.unanswered"));
    expect(second).toHaveTextContent("Both.");
    expect(says("count", { count: 2, open: 1 })).toBeVisible();
  });

  test.each([
    ["as-filed", true],
    ["changed", false],
    ["not-known", false],
  ] as const)(
    "where the paragraph is %s, one who changed the text is told so: %s",
    async (paragraph, isSaid) => {
      const at = await showsOne({ paragraph });
      await at.press(OPENS);
      expect(screen.queryByText(ofAnswer("stands"))).toBeNull();
      await at.chooses("done");
      expect(screen.queryByText(ofAnswer("stands")) !== null).toBe(isSaid);
    },
  );

  test("is asked for in words for a comment, and not for a reader's point", async () => {
    const at = await shows(commented());
    await at.press(OPENS);
    for (const kind of ["done", "leave"] as const) {
      await at.chooses(kind);
      expect(screen.getByText(ofAnswer(`words_help.${kind}`))).toBeVisible();
    }
    expect(at.container).not.toHaveTextContent(/this point|reader/i);
  });

  test("to a picture alone names it by what tells it from the others", async () => {
    await showsOne({ id: "c7", finding: "" });
    expect(
      screen.getByRole("button", { name: ofAnswer("open_for", { point: "c7" }) }),
    ).toBeVisible();
  });

  test("that is there can be changed, or taken back", async () => {
    const at = await showsOne({ answered: true, answer: DONE });
    await at.press(ofAnswer("back_for", { point: comment().finding }));
    expect(at.last()?.values).toMatchObject({ take_back: true, in_: commented().file });
    await at.ends(wrote(null));
    expect(screen.getByText(ofAnswer("taken_back"))).toBeVisible();
    expect(screen.getByRole("textbox")).toHaveValue(DONE.resolution);
    expect(says("count", { count: 1, open: 1 })).toBeVisible();
  });

  test("whose saving nobody can tell of is said to be there once the record has it", async () => {
    const at = await shows(commented());
    await at.press(OPENS);
    await at.chooses("done");
    await at.types("done", DONE.resolution);
    await at.press(ofAnswer("save"));
    await at.ends({ kind: "late" });
    expect(screen.getByText(ofAnswer("refused.not-known"), { exact: false })).toBeVisible();
    await at.ends(reviews([commented({ raised: [comment({ answered: true, answer: DONE })] })]));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    const [one] = screen.getAllByRole("listitem");
    expect(one).toHaveTextContent(`${i18n.t("wrote.done")} ${DONE.resolution}`);
    expect(at.panel.answers.state.last?.how).toEqual({ kind: "written" });
  });

  test("that was typed before the app was closed is there again, and is counted among comments", async () => {
    const store = new StandInStore();
    const mark = { file: commented().file, id: "c1", nth: 0 };
    const all = [{ mark, kind: "done", done: "Half of it", leave: "", from: null }];
    await store.keep(ROOT, JSON.stringify({ all }));
    await page(reviews([commented()]), { store });
    expect(screen.getByText(ofAnswer("is_back", { count: 1 }))).toBeVisible();
    expect(screen.getByRole("textbox")).toHaveValue("Half of it");
  });

  test("is not lost where its comment is on record no more", async () => {
    const at = await shows(commented());
    await at.press(OPENS);
    await at.chooses("done");
    await at.types("done", "Half of it");
    void at.panel.wrote.look(ROOT);
    await at.ends(reviews([]));
    expect(says("none")).toBeVisible();
    expect(screen.getByText(ofAnswer("left"))).toBeVisible();
    expect(screen.getByText("Half of it")).toBeVisible();
  });

  test("waits for a round of the panel that is under way, and the page says so", async () => {
    const at = await shows(commented());
    expect(says("panel_runs")).toBeNull();
    await at.press(OPENS);
    act(() => void at.panel.look(ROOT));
    expect(says("panel_runs")).toBeVisible();
    expect(screen.getByRole("button", { name: ofAnswer("save") })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await at.ends(done(null, 2));
    expect(says("panel_runs")).toBeNull();
    expect(screen.getByRole("button", { name: ofAnswer("save") })).not.toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  test.each<[string, (panel: Panel) => Promise<void>]>([
    ["who reads the paper is asked", (panel) => panel.who.look(ROOT)],
    ["a person's reading is opened", (panel) => panel.readings.open(ROOT, 1, OUTSIDER, BLAISE)],
  ])("waits while %s on the panel's page, and no longer", async (_, begins) => {
    const at = await shows(commented());
    await at.press(OPENS);
    const save = screen.getByRole("button", { name: ofAnswer("save") });
    expect(save).not.toHaveAttribute("aria-disabled", "true");
    await act(async () => {
      void begins(at.panel);
      await settled();
    });
    expect(save).toHaveAttribute("aria-disabled", "true");
    await at.ends(done(null, 2));
    expect(at.panel.held).toBe(false);
    expect(save).not.toHaveAttribute("aria-disabled", "true");
  });

  test("waits while what came back is being put on record", async () => {
    const at = await page(reviews([commented()]), { isRecording: true });
    await at.press(OPENS);
    expect(screen.getByRole("button", { name: ofAnswer("save") })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  test("has no form where the record could not be read as a file", async () => {
    await shows(commented({ digest: null }));
    expect(screen.getByText(ofAnswer("closed"))).toBeVisible();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("where the engine has not said them", () => {
  test("the page says that it reads them, and not that there is none", async () => {
    await page(null);
    expect(says("reading")).toBeVisible();
    expect(says("none")).toBeNull();
  });

  test("why it could not is said, and what was read before stays", async () => {
    const at = await page(done(null, 2));
    expect(screen.getByRole("alert")).toHaveTextContent(words("failed"));
    expect(says("none")).toBeNull();
    void at.panel.wrote.look(ROOT);
    await at.ends(reviews([commented()]));
    expect(screen.queryByRole("alert")).toBeNull();
    void at.panel.wrote.look(ROOT);
    await at.ends(done(null, 2), "manuscript-guard: bad\n");
    expect(screen.getByRole("alert")).toHaveTextContent("manuscript-guard: bad");
    expect(screen.getByText(i18n.t("wrote.old"))).toBeVisible();
    expect(screen.getByText(comment().finding)).toBeVisible();
  });

  test("those of another paper are not shown for this one", async () => {
    const at = await shows(commented());
    void at.panel.wrote.look("C:/papers/two");
    await at.ends(reviews([commented({ raised: [comment({ finding: "Of the other." })] })]));
    expect(screen.queryByText("Of the other.")).toBeNull();
    expect(screen.queryByText(comment().finding)).toBeNull();
  });
});
