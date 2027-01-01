import "vscode-jsonrpc/node";
import { act, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { i18n } from "../../src/i18n/index.ts";
import { Writing } from "../../src/write/writing.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import {
  against,
  claim,
  point,
  ROOT,
  round,
  said,
  UNANSWERED,
  unreadable,
} from "../support/respond.ts";
import { answering, heading, shown } from "../support/respond-page.tsx";
import { USABLE } from "../support/usable.ts";
import { readable } from "../support/write-page.tsx";
import {
  editors,
  MAIN,
  MORE,
  noChecks,
  numberChecks,
  StandInFolder,
  StandInTexts,
} from "../support/writing.ts";

const beside = () => screen.getByRole("region", { name: "The point you came from" });
const SHOW = "Show these words in the text";
/** What is said under the button of the first change that is claimed. */
const says = () => within(shownBeside()).getAllByRole("status").at(-1) as HTMLElement;
/** Where the point stands, which is said again when it is another. */
const state = () => within(shownBeside()).getAllByRole("status")[0];
/** The point itself, under what is done for it from the text. */
const shownBeside = () => within(beside()).getByRole("region", { name: /^Point / });
const DEFINED = point("1.2", {
  comment: "Define a case.",
  claims: [claim({ quote: "We counted.", section: "Methods" })],
});
const TWO = [{ id: "reviewer-1", points: [point("1.1"), DEFINED, UNANSWERED] }];

/** The app where the reviewers are answered, with a paper whose text is in the test's hands. */
async function asked(
  json: unknown = said([round(1, { reviewers: TWO })]),
  { text = "# Methods\n\nWe counted.\n", live = noChecks() } = {},
) {
  const { edit, made } = editors();
  const texts = new StandInTexts();
  texts.files.set(MAIN, text);
  const { unsaved, aside } = new StandInFolder();
  const writing = new Writing(texts, unsaved, aside, live, edit);
  const app = await answering(json, { writing });
  const editor = () => {
    const last = made.at(-1);
    if (!last) throw new Error("no editor was made");
    return last;
  };
  const go = async (to: RegExp) => {
    await app.press(to);
    await app.press("Go to the text");
    await screen.findByRole("heading", { level: 2, name: MAIN });
  };
  return { ...app, texts, writing, editor, go };
}

afterEach(() => i18n.changeLanguage("en"));

test("a point leads to the text, where it stands beside it, and back to itself", async () => {
  const app = await asked();
  await app.go(/^1\.2 /);
  expect(heading()).toHaveTextContent("Write");
  expect(heading()).toHaveFocus();
  expect(within(beside()).getByRole("heading", { level: 3 })).toHaveTextContent(
    "Point 1.2 of reviewer-1",
  );
  expect(within(beside()).getByText("Define a case.")).toHaveAttribute("data-from", "person");
  expect(within(beside()).getByText("The answer to 1.2.")).toBeVisible();
  // What the words are compared with is named here too.
  expect(within(beside()).getByText("revision/round-1/submitted")).toBeVisible();
  expect(app.writing.on).toBe(ROOT);
  // What was found in the text is there as well.
  expect(screen.getByRole("region", { name: "Findings in this text" })).toBeVisible();
  await app.press("Back to point 1.2");
  expect(heading()).toHaveTextContent("Answer the reviewers");
  expect(shown()).toHaveAccessibleName("Point 1.2 of reviewer-1");
  expect(within(shown()).getByRole("heading", { level: 3 })).toHaveFocus();
  // Here it says where it stands as it is come to, and not once more.
  const stands = within(shown()).getByText("Answered");
  expect(stands.closest("[role=status]")).toBeNull();
  // Should the engine stop now, the person is not led to the text.
  expect(app.writing.on).toBeNull();
});

test("in an earlier round too, and another round then opens at what is left to do in it", async () => {
  const app = await asked(said([round(1, { reviewers: TWO }), round(2)]));
  await app.user.click(screen.getByRole("radio", { name: "Round 1" }));
  await app.go(/^1\.2 /);
  await app.press("Back to point 1.2");
  expect(screen.getByRole("heading", { level: 2, name: /^Round/ })).toHaveTextContent("Round 1");
  expect(shown()).toHaveAccessibleName("Point 1.2 of reviewer-1");
  await app.user.click(screen.getByRole("radio", { name: "Round 2" }));
  await app.user.click(screen.getByRole("radio", { name: "Round 1" }));
  // The person went to a round, not to a point, and is not taken there.
  expect(shown()).toHaveAccessibleName("Point 1.3 of reviewer-1");
  expect(screen.getByRole("radio", { name: "Round 1" })).toHaveFocus();
});

test("the page of the text has no point beside it for who came from the project", async () => {
  const app = await asked();
  await app.go(/^1\.2 /);
  await app.ends("respond", said([round(1, { reviewers: TWO })]), 1);
  await app.press("Back to the project");
  // Nobody is at the point any more, and it is not read again.
  await app.changes();
  expect(app.runs().at(-1)?.params.command).toBe("check");
  await app.press("Write");
  await screen.findByRole("heading", { level: 2, name: MAIN });
  expect(screen.queryByRole("region", { name: "The point you came from" })).toBeNull();
  expect(screen.queryByRole("button", { name: /^Back to point/ })).toBeNull();
  await app.press("Back to the project");
  await app.press("Answer the reviewers");
  // Nor is it the one that the round opens at.
  expect(shown()).toHaveAccessibleName("Point 1.3 of reviewer-1");
  expect(heading()).toHaveFocus();
});

