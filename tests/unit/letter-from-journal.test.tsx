import "vscode-jsonrpc/node";
import { act, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, expect, test } from "vitest";
import { i18n } from "../../src/i18n/index.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import { BEFORE, divided, LETTER } from "../support/journal-letter.ts";
import { StandInStore } from "../support/letters.ts";
import { ROOT, round, said } from "../support/respond.ts";
import { answering, FOUND, NEXT } from "../support/respond-page.tsx";

afterEach(() => i18n.changeLanguage("en"));

const TWO = said([round(1), round(2)]);
const PUT = "Put the points in round 2";
const pieces = () =>
  within(screen.getByRole("list", { name: "The letter, from its beginning to its end" }));
/** The name of each piece, which is the button that opens it. */
const names = () =>
  pieces()
    .getAllByRole("heading", { level: 3 })
    .map((one) => one.textContent);
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const FIRST = [
  "No point",
  "No point",
  "reviewer-1, point 1.0",
  "reviewer-1, point 1.1",
  "reviewer-1, point 1.2",
  "No point",
  "reviewer-2, point 2.1",
  "No point",
];

/** The page, with what the engine is asked for a letter. */
async function page(json: unknown = TWO, given: Parameters<typeof answering>[1] = {}) {
  const app = await answering(json, given);
  const asked = () =>
    app.sent().filter(({ method }) => method.startsWith("letter/")) as {
      id: number;
      method: string;
      params: Record<string, unknown>;
    }[];
  const answers = async (result: object) => {
    const before = asked().at(-1);
    await waitFor(() => expect(before).toBeDefined());
    await app.says({ id: before?.id, ...result });
  };
  return { ...app, asked, answers };
}

/** The same, with a letter that was pasted and divided. */
async function letter(change: object = {}, given: Parameters<typeof answering>[1] = {}) {
  const app = await page(TWO, given);
  await app.press("Put the journal’s letter in round 2");
  await app.user.click(screen.getByLabelText("The text of the letter"));
  await app.user.paste(LETTER);
  await app.press("Divide this text");
  await app.answers({ result: divided(change) });
  return app;
}

/** Whether everyone can read the page, and every word of it can be translated. */
async function look(app: { view: { container: HTMLElement } }) {
  await act(() => i18n.changeLanguage("en"));
  const { violations } = await axe.run(app.view.container);
  expect(violations).toEqual([]);
  await act(() => i18n.changeLanguage(INVENTED));
  expect(notTranslated(app.view.container)).toEqual([]);
  await act(() => i18n.changeLanguage("en"));
}

test("a pasted letter is shown whole, by point, with what is not sure of it", async () => {
  const { asked } = await letter();
  expect(asked()[0]).toMatchObject({ method: "letter/divide", params: { text: LETTER } });
  expect(names()).toEqual(FIRST);
  const shown = pieces().getAllByRole("listitem");
  expect(shown.map((one) => one.textContent).join("")).toContain("Define a case. Who was counted?");
  expect(shown[0]).toHaveTextContent("what the letter says before the first remark");
  expect(shown[2]).toHaveTextContent("To look at");
  expect(shown[2]).toHaveTextContent("stand before the first number");
  expect(shown[3]).not.toHaveTextContent("To look at");
  expect(screen.getByText(/^4 points\./)).toHaveTextContent(
    "4 points. 4 parts of the letter are no point. 2 places to look at.",
  );
  expect(screen.getByText(/are kept on this computer/)).toBeVisible();
  // Who pasted it is led to what came of it.
  expect(screen.getByRole("heading", { name: "The journal’s letter" })).toHaveFocus();
  expect(screen.queryByLabelText("The text of the letter")).toBeNull();
});

test("nothing is asked for an empty letter, nor for a file with no name", async () => {
  const { press, asked, runs } = await page();
  await press("Put the journal’s letter in round 2");
  await press("Divide this text");
  expect(screen.getByLabelText("The text of the letter")).toHaveFocus();
  expect(screen.getByText("Paste the letter here first.")).toBeVisible();
  await press("Divide the letter in this file");
  expect(screen.getByLabelText("Or the file that holds the letter")).toHaveFocus();
  expect(screen.getByText("This is needed.")).toBeVisible();
  expect(asked()).toEqual([]);
  expect(runs().at(-1)?.params.values).toEqual({ json: true });
});

