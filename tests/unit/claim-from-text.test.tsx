import "vscode-jsonrpc/node";
import { act, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, expect, test } from "vitest";
import { i18n } from "../../src/i18n/index.ts";
import { Writing } from "../../src/write/writing.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import { claim, point, round, said } from "../support/respond.ts";
import { answering, shown } from "../support/respond-page.tsx";
import { editors, MAIN, noChecks, StandInFolder, StandInTexts } from "../support/writing.ts";

const TEXT = "# Results\n\nWe counted.\n\nEach case was counted twice. It took a day.\n";
const CLAIM = "This answers point 1.1";
const SAVED = `Save, then: this answers point 1.1`;
const beside = () => screen.getByRole("region", { name: "The point you came from" });
const how = () => within(beside()).getByRole("region", { name: "How changing the answer goes" });
const claims = () => within(shown()).queryAllByRole("listitem");
const UNCHECKED = /^The checks have not looked at this yet\./;
const now = (claimed: string[], otherwise: object = {}) => {
  const its = claimed.map((quote) => claim({ quote }));
  const points = [point("1.1", { claims: its, response: "We now do." })];
  return said([round(1, { reviewers: [{ id: "reviewer-1", points }], ...otherwise })]);
};
const LATER = { digest: "1".repeat(64) };

/** The app at the text, with the point beside it. */
async function atText(json: unknown = now([])) {
  const { edit, made } = editors();
  const texts = new StandInTexts();
  texts.files.set(MAIN, TEXT);
  const { unsaved, aside } = new StandInFolder();
  const writing = new Writing(texts, unsaved, aside, noChecks(), edit);
  const app = await answering(json, { writing });
  await app.press("Go to the text");
  await screen.findByRole("heading", { level: 2, name: MAIN });
  await app.ends("respond", json, 1);
  const editor = () => {
    const last = made.at(-1);
    if (!last) throw new Error("no editor was made");
    return last;
  };
  /** The person selects these words. */
  const select = (words: string) => {
    const from = editor().text.indexOf(words);
    editor().selected = [from, from + words.length];
  };
  const asked = () => app.runs().at(-1)?.params.values;
  return { ...app, texts, editor, select, asked };
}

afterEach(() => i18n.changeLanguage("en"));

test("the words that are selected are what the answer says was changed", async () => {
  const app = await atText();
  app.select(" counted twice");
  await app.press(CLAIM);
  expect(app.asked()).toEqual({
    ...{ json: true, point: "1.1", reviewer: "reviewer-1", round: 1, digest: "0".repeat(64) },
    ...{ reads: "counted twice", at: `${MAIN}:5` },
  });
  await app.ends("respond", now(["Each case was counted twice."], LATER));
  expect(how()).toHaveTextContent("The answer now says that the text reads this.");
  expect(claims()).toHaveLength(1);
  expect(within(shown()).getByText("Each case was counted twice.")).toBeVisible();
  // The answer itself is read here, and written on its page.
  expect(within(shown()).getByText("We now do.")).toBeVisible();
  expect(within(shown()).queryByLabelText("The answer")).toBeNull();
});

test("changes of a point without an answer are said not to be checked yet", async () => {
  const its = (state: string) => {
    const one = point("1.1", { state, claims: [claim({ quote: "We counted." })] });
    return said([round(1, { reviewers: [{ id: "reviewer-1", points: [one] }] })]);
  };
  const app = await atText(its("unanswered"));
  expect(within(shown()).getByText(UNCHECKED)).toBeVisible();
  app.select("We counted.");
  await app.press(CLAIM);
  await app.ends("respond", its("answered"));
  expect(within(shown()).queryByText(UNCHECKED)).toBeNull();
});

test("the line is the one the words begin in, not the one the selection does", async () => {
  const app = await atText();
  app.select("\n\nEach case");
  await app.press(CLAIM);
  expect(app.asked()).toMatchObject({ reads: "Each case", at: `${MAIN}:5` });
});

test("where nothing is selected the person is told so, and nothing is asked of the engine", async () => {
  const app = await atText();
  const count = app.runs().length;
  app.editor().selected = [3, 3];
  await app.press(CLAIM);
  expect(within(beside()).getByRole("alert")).toHaveTextContent(
    /^Nothing is selected in the text\./,
  );
  expect(app.runs()).toHaveLength(count);
  app.select("We counted.");
  await app.press(CLAIM);
  expect(within(beside()).getByRole("alert")).toBeEmptyDOMElement();
  expect(app.asked()).toMatchObject({ reads: "We counted." });
});

