import "vscode-jsonrpc/node";
import { act, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, expect, test, vi } from "vitest";
import type { Drag } from "../../src/dropped/landing.ts";
import { i18n } from "../../src/i18n/index.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import {
  ABLE,
  ADDED,
  DASH,
  DIGIT,
  exitOf,
  FILE,
  MOVED,
  NAME,
  NEVER,
  PROVENANCE,
  refused,
  report,
  WORDS,
} from "../support/proof.ts";
import { ready } from "../support/respond-page.tsx";
import { CAPABLE, PACK, said } from "../support/send.ts";

type Said = ReturnType<typeof report> | ReturnType<typeof refused>;
type Given = Parameters<typeof ready>[0];
const SECOND = "C:\\Downloads\\second.xml";

/** The app at the page "Send it", with a window that things are dropped on. */
async function sending(given: Given = {}) {
  let tell: (drag: Drag) => void = () => {};
  const app = await ready({
    document: ABLE,
    drops: (on) => {
      tell = on;
    },
    ...given,
  });
  await app.press("Send it");
  const drags = (drag: Drag) => act(async () => tell(drag));
  const drops = (...paths: string[]) =>
    drags({
      kind: "dropped",
      things: paths.map((path) => ({ path, folder: !/\.\w+$/.test(path) })),
    });
  /** What was asked of the proof. */
  const asked = () =>
    app
      .runs()
      .filter(({ params }) => params.command === "proof")
      .map(({ params }) => params.values);
  const says = (json: Said) => app.ends("proof", json, exitOf(json));
  return { ...app, drags, drops, asked, tells: says };
}
const line = () => screen.getByRole("region", { name: "The proof" });
const stands = () => within(line()).getAllByRole("status")[0] as HTMLElement;
const button = (name: string) => within(line()).getByRole("button", { name });
const field = (name = "The publisher’s proof") => within(line()).getByRole("textbox", { name });
const turn = (name: RegExp) => within(line()).getByRole("switch", { name });
const list = (name: string | RegExp) => within(line()).getByRole("list", { name });
const items = (name: string | RegExp) =>
  [...list(name).children].map((one) => one.textContent ?? "");

afterEach(() => {
  vi.restoreAllMocks();
  return i18n.changeLanguage("en");
});

test("the line says what a proof is for, and nothing is asked before the person gives one", async () => {
  const { asked } = await sending();
  const lines = screen.getByRole("list", { name: /^What there is to do/ });
  expect([...lines.children].at(-1)).toContainElement(line());
  expect(stands()).toHaveTextContent(/^Not known When the publisher sends the paper set in type/);
  expect(
    within(line()).getByText(/^The engine reads the proof on this computer/),
  ).toHaveTextContent(/The app sends nothing\./);
  expect(asked()).toEqual([]);
});

test("an engine that cannot compare a proof has no such line, and a PDF is a paper to audit", async () => {
  const { drops } = await sending({ document: CAPABLE });
  expect(screen.queryByRole("heading", { name: "The proof" })).toBeNull();
  await drops(FILE);
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Audit a paper");
});

test("a proof that is dropped is compared at once, and the person is led to its line", async () => {
  const { drops, drags, asked, tells } = await sending();
  await drags({ kind: "over" });
  expect(
    screen.getByText("Drop the publisher’s proof here. It stays on this computer."),
  ).toBeVisible();
  await drops(FILE);
  await waitFor(() => expect(asked()).toEqual([{ proof: FILE, json: true }]));
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Send it");
  expect(screen.getByRole("heading", { name: "The proof" })).toHaveFocus();
  expect(field()).toHaveValue(FILE);
  expect(stands()).toHaveTextContent(/^Being compared/);
  await tells(report(DIGIT));
  expect(stands()).toHaveTextContent(
    "To ask for The comparison found 1 thing to ask the production office for.",
  );
});

test("what cannot be a proof is not compared, and the page says what is", async () => {
  const { drops, asked } = await sending();
  const unknown =
    /^The app cannot tell what to do with that\. On this page, drop the publisher’s proof/;
  for (const paths of [["C:\\a.docx"], [FILE, SECOND], ["C:\\t.csv"]]) {
    await drops(...paths);
    expect(screen.getByRole("alert")).toHaveTextContent(unknown);
  }
  expect(asked()).toEqual([]);
  expect(field()).toHaveValue("");
});