test("a letter in a file is divided too, and that can be stopped", async () => {
  const FILE = "C:\\mail\\decision.docx";
  const { press, runs, ends, prints, shell } = await page(TWO, { file: async () => FILE });
  await press("Put the journal’s letter in round 2");
  await press(/^Choose a file.*Or the file that holds the letter/);
  await press("Divide the letter in this file");
  await waitFor(() => expect(runs().at(-1)?.params.values).toEqual({ json: true, letter: FILE }));
  expect(screen.getByText("Dividing the letter.")).toBeVisible();
  await press("Stop");
  expect(JSON.parse(shell.latest.sent.at(-1) as string).method).toBe("$/cancelRequest");
  await prints("decision.docx holds no text");
  await ends("respond", null, 1);
  expect(await screen.findByText("The letter was not divided.")).toBeVisible();
  expect(screen.getByText("decision.docx holds no text")).toBeVisible();
  // It can be tried again at once.
  await press("Divide the letter in this file");
  await waitFor(() => expect(runs()).toHaveLength(5));
  await ends("respond", divided());
  expect(names()).toEqual(FIRST);
});

test("what the engine says against a letter is said, and the text stays to be put right", async () => {
  const { press, user, answers } = await page();
  await press("Put the journal’s letter in round 2");
  await user.click(screen.getByLabelText("The text of the letter"));
  await user.paste(LETTER);
  await press("Divide this text");
  await answers({ error: { code: -32602, message: "the letter is too long" } });
  expect(await screen.findByText("The letter was not divided.")).toBeVisible();
  expect(screen.getByText("the letter is too long")).toHaveAttribute("lang", "en");
  expect(screen.getByLabelText("The text of the letter")).toHaveValue(LETTER);
});

test("what the letter hides, and what is not sure of all of it, is said before its points", async () => {
  await letter({
    screened: { said: ["12 words in white, on line 3"] },
    doubts: [{ code: "one-voice", says: "No reviewer is named in it." }],
  });
  expect(screen.getByText("12 words in white, on line 3")).toHaveAttribute("lang", "en");
  expect(screen.getByText("No reviewer is named in it.")).toBeVisible();
});

test("a button leads from one place to look at to the next, until each was looked at", async () => {
  const { press } = await letter();
  await press("Show the next place to look at");
  expect(button("reviewer-1, point 1.0")).toHaveFocus();
  expect(button("reviewer-1, point 1.0")).toHaveAttribute("aria-expanded", "true");
  await press("Show the next place to look at");
  expect(button("reviewer-2, point 2.1")).toHaveFocus();
  // After the last comes the first.
  await press("Show the next place to look at");
  expect(button("reviewer-1, point 1.0")).toHaveFocus();
  await press("It is right as it is");
  expect(screen.getByText(/1 place to look at/)).toBeVisible();
  expect(button("reviewer-1, point 1.0")).toHaveFocus();
  await press("Show the next place to look at");
  await press("It is right as it is");
  expect(screen.queryByRole("button", { name: "Show the next place to look at" })).toBeNull();
  expect(screen.queryByText(/places? to look at/)).toBeNull();
});

test("a point is joined with the next, and that is undone", async () => {
  const { press } = await letter();
  expect(screen.queryByRole("button", { name: "Undo the last change" })).toBeNull();
  await press("reviewer-1, point 1.1");
  await press("Join it with the next point");
  expect(names()).toEqual(FIRST.toSpliced(4, 1));
  expect(pieces().getAllByRole("listitem")[3]).toHaveTextContent("Say how the ages were taken.");
  expect(button("reviewer-1, point 1.1")).toHaveFocus();
  await press("Undo the last change");
  expect(names()).toEqual(FIRST);
  // The button that was pressed is gone.
  expect(screen.getByRole("heading", { name: "The journal’s letter" })).toHaveFocus();
  // Nothing comes after the last point.
  await press("reviewer-2, point 2.1");
  expect(screen.queryByRole("button", { name: /^Join it/ })).toBeNull();
});