test("words that an answer claims are selected in the text, one place after the other", async () => {
  const app = await asked();
  await app.go(/^1\.2 /);
  const { focused } = app.editor();
  await app.press(SHOW);
  expect(app.editor().selected).toEqual([11, 22]);
  expect(app.editor().focused).toBe(focused + 1);
  expect(says()).toBeEmptyDOMElement();
  await act(async () => app.editor().type("We counted.\n\nThen we asked. We counted.\n"));
  app.editor().selected = [3, 3];
  await app.press(SHOW);
  expect(app.editor().selected).toEqual([0, 11]);
  expect(says()).toHaveTextContent("Place 1 of 2. Press again for the next one.");
  await app.press(SHOW);
  expect(app.editor().selected).toEqual([28, 39]);
  expect(says()).toHaveTextContent("Place 2 of 2.");
  await app.press(SHOW);
  expect(app.editor().selected).toEqual([0, 11]);
});

test("words that this file has nowhere are said not to be found, and only in this file", async () => {
  const app = await asked();
  app.texts.files.set(MORE, "# More\n\nWe  counted.\n");
  await app.go(/^1\.2 /);
  await act(async () => app.editor().type("We asked.\n"));
  const { focused } = app.editor();
  await app.press(SHOW);
  expect(says()).toHaveTextContent(/^These words were not found in this file/);
  expect(app.editor().selected).toBeNull();
  expect(app.editor().focused).toBe(focused);
  // The point stays as the person goes to another file, and what was said of the first is over.
  await app.press(MORE);
  await screen.findByRole("heading", { level: 2, name: MORE });
  expect(says()).toBeEmptyDOMElement();
  await app.press(SHOW);
  expect(app.editor().selected).toEqual([8, 20]);
});

test("what was said of words is over once the text is another", async () => {
  const app = await asked(undefined, { text: "# Methods\n\nWe asked.\n" });
  await app.go(/^1\.2 /);
  await app.press(SHOW);
  expect(says()).toHaveTextContent(/^These words were not found/);
  // The person writes them, and saves: the point is answered, and is not to stand beside this.
  await act(async () => app.editor().type("We counted. We counted.\n"));
  expect(says()).toBeEmptyDOMElement();
  await app.press(SHOW);
  expect(says()).toHaveTextContent("Place 1 of 2.");
  await app.press("Save");
  await waitFor(() => expect(app.texts.files.get(MAIN)).toBe("We counted. We counted.\n"));
  // Saved, the text says the same.
  expect(says()).toHaveTextContent("Place 1 of 2.");
});

test("and once the answer claims others", async () => {
  const app = await asked(undefined, { text: "# Methods\n\nWe asked.\n" });
  await app.go(/^1\.2 /);
  await app.press(SHOW);
  expect(says()).toHaveTextContent(/^These words were not found/);
  const now = { ...DEFINED, claims: [claim({ quote: "We asked.", section: "Methods" })] };
  await app.ends(
    "respond",
    said([round(1, { reviewers: [{ id: "reviewer-1", points: [now] }] })]),
    1,
  );
  expect(within(beside()).getByText("We asked.")).toBeVisible();
  expect(says()).toBeEmptyDOMElement();
});

describe("words with a value in them", () => {
  const text = "The mean was {{results.age.mean}} years, 5% more.\n";
  const claims = [claim({ quote: "The mean was 63.4 years, 5% more." })];
  const reviewers = [{ id: "reviewer-1", points: [point("1.1", { claims })] }];
  const withValues = async () => {
    const { live, server } = numberChecks();
    server.usable = { says: USABLE };
    const app = await asked(said([round(1, { reviewers })]), { text, live });
    await app.press("Go to the text");
    await screen.findByRole("heading", { level: 2, name: MAIN });
    return app;
  };

  test("are found where the text has its code", async () => {
    const app = await withValues();
    await waitFor(() => expect(app.editor().usable).not.toBeNull());
    await app.press(SHOW);
    expect(app.editor().selected).toEqual([0, 49]);
  });

  test("and in LaTeX, where the page shows the code as it is written", async () => {
    const app = await withValues();
    await waitFor(() => expect(app.editor().usable).not.toBeNull());
    app.texts.files.set(MORE, "The mean~was \\mg{results.age.mean} years, 5\\% more.\n");
    app.texts.format = "latex";
    // The app lists the files again, and what the codes stand for is known from the first.
    await app.changes();
    await app.press(MORE);
    await screen.findByRole("heading", { level: 2, name: MORE });
    await app.press(SHOW);
    // The answer is not in LaTeX, where all behind its own "%" would be a comment.
    expect(app.editor().selected).toEqual([0, 51]);
  });
});

