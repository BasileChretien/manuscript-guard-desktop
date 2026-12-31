import "vscode-jsonrpc/node";
import { act, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, expect, test } from "vitest";
import { i18n } from "../../src/i18n/index.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import { StandInStore } from "../support/letters.ts";
import { claim, NOT_DONE, point, ROOT, round, said, UNANSWERED } from "../support/respond.ts";
import { answering, shown } from "../support/respond-page.tsx";

const FIRST = "0".repeat(64);
const SECOND = "1".repeat(64);
const SAVE = "Save this point";
const ANSWER = /^The answer/;
const NOTHING = "Nothing was changed in the paper for this point";
const HOW = "How saving this point goes";

type App = Awaited<ReturnType<typeof answering>>;
/** The rounds with these points of the first reviewer, as the engine says them. */
const now = (points: object[], otherwise: object = {}) =>
  said([round(1, { reviewers: [{ id: "reviewer-1", points }], ...otherwise })]);
const LATER = { digest: SECOND };
const field = (label: string | RegExp) => within(shown()).getByLabelText(label);
const button = (name: string | RegExp) => within(shown()).getByRole("button", { name });
const how = () => within(shown()).getByRole("region", { name: HOW });
const asked = (app: App) => app.runs().at(-1)?.params.values;
const its = (id: string, digest = FIRST) => ({
  ...{ json: true, point: id, reviewer: "reviewer-1", round: 1, digest },
});
const write = async (app: App, label: string | RegExp, text: string) => {
  await app.user.clear(field(label));
  await app.user.click(field(label));
  await app.user.paste(text);
};
/** A field of the form that adds a point. */
const adding = (label: RegExp) => screen.getByRole("textbox", { name: label });
const names = () =>
  within(screen.getByRole("list", { name: "reviewer-1" }))
    .getAllByRole("button")
    .map((one) => one.textContent);

afterEach(() => i18n.changeLanguage("en"));

test("an answer is written in its place, and only what was changed is sent", async () => {
  const app = await answering(now([UNANSWERED, NOT_DONE]));
  expect(button(SAVE)).toHaveAttribute("aria-disabled", "true");
  await write(app, ANSWER, "--- We asked forty adults.\n\nEach was asked twice. ");
  expect(names()[0]).toContain("Not saved");
  expect(
    screen.getByText(/^What you typed for 1 point is not saved in its round yet/),
  ).toBeVisible();
  await app.press(SAVE);
  expect(asked(app)).toEqual({
    ...its("1.3"),
    response: "--- We asked forty adults.\n\nEach was asked twice. ",
  });
  const answered = point("1.3", {
    response: "--- We asked forty adults.\n\nEach was asked twice.",
  });
  await app.ends("respond", now([answered, NOT_DONE], LATER));
  expect(how()).toHaveTextContent("This point is saved in the file of the round.");
  expect(names()[0]).toBe("1.3 Answered The comment of 1.3.");
  expect(screen.queryByText(/is not saved in its round yet/)).toBeNull();
  expect(button(SAVE)).toHaveAttribute("aria-disabled", "true");
  // The next one is written in the file as it is now.
  await write(app, ANSWER, "Forty.");
  expect(within(shown()).queryByText("This point is saved in the file of the round.")).toBeNull();
  await app.press(SAVE);
  expect(asked(app)).toEqual({ ...its("1.3", SECOND), response: "Forty." });
});

test("the comment of the example is put right, and the field has the focus", async () => {
  const example = point("1.1", { state: "unanswered", response: "", comment: "Quote it here." });
  const app = await answering(now([example]));
  expect(within(shown()).queryByLabelText(/^The comment/)).toBeNull();
  await app.press("Change the comment");
  expect(field(/^The comment/)).toHaveFocus();
  expect(field(/^The comment/)).toHaveValue("Quote it here.");
  await write(app, /^The comment/, "How old were they?");
  await write(app, ANSWER, "Adults.");
  await app.press(SAVE);
  expect(asked(app)).toEqual({
    ...its("1.1"),
    ...{ comment: "How old were they?", response: "Adults." },
  });
});