test("where the next point is another reviewer's, the button says so before the two are one", async () => {
  const { press } = await letter();
  await press("reviewer-1, point 1.2");
  expect(screen.queryByRole("button", { name: "Join it with the next point" })).toBeNull();
  await press("Join it with the next point, which is from reviewer-2");
  // With the heading between them.
  expect(names()).toEqual(FIRST.toSpliced(5, 2));
});

test("where the next point's reviewer has no name, the button says that", async () => {
  const { press, user } = await letter();
  await press("reviewer-2, point 2.1");
  await press("Change its name");
  const reviewer = screen.getByLabelText("The reviewer");
  await user.clear(reviewer);
  await user.type(reviewer, " {Enter}");
  await press("reviewer-1, point 1.2");
  await press("Join it with the next point, which has no reviewer’s name");
  expect(names()).toEqual(FIRST.toSpliced(5, 2));
});

test("in a list of buttons each part that is no point has a name of its own", async () => {
  const long = `${"年".repeat(100)}\n`;
  const last = { kind: "left-out", text: `\n${long}`, doubts: [], says: "a heading" };
  await letter({ pieces: [...divided().pieces, last] });
  const named = pieces()
    .getAllByRole("button", { name: /^No point/ })
    .map((one) => one.getAttribute("aria-label"));
  expect(named).toEqual([
    "No point: Dear author,",
    "No point: Reviewer 1:",
    "No point: Reviewer #2:",
    "No point: Yours sincerely,",
    `No point: ${"年".repeat(80)}…`,
  ]);
  // Who sees the page has the words below it.
  expect(names().at(-1)).toBe("No point");
});

test("a point is split at a sentence that the person presses", async () => {
  const { press } = await letter();
  await press("reviewer-1, point 1.1");
  await press("Split it");
  expect(screen.getByText(/^Press the sentence/)).toBeVisible();
  await press("Who was counted?");
  expect(names().slice(3, 5)).toEqual(["reviewer-1, point 1.1", "reviewer-1, point 1.1b"]);
  // The second is the one to give a name.
  expect(button("reviewer-1, point 1.1b")).toHaveFocus();
  // One sentence is not split.
  expect(screen.queryByRole("button", { name: "Split it" })).toBeNull();
});

test("a point takes another name", async () => {
  const { press, user } = await letter();
  await press("reviewer-1, point 1.2");
  await press("Change its name");
  const [reviewer, point] = ["The reviewer", "The point"].map((one) => screen.getByLabelText(one));
  expect(reviewer).toHaveValue("reviewer-1");
  await user.clear(reviewer as HTMLElement);
  await user.type(reviewer as HTMLElement, "editor");
  await user.clear(point as HTMLElement);
  await user.type(point as HTMLElement, "E1{Enter}");
  expect(names()[4]).toBe("editor, point E1");
  expect(button("editor, point E1")).toHaveFocus();
  expect(screen.queryByLabelText("The reviewer")).toBeNull();
});

test("a point is left out, and what was left out is made one or added to the one above", async () => {
  const { press } = await letter();
  await press("reviewer-1, point 1.0");
  await press("It is no point");
  expect(names()[2]).toBe("No point");
  // The person has said of it what they think, and need not look at it again.
  expect(screen.getByText(/1 place to look at/)).toBeVisible();
  expect(screen.queryByText(BEFORE.says)).toBeNull();
  await press("Make it a point");
  expect(names()[2]).toBe("reviewer-1, point 1.0");
  expect(screen.getByText(/2 places to look at/)).toBeVisible();
  expect(screen.getByText(BEFORE.says)).toBeVisible();
  await press("No point: Reviewer #2:");
  await press("Add it to the point above");
  expect(names()).toHaveLength(7);
  expect(button("reviewer-1, point 1.2")).toHaveFocus();
  // There is none above the first.
  await press("No point: Dear author,");
  expect(screen.queryByRole("button", { name: "Add it to the point above" })).toBeNull();
});