test("a folder that is dropped there is opened as a project, as on any page", async () => {
  const { drops } = await sending();
  await drops("D:\\two");
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Your project");
  await drops(FILE);
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Audit a paper");
});

test("a file is chosen or typed, and is compared on a press", async () => {
  const { user, asked, sent } = await sending({ file: async () => FILE });
  await user.click(button("Choose a file: The publisher’s proof"));
  await waitFor(() => expect(field()).toHaveValue(FILE));
  expect(asked()).toEqual([]);
  await user.click(button("Compare the proof"));
  await waitFor(() => expect(asked()).toEqual([{ proof: FILE, json: true }]));
  // It has one at a time, and goes on with that.
  await user.click(button("Compare the proof"));
  expect(asked()).toHaveLength(1);
  expect(sent().filter(({ method }) => method === "$/cancelRequest")).toEqual([]);
});

test("a path that is not there or not whole is said at its field, and nothing is asked", async () => {
  const { user, asked } = await sending();
  expect(field()).toBeValid();
  await user.click(button("Compare the proof"));
  expect(field()).toBeInvalid();
  expect(field()).toHaveFocus();
  expect(line()).toHaveTextContent("This is needed.");
  await user.type(field(), "proof.pdf");
  expect(field()).toBeValid();
  await user.click(button("Compare the proof"));
  expect(line()).toHaveTextContent(/This needs the whole path/);
  await user.clear(field());
  await user.type(field(), FILE);
  await user.click(turn(/^Compare it with another file/));
  await user.click(button("Compare the proof"));
  expect(field("The document that was sent")).toHaveFocus();
  expect(field("The document that was sent")).toBeInvalid();
  expect(field()).toBeValid();
  expect(asked()).toEqual([]);
});

test("another document and the supplement are given as the person says", async () => {
  const { user, asked } = await sending();
  await user.type(field(), FILE);
  await user.click(turn(/^Compare it with another file/));
  await user.type(field("The document that was sent"), "C:\\sent.docx");
  await user.click(turn(/^It is the proof of the supplement/));
  await user.click(button("Compare the proof"));
  await waitFor(() =>
    expect(asked()).toEqual([
      { proof: FILE, against: "C:\\sent.docx", supplementary: true, json: true },
    ]),
  );
});

test("what to ask for comes first, in the engine's words, then the rest of what differs", async () => {
  const { drops, tells } = await sending();
  await drops(FILE);
  await tells(report(DIGIT, WORDS, NAME, DASH, MOVED, ADDED));
  expect(stands()).toHaveTextContent(/^To ask for The comparison found 2 things/);
  expect(items("To ask of the production office")).toEqual([
    `${DIGIT.ask}In your project, it comes from results/main.json, age.mean`,
    `${NAME.ask}not in the proof`,
  ]);
  const ask = within(list("To ask of the production office")).getByText(DIGIT.ask as string);
  expect(ask).toHaveAttribute("data-from", "engine");
  expect(items("Words that were changed")).toEqual([
    "Page 2  words, the MethodsYou sent: We used a modelThe proof prints: A model was used",
  ]);
  const words = within(list("Words that were changed"));
  expect(words.getByText(WORDS.sent)).toHaveAttribute("data-from", "person");
  expect(words.getByText(WORDS.printed)).toHaveAttribute("data-from", "outside");
  // What is only told is folded away, with how many there are.
  for (const says of [
    "1 place where the same value is set in another way",
    "1 part that is printed elsewhere",
    "1 text that is not in your document",
    "1 line left out of the comparison, as what every page repeats",
  ]) {
    expect(within(line()).getByText(says).closest("details")).not.toHaveAttribute("open");
  }
  const heads = within(line()).getAllByRole("heading", { level: 3 });
  expect(heads.map((one) => one.textContent)).toEqual([
    "To ask of the production office",
    "Words that were changed",
    "What was not compared",
  ]);
});