test("a point for which nothing was changed says why, and the reason goes with the switch", async () => {
  const app = await answering(now([UNANSWERED]));
  expect(within(shown()).queryByLabelText(/^Why nothing/)).toBeNull();
  await app.user.click(screen.getByRole("switch", { name: NOTHING }));
  // Nothing is typed yet, and there is nothing to save.
  expect(button(SAVE)).toHaveAttribute("aria-disabled", "true");
  await write(app, /^Why nothing/, "We have no such data.");
  await app.user.clear(field(/^Why nothing/));
  expect(field(/^Why nothing/)).toBeVisible();
  await write(app, /^Why nothing/, "We have no such data.");
  await app.user.click(screen.getByRole("switch", { name: NOTHING }));
  expect(within(shown()).queryByLabelText(/^Why nothing/)).toBeNull();
  await app.user.click(screen.getByRole("switch", { name: NOTHING }));
  expect(field(/^Why nothing/)).toHaveValue("We have no such data.");
  await app.press(SAVE);
  expect(asked(app)).toEqual({ ...its("1.3"), rebutted: "We have no such data." });
});

test("a reason that is there is taken out with the switch", async () => {
  const app = await answering(now([NOT_DONE]));
  expect(field(/^Why nothing/)).toHaveValue("We have no data from another country.");
  await app.user.click(screen.getByRole("switch", { name: NOTHING }));
  await app.press(SAVE);
  expect(asked(app)).toEqual({ ...its("2.1"), rebutted: "" });
});

test("where the file was saved meanwhile nothing is lost on either side", async () => {
  const app = await answering(now([NOT_DONE]));
  await write(app, ANSWER, "Mine.");
  await app.press(SAVE);
  await app.prints("the file changed since it was read");
  // Nothing was written, and the engine says so in a sentence alone.
  await app.ends("respond", null, 2);
  const theirs = { ...NOT_DONE, response: "A co-author's." };
  await app.ends("respond", now([theirs], LATER), 1);
  expect(how()).toHaveTextContent("the file of the round was saved since the app read it");
  expect(how()).toHaveTextContent("the file changed since it was read");
  expect(field(ANSWER)).toHaveValue("Mine.");
  const told = within(shown()).getByText(/^The answer was changed in the file since you began/);
  expect(told.parentElement).toHaveTextContent("A co-author's.");
  await app.press(SAVE);
  expect(asked(app)).toEqual({ ...its("2.1", SECOND), response: "Mine." });
});

test("an answer is not taken for one to another comment that has its number now", async () => {
  const app = await answering(now([UNANSWERED, NOT_DONE]));
  await write(app, ANSWER, "Forty adults.");
  // A co-author put a point before it, which is not answered yet either.
  const other = { ...UNANSWERED, comment: "Why were children left out?" };
  await app.changes();
  await app.ends("respond", now([other, { ...UNANSWERED, id: "1.4" }, NOT_DONE], LATER), 1);
  expect(shown()).toHaveTextContent("Why were children left out?");
  expect(field(ANSWER)).toHaveValue("Forty adults.");
  const told = within(shown()).getByText(/no longer the one that you wrote for/);
  expect(told.parentElement).toHaveTextContent(UNANSWERED.comment);
});

test("a refusal for another reason is told in the engine's words, and what was typed stays", async () => {
  const app = await answering(now([NOT_DONE]));
  await write(app, ANSWER, "Mine.");
  await app.press(SAVE);
  await app.prints("two points of reviewer-1 are called 2.1");
  await app.ends("respond", null, 2);
  await app.ends("respond", now([NOT_DONE]), 1);
  expect(how()).toHaveTextContent("This point was not saved. What the engine says of it is below.");
  expect(how()).toHaveTextContent("two points of reviewer-1 are called 2.1");
  expect(field(ANSWER)).toHaveValue("Mine.");
});