test("the points go in the last round, and the page says how many", async () => {
  const letters = new StandInStore();
  const { press, asked, answers, ends } = await letter({}, { letters });
  expect(screen.getByText(/There are places you have not looked at/)).toBeVisible();
  await press(PUT);
  expect(asked().at(-1)).toMatchObject({
    method: "letter/enter",
    params: { folder: ROOT, digest: "0".repeat(64), round: 2, text: LETTER },
  });
  expect(screen.getByText("Putting the points in the round.")).toBeVisible();
  expect(button(PUT)).toHaveAttribute("aria-disabled", "true");
  await answers({ result: { file: "a", digest: "1", added: 3, kept: 1 } });
  const done = await screen.findByText(/^3 points of the letter were added to round 2\./);
  expect(done).toHaveTextContent("1 was there already, and stays with its answer.");
  expect(done).toHaveFocus();
  expect(screen.queryByRole("button", { name: PUT })).toBeNull();
  await ends("respond", TWO, 1);
  // Of the next letter that is not said.
  await press("Put the journal’s letter in round 2");
  expect(screen.queryByText(/of the letter were added to round 2/)).toBeNull();
  expect(screen.getByLabelText("The text of the letter")).toHaveValue("");
});

test("where the round has all the points already, the page does not say that it has none", async () => {
  const { press, answers } = await letter();
  await press(PUT);
  await answers({ result: { file: "a", digest: "1", added: 0, kept: 4 } });
  expect(await screen.findByText(/^No point of the letter/)).toHaveTextContent(
    /^No point of the letter had to be added to round 2\. 4 were there already, and stay with their answers\.$/,
  );
});

test("where the round was saved since, the page says to press once more", async () => {
  const { press, answers, ends } = await letter();
  await press(PUT);
  await answers({ error: { code: -32003, message: "it was saved since", data: { digest: "a" } } });
  expect(await screen.findByText(/its file was saved since the app read it/)).toBeVisible();
  // Until it is read again, the same would be said again.
  expect(button(PUT)).toHaveAttribute("aria-disabled", "true");
  expect(screen.getByText(/The rounds are read again first/)).toBeVisible();
  await ends("respond", TWO, 1);
  expect(button(PUT)).not.toHaveAttribute("aria-disabled", "true");
  await press(PUT);
  await answers({ error: { code: -32004, message: "Word has it open" } });
  expect(await screen.findByText(/its file could not be written/)).toBeVisible();
  expect(screen.getByText("Word has it open")).toBeVisible();
  await press(PUT);
  await answers({ error: { code: -32602, message: "reviewer-1 has two points named 1.1" } });
  expect(await screen.findByText("reviewer-1 has two points named 1.1")).toBeVisible();
  expect(names()).toEqual(FIRST);
});

test("where the rounds could not be read again, the page says what to press first", async () => {
  const { press, changes, ends } = await letter();
  await changes();
  await ends("respond", { schema: "of another day" });
  expect(screen.getByText(/Press “Read them again” first, and then the points/)).toBeVisible();
  expect(button(PUT)).toHaveAttribute("aria-disabled", "true");
  // The project is looked at again too, one after the other.
  await ends("check", FOUND);
  await ends("next", NEXT);
  await press("Read them again");
  await ends("respond", TWO, 1);
  expect(button(PUT)).not.toHaveAttribute("aria-disabled", "true");
});

test("nothing goes in a round that could not be read", async () => {
  const unread = said([round(1), round(2, { digest: null, readable: false })]);
  const { press, asked } = await page(unread, {
    letters: Object.assign(new StandInStore(), {
      kept: new Map([[ROOT, JSON.stringify({ text: LETTER, division: divided() })]]),
    }),
  });
  expect(names()).toEqual(FIRST);
  expect(screen.getByText(/the file of round 2 could not be read/)).toBeVisible();
  await press(PUT);
  expect(asked()).toEqual([]);
});