test("only words of the text have such a button", async () => {
  const claims = [claim({ kind: "results", name: "n_cases", quote: null, section: null })];
  const reviewers = [{ id: "reviewer-1", points: [point("1.1", { claims })] }];
  const app = await asked(said([round(1, { reviewers })]));
  // Where the text is not beside the point, there is nothing to select in.
  expect(screen.queryByRole("button", { name: SHOW })).toBeNull();
  await app.press("Go to the text");
  await screen.findByRole("heading", { level: 2, name: MAIN });
  expect(within(beside()).getByText("n_cases")).toBeVisible();
  expect(screen.queryByRole("button", { name: SHOW })).toBeNull();
});

test("the point is read again once the text is saved, and what is not saved is said not to count", async () => {
  const app = await asked();
  await app.go(/^1\.2 /);
  // The page reads it as it is come to.
  await app.ends("respond", said([round(1, { reviewers: TWO })]), 1);
  const NOT_SAVED = /^The checks read the text as it is saved\./;
  expect(screen.queryByText(NOT_SAVED)).toBeNull();
  await act(async () => app.editor().type("We counted twice.\n"));
  expect(within(beside()).getByText(NOT_SAVED)).toBeVisible();
  await app.press("Save");
  await waitFor(() => expect(screen.queryByText(NOT_SAVED)).toBeNull());
  expect(within(beside()).getByText(/^This is from before the last change\./)).toBeVisible();
  const now = { ...DEFINED, state: "refused", response: "It is defined now." };
  await app.ends(
    "respond",
    said([round(1, { reviewers: [{ id: "reviewer-1", points: [now] }] })]),
    1,
  );
  expect(within(beside()).getByText("It is defined now.")).toBeVisible();
  expect(state()).toHaveTextContent("Refused by the checks");
  expect(within(beside()).queryByText(/^This is from before/)).toBeNull();
});

test("a point that is gone from its round is said to be, and so is one that cannot be read", async () => {
  const app = await asked();
  await app.go(/^1\.2 /);
  await app.fails(-32603, "the note is held by another program");
  expect(within(beside()).getByText(/^The point could not be read again/)).toBeVisible();
  expect(within(beside()).getByText("Define a case.")).toBeVisible();
  await act(async () => app.editor().type("We counted twice.\n"));
  await app.hear("changing");
  // One word on it is enough: that it could not be read says that it may be old.
  expect(within(beside()).queryByText(/^This is from before/)).toBeNull();
  await app.hear("still");
  await app.ends("respond", said([round(1, { reviewers: [] })]), 1);
  expect(within(beside()).queryByText(/^The point could not be read again/)).toBeNull();
  expect(beside()).toHaveTextContent("This point is no longer in the file of its round.");
  expect(screen.queryByText("Define a case.")).toBeNull();
  // Nor is anything said of how the checks read it.
  expect(within(beside()).queryByText(/^The checks read the text as it is saved/)).toBeNull();
  // The way back is there all the same, and leads to what there is.
  await app.press("Back to point 1.2");
  expect(heading()).toHaveTextContent("Answer the reviewers");
  // There is no such point to go to, and the person is at the top of the page.
  expect(heading()).toHaveFocus();
});

test("of a round's file that cannot be read, it is not said that the point is gone from it", async () => {
  const app = await asked();
  await app.go(/^1\.2 /);
  await app.ends("respond", said([unreadable(1)]), 1);
  expect(beside()).toHaveTextContent(
    /^The file of this round does not have the form of a round now/,
  );
  expect(beside()).not.toHaveTextContent("no longer in the file");
  // What the checks say of it is where the person came from.
  await app.press("Back to point 1.2");
  expect(screen.getByText(/^This file does not have the form of a round/)).toBeVisible();
});

test("a round that is no longer there has no such point, whatever became of another", async () => {
  const app = await asked();
  await app.go(/^1\.2 /);
  await app.ends("respond", said([unreadable(2)]), 1);
  expect(beside()).toHaveTextContent("This point is no longer in the file of its round.");
});

test("a finding beside the point leads to its tool, and what is typed stays", async () => {
  const found = {
    ...against("a-code", "it is not said"),
    route: { skill: "guide", command: ["next"], who: "agent" },
  };
  const reviewers = [{ id: "reviewer-1", points: [point("1.1", { findings: [found] })] }];
  const app = await asked(said([round(1, { reviewers })]));
  await app.go(/^1\.1 /);
  await act(async () => app.editor().type("We counted twice.\n"));
  await app.press("Open the tool next");
  expect(heading()).toHaveTextContent("next");
  expect(app.editor().text).toBe("We counted twice.\n");
});

test("no fault that a machine can find, and every word of the app's is translated", async () => {
  const reviewers = [{ id: "reviewer-1", points: [DEFINED] }];
  const app = await asked(said([round(1, { reviewers })]));
  await app.press("Go to the text");
  await screen.findByRole("heading", { level: 2, name: MAIN });
  await act(async () => app.editor().type("We asked.\n"));
  await app.press(SHOW);
  await readable(app.view.container);
  await act(async () => {
    await i18n.changeLanguage(INVENTED);
  });
  expect(notTranslated(app.view.container)).toEqual([]);
});