test("where it was cut short the page does not say that nothing was written", async () => {
  const app = await answering(now([UNANSWERED]));
  await write(app, ANSWER, "Mine.");
  await app.press(SAVE);
  await app.fails(-32800, "it was ended");
  await app.ends("respond", now([point("1.3", { response: "Mine." })], LATER), 1);
  expect(shown()).toHaveTextContent("The point may have been saved all the same.");
  // The file has it, and there is nothing left to save.
  expect(names()[0]).toBe("1.3 Answered The comment of 1.3.");
});

test("what was typed stays from one point to another, and the next time the app is opened", async () => {
  const answers = new StandInStore();
  const app = await answering(now([UNANSWERED, NOT_DONE]), { answers });
  await write(app, ANSWER, "Forty.");
  await app.press(/^2\.1 /);
  expect(field(ANSWER)).toHaveValue("The answer to 2.1.");
  await app.press(/^1\.3 /);
  expect(field(ANSWER)).toHaveValue("Forty.");
  await waitFor(() => expect(answers.kept.size).toBe(1), { timeout: 4000 });
  app.view.unmount();
  await answering(now([UNANSWERED, NOT_DONE]), { answers });
  expect(field(ANSWER)).toHaveValue("Forty.");
  expect(names()[0]).toContain("Not saved");
});

test("what was typed goes when the person says so twice, and the focus stays at the button", async () => {
  const app = await answering(now([NOT_DONE]));
  expect(button("Drop what I typed")).toHaveAttribute("aria-disabled", "true");
  await write(app, ANSWER, "Mine.");
  await app.press("Drop what I typed");
  expect(field(ANSWER)).toHaveValue("Mine.");
  await app.press("No, keep it");
  expect(field(ANSWER)).toHaveValue("Mine.");
  await app.press("Drop what I typed");
  await app.press("Yes, drop it");
  expect(field(ANSWER)).toHaveValue("The answer to 2.1.");
  expect(button("Drop what I typed")).toHaveFocus();
  expect(asked(app)).toEqual({ json: true });
});

test("a change that an answer names is taken out of it by its place", async () => {
  const claims = [claim({ quote: "The first." }), claim({ quote: "The second." })];
  const app = await answering(now([point("1.1", { claims })]));
  const second = within(shown()).getByText("The second.").closest("li") as HTMLElement;
  await app.user.click(within(second).getByRole("button", { name: "Take this out of the answer" }));
  expect(asked(app)).toEqual({ ...its("1.1"), without: [2] });
  await app.ends("respond", now([point("1.1", { claims: claims.slice(0, 1) })], LATER));
  expect(within(shown()).queryByText("The second.")).toBeNull();
  // Its button went with it.
  expect(how()).toHaveFocus();
});

test("a point is added, and the person is at it", async () => {
  const app = await answering(now([NOT_DONE]));
  await app.press("Add a point");
  expect(screen.getByLabelText(/^The reviewer/)).toHaveValue("reviewer-1");
  await app.press("Add this point");
  expect(adding(/^The point/)).toHaveFocus();
  await app.user.type(adding(/^The point/), "2.1");
  await app.user.type(screen.getByLabelText(/^The comment/), "And the children?");
  // The engine would write the comment over the one that is there.
  expect(screen.getByText("Point 2.1 of reviewer-1 is in the round already.")).toBeVisible();
  await app.press("Add this point");
  expect(asked(app)).toEqual({ json: true });
  await app.user.clear(adding(/^The point/));
  await app.user.type(adding(/^The point/), " 2.2 ");
  await app.press("Add this point");
  expect(asked(app)).toEqual({ ...its("2.2"), comment: "And the children?" });
  const added = point("2.2", {
    ...{ state: "unanswered", response: "", comment: "And the children?" },
  });
  await app.ends("respond", now([NOT_DONE, added], LATER));
  expect(shown()).toHaveAccessibleName("Point 2.2 of reviewer-1");
  expect(within(shown()).getByRole("heading", { level: 3 })).toHaveFocus();
  expect(screen.queryByLabelText(/^The reviewer/)).toBeNull();
});