test("what it was compared with is there, and how much of it was found", async () => {
  const { drops, tells } = await sending();
  await drops(FILE);
  await tells(report());
  expect(line()).toHaveTextContent("The proof: 校正.pdf");
  expect(line()).toHaveTextContent(`Compared with: ${PACK}\\manuscript.docx`);
  expect(within(line()).getByText(PROVENANCE)).toBeVisible();
  expect(line()).toHaveTextContent(
    "Of the 4,900 words and numbers of that document, the proof prints 4,812 in their place. The proof has 9 pages. It was read with pdftotext",
  );
});

test("where nothing is found, what was not compared is there all the same", async () => {
  const { drops, tells } = await sending();
  await drops(FILE);
  await tells({ ...report(DASH), taken_out: [], pages: 0 });
  expect(stands()).toHaveTextContent(
    /^Nothing found The comparison found nothing to ask for\. It does not read everything/,
  );
  expect(line()).toHaveTextContent("The comparison found no number, unit, citation");
  expect(items("What was not compared")).toEqual(["Figure 1: a picture", NEVER]);
  expect(within(line()).getByText(NEVER)).toBeVisible();
  expect(within(line()).queryByRole("button", { name: "Copy this list" })).toBeNull();
  expect(line()).not.toHaveTextContent(/The proof has/);
  expect(screen.queryByText(/as what every page repeats/)).toBeNull();
  expect(screen.queryByRole("heading", { name: "Words that were changed" })).toBeNull();
});

test("changed words alone are to read, and are not called nothing", async () => {
  const { drops, tells } = await sending();
  await drops(FILE);
  await tells(report(WORDS));
  expect(stands()).toHaveTextContent(
    /^To read The comparison found nothing to ask for, and 1 place where words were changed\.$/,
  );
});

test("the list is copied as it is to be sent, or the page says that it was not", async () => {
  const { user, drops, tells } = await sending();
  const write = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
  await drops(FILE);
  await tells(report(DIGIT, WORDS, NAME));
  await user.click(button("Copy this list"));
  expect(write).toHaveBeenCalledWith(`1. ${DIGIT.ask}\n2. ${NAME.ask}`);
  expect(within(line()).getByText("Copied.")).toBeVisible();
  write.mockRejectedValue(new Error("no"));
  await user.click(button("Copy this list"));
  expect(within(line()).getByText(/^It could not be copied\./)).toBeVisible();
});

test("why there is no comparison is said, and what to do where nothing was sent from here", async () => {
  const { drops, tells } = await sending();
  await drops(FILE);
  await tells(refused("unreadable", "the proof holds no text"));
  expect(stands()).toHaveTextContent(/^Not compared There is no comparison\. Why is said below\./);
  expect(within(line()).getByText("the proof holds no text")).toBeVisible();
  expect(line()).not.toHaveTextContent(/turn on “Compare it with another file/);
  await drops(FILE);
  await tells(refused("not-sent", "no paper in the pack"));
  expect(line()).toHaveTextContent(
    /turn on “Compare it with another file than the one in the pack”/,
  );
  expect(turn(/^Compare it with another file than the one in the pack/)).toBeVisible();
});

test("an answer that cannot be read whole is not shown in part", async () => {
  const { drops, ends } = await sending();
  await drops(FILE);
  await ends("proof", { ...report(DIGIT, NAME), corrections: 3 }, 1);
  expect(stands()).toHaveTextContent(/^Not known The app cannot read what the engine said/);
  expect(line()).not.toHaveTextContent(DIGIT.ask as string);
  expect(line()).toHaveTextContent(/Nothing of it is shown, since a correction could be missing/);
  expect(screen.queryByRole("heading", { name: "What was not compared" })).toBeNull();
});

test("one that is stopped says so, and nothing of the one before is left beside it", async () => {
  const { user, drops, tells, fails } = await sending();
  await drops(FILE);
  await tells(report(DIGIT));
  await drops(SECOND);
  expect(line()).not.toHaveTextContent(DIGIT.ask as string);
  expect(line()).toHaveTextContent("The proof: second.xml");
  await user.click(button("Stop"));
  await fails(-32_800, "stopped");
  expect(stands()).toHaveTextContent(/^Not compared/);
  expect(line()).not.toHaveTextContent(DIGIT.ask as string);
});