test("a letter that was kept is there again, and is thrown away only on a yes", async () => {
  const letters = new StandInStore();
  letters.kept.set(ROOT, JSON.stringify({ text: LETTER, division: divided() }));
  const { press } = await page(TWO, { letters });
  expect(names()).toEqual(FIRST);
  // It takes no focus from who has just come.
  expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
  await press("Throw the letter away");
  expect(screen.getByText(/This cannot be undone/)).toBeVisible();
  await press("No, keep it");
  expect(names()).toEqual(FIRST);
  await press("Throw the letter away");
  await press("Yes, throw it away");
  expect(screen.queryByRole("list", { name: /^The letter, from/ })).toBeNull();
  expect(button("Put the journal’s letter in round 2")).toHaveFocus();
  await waitFor(() => expect(letters.kept.size).toBe(0));
});

test("a letter that takes long to be read takes no focus from who has just come", async () => {
  const letters = new StandInStore();
  const { promise, resolve } = Promise.withResolvers<string>();
  letters.held = () => promise;
  await page(TWO, { letters });
  // Until it is known whether there is one, no other is asked for.
  expect(screen.queryByRole("button", { name: /the journal’s letter/ })).toBeNull();
  await act(async () => resolve(JSON.stringify({ text: LETTER, division: divided() })));
  expect(names()).toEqual(FIRST);
  expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
});

test("a letter that could not be read or kept is said", async () => {
  const letters = Object.assign(new StandInStore(), { says: "Access is denied." });
  await page(TWO, { letters });
  expect(screen.getByText(/A letter is kept for this project/)).toBeVisible();
  expect(screen.getByText("Access is denied.")).toBeVisible();
});

test.each([
  ["a round is open", TWO],
  ["none is", said([])],
])("a letter that could not be read can be thrown away, where %s", async (_, json) => {
  const letters = new StandInStore();
  letters.kept.set(ROOT, "{");
  const app = await page(json, { letters });
  expect(screen.getByText(/A letter is kept for this project/)).toBeVisible();
  await look(app);
  await app.press("Throw the letter away");
  await app.press("No, keep it");
  expect(letters.kept.size).toBe(1);
  await app.press("Throw the letter away");
  await app.press("Yes, throw it away");
  expect(screen.queryByText(/A letter is kept for this project/)).toBeNull();
  expect(screen.queryByRole("button", { name: "Throw the letter away" })).toBeNull();
  await waitFor(() => expect(letters.kept.size).toBe(0));
  // The button that was pressed is gone.
  if (json === TWO) expect(button("Put the journal’s letter in round 2")).toHaveFocus();
});

test("a letter that could not be read can be thrown away also after another was not divided", async () => {
  const letters = new StandInStore();
  letters.kept.set(ROOT, "{");
  const app = await page(TWO, { letters });
  await app.press("Put the journal’s letter in round 2");
  await app.user.click(screen.getByLabelText("The text of the letter"));
  await app.user.paste(LETTER);
  await app.press("Divide this text");
  // Nothing goes while another is on its way to take its place.
  expect(button("Throw the letter away")).toHaveAttribute("aria-disabled", "true");
  await app.answers({ error: { code: -32602, message: "the letter is too long" } });
  expect(await screen.findByText("The letter was not divided.")).toBeVisible();
  expect(screen.getByText(/A letter is kept for this project/)).toBeVisible();
  await look(app);
  await app.press("Throw the letter away");
  await app.press("Yes, throw it away");
  expect(screen.queryByText(/A letter is kept for this project/)).toBeNull();
  await waitFor(() => expect(letters.kept.size).toBe(0));
});

test("an earlier copy that cannot be removed is said, here and at the next project", async () => {
  const letters = new StandInStore();
  letters.kept.set(ROOT, JSON.stringify({ text: LETTER, division: divided() }));
  letters.older.set(ROOT, "older");
  letters.open = { letter: "older", says: "The file is in use." };
  const app = await page(TWO, { letters });
  expect(await screen.findByText(/^An earlier copy/)).toHaveTextContent(
    "An earlier copy could not be removed from this computer yet. It may be of a letter you threw away. The app tries again. The file is in use.",
  );
  expect(names()).toEqual(FIRST);
  await look(app);
  await act(() => app.rounds.letter.enter("C:\\papers\\two"));
  expect(screen.getByText(/^An earlier copy/)).toHaveTextContent(
    `An earlier copy of another project’s letter could not be removed from this computer yet. It may be of one you threw away. The app tries again. The project is in this folder: ${ROOT} The file is in use.`,
  );
  await look(app);
});