test("text that is not saved is saved first, since the engine reads the file", async () => {
  const app = await atText();
  await act(async () => app.editor().type(TEXT.replace("twice", "three times")));
  app.select("three times");
  await app.press(SAVED);
  await waitFor(() => expect(app.texts.files.get(MAIN)).toContain("three times"));
  // The page reads the point again once the text is saved, and the engine does one thing at a time.
  await app.ends("respond", now([]), 1);
  await waitFor(() => expect(app.asked()).toMatchObject({ reads: "three times", at: `${MAIN}:5` }));
});

test("where the file is not saved nothing is written in the answer", async () => {
  const app = await atText();
  const count = app.runs().length;
  await act(async () => app.editor().type(TEXT.replace("twice", "three times")));
  // Somebody else saved the file meanwhile.
  app.texts.files.set(MAIN, "# Other\n");
  app.select("three times");
  await app.press(SAVED);
  await waitFor(() =>
    expect(within(beside()).getByRole("alert")).toHaveTextContent(/^Not all of the text could/),
  );
  expect(app.runs()).toHaveLength(count);
});

test("a refusal is in the engine's words, and one for a file that was saved says to press again", async () => {
  const app = await atText();
  app.select("We counted.");
  await app.press(CLAIM);
  await app.prints("the text has these words in two places");
  await app.ends("respond", null, 2);
  await app.ends("respond", now([]), 1);
  expect(how()).toHaveTextContent(
    "The answer was not changed. What the engine says of it is below.",
  );
  expect(how()).toHaveTextContent("the text has these words in two places");
  await app.press(CLAIM);
  await app.ends("respond", null, 2);
  await app.ends("respond", now([], LATER), 1);
  expect(how()).toHaveTextContent(/^Nothing was written: the file of the round was saved since/);
  await app.press(CLAIM);
  expect(app.asked()).toMatchObject({ digest: LATER.digest });
});

test("a change is taken out of the answer beside the text too, and the focus is not lost", async () => {
  const app = await atText(now(["We counted.", "It took a day."]));
  const last = claims().at(-1) as HTMLElement;
  await app.user.click(within(last).getByRole("button", { name: "Take this out of the answer" }));
  expect(app.asked()).toMatchObject({ without: [2] });
  await app.ends("respond", now(["We counted."], LATER));
  expect(claims()).toHaveLength(1);
  expect(how()).toHaveTextContent("The answer no longer says that this was changed.");
  expect(how()).toHaveFocus();
  // On the page of the point it is not said again.
  await app.press("Back to point 1.1");
  expect(screen.queryByText(/^The answer no longer says/)).toBeNull();
});

test("an answer that was being saved is not told as a change that was taken out", async () => {
  const { edit } = editors();
  const texts = new StandInTexts();
  texts.files.set(MAIN, TEXT);
  const { unsaved, aside } = new StandInFolder();
  const writing = new Writing(texts, unsaved, aside, noChecks(), edit);
  const app = await answering(now(["We counted."]), { writing });
  const answer = within(shown()).getByLabelText(/^The answer/);
  await app.user.clear(answer);
  await app.user.type(answer, "We count twice now.");
  await app.press("Save this point");
  await app.press("Go to the text");
  await screen.findByRole("heading", { level: 2, name: MAIN });
  await app.ends("respond", now(["We counted."], LATER));
  expect(within(beside()).queryByText(/^The answer no longer says/)).toBeNull();
  expect(how()).toHaveTextContent(/^$/);
});

test("after a warning, a change that is taken out is told, and the warning goes", async () => {
  const app = await atText(now(["We counted.", "It took a day."]));
  app.editor().selected = [3, 3];
  await app.press(CLAIM);
  expect(within(beside()).getByRole("alert")).not.toBeEmptyDOMElement();
  const last = claims().at(-1) as HTMLElement;
  await app.user.click(within(last).getByRole("button", { name: "Take this out of the answer" }));
  await app.ends("respond", now(["We counted."], LATER));
  expect(claims()).toHaveLength(1);
  expect(within(beside()).getByRole("alert")).toBeEmptyDOMElement();
  expect(how()).toHaveTextContent("The answer no longer says that this was changed.");
  // Pressed once more with nothing selected, it is the warning that is told.
  await app.press(CLAIM);
  expect(within(beside()).getByRole("alert")).not.toBeEmptyDOMElement();
  expect(how()).toHaveTextContent(/^$/);
});

test("the page is in the person's language, and has no fault that axe finds", async () => {
  const app = await atText(now(["We counted."]));
  await app.press(CLAIM);
  const { violations } = await axe.run(app.view.container, {
    rules: { "color-contrast": { enabled: false } },
  });
  expect(violations).toEqual([]);
  const region = beside();
  await act(() => i18n.changeLanguage(INVENTED));
  expect(notTranslated(region)).toEqual([]);
});