test("a point that could not be added keeps what was typed for it", async () => {
  const app = await answering(now([NOT_DONE]));
  await app.press("Add a point");
  await app.user.type(adding(/^The point/), "2.2");
  await app.user.type(screen.getByLabelText(/^The comment/), "And?");
  await app.press("Add this point");
  await app.prints("the file changed since it was read");
  await app.ends("respond", null, 2);
  await app.ends("respond", now([NOT_DONE], LATER), 1);
  const went = screen.getByRole("region", { name: "How adding the point goes" });
  expect(went).toHaveTextContent("The point was not added. What the engine says of it is below.");
  expect(screen.getByLabelText(/^The comment/)).toHaveValue("And?");
});

test("what is typed to add a point is there when the person comes back, until they drop it", async () => {
  const app = await answering(now([UNANSWERED, NOT_DONE]));
  const COMMENT = "A long comment that was copied from the letter.";
  await app.press("Add a point");
  expect(screen.queryByText(/^You began to add a point/)).toBeNull();
  await app.user.type(adding(/^The point/), "2.2");
  await app.user.click(screen.getByLabelText(/^The comment/));
  await app.user.paste(COMMENT);
  await app.press("Go to the text");
  await app.press("Back to point 1.3");
  expect(screen.getByText(/^You began to add a point/)).toBeVisible();
  expect(screen.getByText(/^What you typed for 1 point is not saved/)).toBeVisible();
  await app.press("Add a point");
  expect(screen.getByLabelText(/^The comment/)).toHaveValue(COMMENT);
  expect(adding(/^The point/)).toHaveValue("2.2");
  const form = screen.getByLabelText(/^The comment/).closest("form") as HTMLElement;
  await app.user.click(within(form).getByRole("button", { name: "Drop what I typed" }));
  await app.user.click(within(form).getByRole("button", { name: "Yes, drop it" }));
  expect(screen.getByLabelText(/^The comment/)).toHaveValue("");
  expect(adding(/^The reviewer/)).toHaveValue("reviewer-1");
  expect(screen.queryByText(/^What you typed for/)).toBeNull();
});

test("what is typed for the next one while a point is being added is not lost", async () => {
  const app = await answering(now([NOT_DONE]));
  await app.press("Add a point");
  await app.user.type(adding(/^The point/), "2.2");
  await app.user.type(screen.getByLabelText(/^The comment/), "And?");
  await app.press("Add this point");
  await app.user.clear(adding(/^The point/));
  await app.user.type(adding(/^The point/), "2.3");
  const added = point("2.2", { state: "unanswered", response: "", comment: "And?" });
  await app.ends("respond", now([NOT_DONE, added], LATER));
  expect(shown()).toHaveAccessibleName("Point 2.2 of reviewer-1");
  expect(screen.getByText(/^You began to add a point/)).toBeVisible();
  await app.press("Add a point");
  expect(adding(/^The point/)).toHaveValue("2.3");
});

test("a point is taken out once the person says so twice, and they are at the one after it", async () => {
  const app = await answering(now([point("1.1"), UNANSWERED, NOT_DONE]));
  await write(app, ANSWER, "Typed for the one that goes.");
  await app.press("Take this point out of the round");
  expect(shown()).toHaveTextContent("The app cannot bring them back.");
  await app.press("Yes, take it out");
  expect(asked(app)).toEqual({ ...its("1.3"), remove: true });
  await app.ends("respond", now([point("1.1"), NOT_DONE], LATER));
  expect(shown()).toHaveAccessibleName("Point 2.1 of reviewer-1");
  expect(within(shown()).getByRole("heading", { level: 3 })).toHaveFocus();
  expect(screen.getByText("Point 1.3 of reviewer-1 is no longer in the round.")).toBeVisible();
  // What was typed for it went with it.
  expect(screen.queryByText(/^You typed this for point/)).toBeNull();
  await app.press(/^1\.1 /);
  expect(screen.queryByText(/is no longer in the round/)).toBeNull();
});