test("what is typed after a comparison is not what the comparison is said to be of", async () => {
  const { user, drops, tells } = await sending();
  await drops(FILE);
  await tells(report(DIGIT));
  const other = /This is not what is filled in above/;
  expect(line()).not.toHaveTextContent(other);
  await user.clear(field());
  await user.type(field(), SECOND);
  expect(line()).toHaveTextContent("The proof: 校正.pdf");
  expect(line()).toHaveTextContent(other);
  expect(list("To ask of the production office")).toBeVisible();
  await user.click(button("Compare the proof"));
  await tells(report());
  expect(line()).toHaveTextContent("The proof: second.xml");
  expect(line()).not.toHaveTextContent(other);
});

test("a comparison from before a change says so, until it is made again", async () => {
  const { user, drops, tells, changes } = await sending();
  const old = /^The project or its pack has changed since this was compared/;
  await drops(FILE);
  await tells(report(DIGIT));
  expect(screen.queryByText(old)).toBeNull();
  await changes();
  expect(within(line()).getByText(old)).toBeVisible();
  // What it found is still there to work from.
  expect(list("To ask of the production office")).toBeVisible();
  await user.click(button("Compare the proof"));
  await waitFor(() => expect(screen.queryByText(old)).toBeNull());
});

test("a comparison from before the pack was made again says so, though the folder says nothing of it", async () => {
  const { press, drops, tells, runs, says, ends } = await sending();
  await drops(FILE);
  await tells(report());
  await press("Make the pack");
  await waitFor(() => expect(runs().at(-1)?.params.command).toBe("submit"));
  const { id } = runs().at(-1) as { id: number };
  await says({ method: "job/step", params: { id, step: "pack", done: 0, total: 0 } });
  await ends("submit", said());
  expect(line()).toHaveTextContent(/The project or its pack has changed since this was compared/);
});

test("where the project is not watched, the page does not say that it is as things are now", async () => {
  const { drops, tells } = await sending({ unwatched: true });
  await drops(FILE);
  await tells(report(DIGIT));
  expect(line()).toHaveTextContent(/The app does not hear of every change to this project/);
});

test("what was found is there when the person comes back, and a drop elsewhere is not for it", async () => {
  const { press, drops, tells, asked } = await sending();
  await drops(FILE);
  await tells(report(DIGIT));
  await press("Back to the project");
  // Nobody is led there who was there. A screen reader would begin to say where they were led.
  const led: (string | null)[] = [];
  const hears = ({ target }: FocusEvent) => led.push((target as HTMLElement).textContent);
  document.addEventListener("focusin", hears);
  await press("Send it");
  document.removeEventListener("focusin", hears);
  expect(list("To ask of the production office")).toBeVisible();
  expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
  expect(led).not.toContain("The proof");
  expect(asked()).toHaveLength(1);
  await press("Back to the project");
  await drops(FILE);
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Audit a paper");
  expect(asked()).toHaveLength(1);
});

test("nothing stands in the way of a person who cannot see or point", async () => {
  const { user, view, drops, tells } = await sending();
  await user.click(turn(/^Compare it with another file/));
  await user.click(turn(/^Compare it with another file/));
  await drops(FILE);
  await tells(report(DIGIT, WORDS, NAME, DASH, MOVED, ADDED));
  const { violations } = await axe.run(view.container, {
    rules: { "color-contrast": { enabled: false } },
  });
  expect(violations).toEqual([]);
});

test("every word of the line is translated", async () => {
  const { user, view, drops, tells } = await sending();
  await user.click(turn(/^Compare it with another file/));
  await user.click(turn(/^Compare it with another file/));
  await drops(FILE);
  await tells(report(DIGIT, WORDS, NAME, DASH, MOVED, ADDED));
  await act(async () => void (await i18n.changeLanguage(INVENTED)));
  expect(notTranslated(view.container)).toEqual([]);
});