test.each([
  ["a round is open", TWO],
  ["none is", said([])],
])("a letter that could not be removed is not said to be lost, where %s", async (_, json) => {
  const letters = new StandInStore();
  letters.kept.set(ROOT, JSON.stringify({ text: LETTER, division: divided() }));
  const app = await page(json, { letters });
  letters.opens(ROOT, "The file is in use.");
  await app.press("Throw the letter away");
  await app.press("Yes, throw it away");
  expect(await screen.findByText(/^The letter could not be removed/)).toHaveTextContent(
    "The letter could not be removed from this computer yet. The app tries again. If you close it before that is done, the letter may be here again the next time. The file is in use.",
  );
  expect(screen.queryByText(/could not be kept on this computer/)).toBeNull();
  await look(app);
});

test("of a letter that took its place, only that the one before could not be removed is said", async () => {
  const letters = new StandInStore();
  letters.kept.set(ROOT, JSON.stringify({ text: "older", division: divided() }));
  const app = await page(TWO, { letters });
  letters.opens(ROOT, "The file is in use.");
  await app.press("Throw the letter away");
  await app.press("Yes, throw it away");
  await screen.findByText(/^The letter could not be removed/);
  await app.press("Put the journal’s letter in round 2");
  await app.user.click(screen.getByLabelText("The text of the letter"));
  await app.user.paste(LETTER);
  await app.press("Divide this text");
  await app.answers({ result: divided() });
  expect(screen.getByText(/^The letter that was here before/)).toHaveTextContent(
    "The letter that was here before could not be removed from this computer yet. The app tries again. The file is in use.",
  );
  expect(screen.queryByText(/could not be kept on this computer/)).toBeNull();
  expect(screen.queryByText(/^The letter could not be removed/)).toBeNull();
  await look(app);
});

test("that the letter of another project could not be removed is said with the name of its folder", async () => {
  const letters = new StandInStore();
  const elsewhere = "C:\\papers\\two";
  letters.kept.set(elsewhere, JSON.stringify({ text: LETTER, division: divided() }));
  const app = await page(said([]), { letters });
  const { letter: its } = app.rounds;
  await act(() => its.enter(elsewhere));
  letters.opens(elsewhere, "The file is in use.");
  await act(async () => {
    its.discard();
    await its.enter(ROOT);
    await its.keepNow();
  });
  expect(screen.getByText(/^The letter of another project/)).toHaveTextContent(
    `The letter of another project could not be removed from this computer yet. The app tries again. The project is in this folder: ${elsewhere} The file is in use.`,
  );
  await look(app);
});

test("a letter that could not be kept is said to be lost if the app is closed", async () => {
  const letters = new StandInStore();
  letters.kept.set(ROOT, JSON.stringify({ text: LETTER, division: divided() }));
  const { press } = await page(TWO, { letters });
  letters.says = "The disk is full.";
  await press("reviewer-1, point 1.0");
  await press("It is no point");
  const said = await screen.findByText(/could not be kept on this computer/, {}, { timeout: 8000 });
  expect(said).toHaveTextContent("The disk is full.");
}, 20_000);

test("no letter is asked for where no round is open", async () => {
  await page(said([]));
  expect(screen.queryByRole("button", { name: /the journal’s letter/ })).toBeNull();
});

test("everyone can read it, and every word of it can be translated", async () => {
  const hidden = { said: ["12 words in white, on line 3"] };
  const doubts = [{ code: "one-voice", says: "No reviewer is named in it." }];
  const app = await letter({ screened: hidden, doubts });
  await app.press("reviewer-1, point 1.1");
  await app.press("Split it");
  await app.press("Throw the letter away");
  await look(app);
  await app.press("Change its name");
  await app.press(PUT);
  await look(app);
  await app.answers({ error: { code: -32003, message: "it was saved since", data: {} } });
  await look(app);
  await app.ends("respond", TWO, 1);
  await app.press(PUT);
  await app.answers({ result: { file: "a", digest: "1", added: 2, kept: 2 } });
  await app.press("Put the journal’s letter in round 2");
  await app.press("Divide this text");
  await look(app);
});