test("the only point of a round is not offered to be taken out, as the engine keeps it", async () => {
  await answering(now([UNANSWERED]));
  expect(within(shown()).queryByRole("button", { name: /^Take this point/ })).toBeNull();
});

test("the last of the points is taken out, and they are at the one before it", async () => {
  const app = await answering(now([point("1.1"), UNANSWERED]));
  await app.press("Take this point out of the round");
  await app.press("Yes, take it out");
  await app.ends("respond", now([point("1.1")], LATER));
  expect(shown()).toHaveAccessibleName("Point 1.1 of reviewer-1");
  expect(within(shown()).getByRole("heading", { level: 3 })).toHaveFocus();
});

test("what was typed for a point that another took out is there to be copied", async () => {
  const app = await answering(now([UNANSWERED, NOT_DONE]));
  await write(app, ANSWER, "Forty adults.");
  await app.changes();
  await app.ends("respond", now([NOT_DONE], LATER), 1);
  const note = screen.getByText(/^You typed this for point 1\.3 of reviewer-1 in round 1/)
    .parentElement as HTMLElement;
  expect(within(note).getByText("Forty adults.")).toHaveAttribute("data-from", "person");
  await app.press("I do not need it");
  expect(screen.queryByText(/^You typed this for point/)).toBeNull();
});

test("where what is typed cannot be kept on this computer the page says so", async () => {
  const answers = new StandInStore();
  const app = await answering(now([UNANSWERED]), { answers });
  answers.says = "The disk is full.";
  await write(app, ANSWER, "Forty.");
  const told = await screen.findByText(/^What you typed could not be kept/, {}, { timeout: 4000 });
  expect(told).toHaveTextContent("The disk is full.");
});

test("a sentence that is new by an author's word names them, and one that is not shows the nearest", async () => {
  const claims = [
    claim({ unsure: { nearest: "We counted cases twice.", signed: null } }),
    claim({ unsure: { nearest: "We counted.", signed: { by: "Ada Example", on: "2026-12-30" } } }),
  ];
  await answering(now([point("1.1", { claims })]));
  const [first, second] = within(shown())
    .getAllByText("We counted each case twice.")
    .map((one) => one.closest("li") as HTMLElement);
  expect(first).toHaveTextContent(/come nearest in what the journal received:\s*We counted cases/);
  expect(second).toHaveTextContent("rests on the word of: Ada Example, 2026-12-30");
  expect(second).not.toHaveTextContent("come nearest");
});

test("the page is in the person's language, and has no fault that axe finds", async () => {
  const claims = [claim({ unsure: { nearest: "We counted cases.", signed: null } })];
  const app = await answering(now([point("1.1", { state: "refused", claims }), NOT_DONE]));
  await write(app, ANSWER, "Mine.");
  await app.press("Change the comment");
  await app.press("Take this point out of the round");
  await app.press("Add a point");
  await app.press("Add this point");
  const { violations } = await axe.run(app.view.container, {
    rules: { "color-contrast": { enabled: false } },
  });
  expect(violations).toEqual([]);
  await act(() => i18n.changeLanguage(INVENTED));
  expect(notTranslated(app.view.container)).toEqual([]);
});

test("nothing can be asked for while the engine writes", async () => {
  const app = await answering(now([UNANSWERED, NOT_DONE]));
  await write(app, ANSWER, "Forty.");
  await app.press(SAVE);
  const count = app.runs().length;
  await app.press(SAVE);
  await app.press(/^2\.1 /);
  await write(app, ANSWER, "Another.");
  await app.press(SAVE);
  expect(app.runs()).toHaveLength(count);
  await app.ends("respond", now([point("1.3", { response: "Forty." }), NOT_DONE], LATER));
  // The second is still to be saved, and nothing says that it was.
  expect(field(ANSWER)).toHaveValue("Another.");
  expect(how()).toHaveTextContent(/^$/);
  await app.press(SAVE);
  expect(asked(app)).toEqual({ ...its("2.1", SECOND), response: "Another." });
  expect(app.runs().at(-1)?.params.folder).toBe(ROOT);
});
