import "vscode-jsonrpc/node";
import { act, screen, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, expect, test, vi } from "vitest";
import { i18n } from "../../src/i18n/index.ts";
import type { Writing } from "../../src/write/writing.ts";
import * as build from "../support/build.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import { answered, DRAFT, LETTER, letter, withLetter } from "../support/letter.ts";
import { against, point, ROOT, round, said, unreadable } from "../support/respond.ts";
import { answering, FOUND, NEXT, shown } from "../support/respond-page.tsx";
import { noWriting } from "../support/shell.ts";

const BOTH = "Make the letter and the copy";
const SAVES = "Save, then make the letter and the copy";
const ALONE = "Make the letter";
const DRAFTED = "Make a draft of the letter";
const SENT = "The Word file that the journal received";
const PAPER = `${ROOT}\\build\\manuscript.docx`;
const COPY = `${ROOT}\\build\\marked-up\\manuscript.docx`;
const BUILT = build.said(PAPER, { built: [build.file(PAPER), build.file(COPY, "marked-up")] });
/** The two are asked for with this. */
const WHOLE = { json: true, word: true, submission: true };
const MARKED = { json: true, offline: true, marked_up: true };

type App = Awaited<ReturnType<typeof answering>>;
const button = (name: string) => screen.getByRole("button", { name });
const maybe = (name: string) => screen.queryByRole("button", { name });
const asked = (app: App) => app.runs().at(-1)?.params;
/** All that was asked for since the rounds were read. */
const since = (app: App) =>
  app
    .runs()
    .slice(3)
    .map(({ params: { command, values } }) => [command, values]);
const ending = () => screen.getByRole("region", { name: /^The response letter/ });
const how = (name = "How making the letter goes") => screen.getByRole("region", { name });
const COPYING = "How making the copy goes";
const went = (name?: string) => within(how(name)).getAllByRole("status")[0];

const opens = () => ({ open: vi.fn(async () => {}), show: vi.fn(async () => {}) });
/** The page of a paper whose points are all answered. */
const complete = (given: Parameters<typeof answering>[1] = {}) => answering(answered(), given);

/** A paper's text of which this is not saved. */
const typed = (unsaved: string[], save = async () => true, format = "markdown") => {
  const files = [{ file: "manuscript/main.md", part: "main", format, digest: null, namedBy: null }];
  const paper = {
    ...{ subscribe: () => () => {}, unsaved, save, toUnsaved: vi.fn() },
    ...{ state: { files: { files, leftOut: [] } }, look: async () => {} },
  };
  const writing = noWriting();
  vi.spyOn(writing, "of").mockReturnValue(paper as unknown as ReturnType<Writing["of"]>);
  return writing;
};

afterEach(() => {
  vi.restoreAllMocks();
  return i18n.changeLanguage("en");
});

test("while a point is not ready the page says which, and each leads to it", async () => {
  const first = round(1, {
    reviewers: [{ id: "editor", points: [point("1", { state: "refused" })] }],
  });
  const app = await answering(said([first, round(2)]));
  const open = within(within(ending()).getByRole("list")).getAllByRole("button");
  expect(open.map((one) => one.textContent)).toEqual([
    "Point 1 of editor, round 1: Refused by the checks",
    "Point 1.2 of reviewer-1, round 2: Refused by the checks",
    "Point 1.3 of reviewer-1, round 2: Not answered",
  ]);
  expect(maybe(BOTH)).toBeNull();
  await app.user.click(open[2] as HTMLElement);
  expect(shown()).toHaveAccessibleName("Point 1.3 of reviewer-1");
  expect(within(shown()).getByRole("heading", { level: 3 })).toHaveFocus();
  await app.user.click(open[0] as HTMLElement);
  expect(shown()).toHaveAccessibleName("Point 1 of editor");
  expect(within(shown()).getByRole("heading", { level: 3 })).toHaveFocus();
  // And again, once they have looked further down.
  await app.user.click(within(ending()).getAllByRole("button")[0] as HTMLElement);
  expect(within(shown()).getByRole("heading", { level: 3 })).toHaveFocus();
});

test("a draft can be made meanwhile, which says why it is one, and no paper is built", async () => {
  const documents = opens();
  const app = await answering(said(), { documents });
  await app.press(DRAFTED);
  expect(asked(app)).toEqual({
    ...{ command: "respond", folder: ROOT, values: { json: true, word: true } },
  });
  expect(went()).toHaveTextContent("Running.");
  await app.ends("respond", withLetter(DRAFT, said()));
  expect(went()).toHaveTextContent("The letter is made, and it is not to be sent as it is.");
  expect(how()).toHaveTextContent("Draft, not to be sent: 1 of 4 points is not answered yet.");
  expect(within(how()).getByText("A draft, not to be sent.")).toBeVisible();
  await app.press("Open response-to-reviewers.docx");
  expect(documents.open).toHaveBeenCalledExactlyOnceWith(LETTER);
  await app.press("Show response-to-reviewers.docx in its folder");
  expect(documents.show).toHaveBeenCalledExactlyOnceWith(LETTER);
  expect(since(app)).toEqual([["respond", { json: true, word: true }]]);
});

test("once all is ready one press makes the letter, and then the copy with the changes marked", async () => {
  const documents = opens();
  const app = await complete({ documents });
  expect(maybe(DRAFTED)).toBeNull();
  await app.press(BOTH);
  expect(since(app)).toEqual([["respond", WHOLE]]);
  expect(screen.queryByRole("region", { name: COPYING })).toBeNull();
  await app.ends("respond", withLetter());
  expect(went()).toHaveTextContent("The response letter is made.");
  expect(since(app)).toEqual([
    ["respond", WHOLE],
    ["build", MARKED],
  ]);
  // It is the copy itself that is made, and nothing waits for it.
  expect(ending()).not.toHaveTextContent("The paper is being built.");
  await app.ends("build", BUILT);
  expect(went(COPYING)).toHaveTextContent(/^The paper is built/);
  expect(
    within(ending()).getByRole("heading", { name: "The paper and its marked copy" }),
  ).toBeVisible();
  // Nothing opens by itself.
  expect(documents.open).not.toHaveBeenCalled();
  // The two have one name.
  await app.press("Open build\\manuscript.docx");
  await app.press("Open marked-up\\manuscript.docx");
  expect(documents.open.mock.calls).toEqual([[PAPER], [COPY]]);
  expect(button("Open response-to-reviewers.docx")).toBeVisible();
});

test("the changes can be shown in colour", async () => {
  const app = await complete();
  await app.user.click(screen.getByRole("switch", { name: "Show the changes in colour" }));
  await app.press(BOTH);
  await app.ends("respond", withLetter());
  expect(asked(app)?.values).toEqual({ ...MARKED, highlight: true });
});

test("where the round has no Word file of what was sent the person can give it, or have the letter alone", async () => {
  const app = await answering(answered(null), { file: async () => "D:\\sent\\論文.docx" });
  await app.press(BOTH);
  await app.ends("respond", withLetter());
  expect(since(app)).toEqual([["respond", WHOLE]]);
  expect(ending()).toHaveTextContent("No copy was made: the Word file that was sent is not known.");
  const field = screen.getByLabelText(SENT);
  await app.user.type(field, "sent.docx");
  await app.press(BOTH);
  expect(field).toHaveFocus();
  expect(field).toBeInvalid();
  expect(since(app)).toHaveLength(1);
  await app.user.clear(field);
  await app.press(new RegExp(`${SENT}`));
  expect(field).toHaveValue("D:\\sent\\論文.docx");
  await app.press(BOTH);
  await app.ends("respond", withLetter());
  expect(asked(app)?.values).toEqual({ ...MARKED, since: "D:\\sent\\論文.docx" });
});

test("a round that has the Word file asks for none", async () => {
  await complete();
  expect(screen.queryByLabelText(SENT)).toBeNull();
});

test("of a paper in LaTeX the letter is made alone, and the page says so before", async () => {
  const app = await complete({ writing: typed([], async () => true, "latex") });
  expect(ending()).toHaveTextContent(
    "The engine makes no copy with the changes marked of a paper in LaTeX.",
  );
  expect(screen.queryByRole("switch", { name: "Show the changes in colour" })).toBeNull();
  expect(screen.queryByLabelText(SENT)).toBeNull();
  await app.press(ALONE);
  await app.ends("respond", withLetter());
  expect(went()).toHaveTextContent("The response letter is made.");
  expect(since(app)).toEqual([["respond", WHOLE]]);
});

test("where the engine writes no letter the page says why, with what was found, and builds nothing", async () => {
  const app = await complete();
  await app.press(BOTH);
  const why = "a document that is sent may not hold what is found below";
  const findings = [against("author-named", "the letter names an author")];
  await app.ends("respond", withLetter(letter({ written: false, why, findings })), 1);
  expect(went()).toHaveTextContent("There is no letter from this, so no copy was made either.");
  expect(how()).toHaveTextContent(why);
  expect(
    within(how()).getByRole("list", { name: "What was found in the letter" }),
  ).toHaveTextContent("the letter names an author");
  expect(maybe("Open response-to-reviewers.docx")).toBeNull();
  expect(since(app)).toHaveLength(1);
});

test("the works that the letter cites and the project lacks are named, and so are the copies of a letter that was changed", async () => {
  const documents = opens();
  const app = await complete({ documents });
  await app.press(BOTH);
  const copy = build.kept(`${ROOT}\\build`, { importable: false });
  await app.ends("respond", withLetter(letter({ unknown: ["doe2020", "山田2021"], kept: [copy] })));
  expect(within(how()).getByRole("list", { name: /^These works/ })).toHaveTextContent(
    "doe2020山田2021",
  );
  await app.press("Open manuscript.edited-2026-12-26.docx");
  expect(documents.open).toHaveBeenCalledExactlyOnceWith(copy.copy);
});

test("text that is not saved is saved first, and where it cannot be, nothing is made", async () => {
  const save = vi.fn(async () => false);
  const app = await complete({ writing: typed(["manuscript/main.md"], save) });
  expect(maybe(BOTH)).toBeNull();
  await app.press(SAVES);
  expect(save).toHaveBeenCalledOnce();
  expect(within(ending()).getByRole("alert")).toHaveTextContent(
    /^Not all of the text could be saved/,
  );
  expect(since(app)).toEqual([]);
  save.mockResolvedValue(true);
  await app.press(SAVES);
  expect(since(app)).toEqual([["respond", WHOLE]]);
  expect(within(ending()).queryByRole("alert")).toBeNull();
});

test("where the paper is built and its copy is not, the page says just that", async () => {
  const app = await complete();
  await app.press(BOTH);
  await app.ends("respond", withLetter());
  const why = "no marked-up copy: the document that was sent cannot be read";
  await app.ends(
    "build",
    build.held(PAPER, "stopped", why, { error: { code: "marked-up", says: why, instead: [] } }),
    1,
  );
  expect(went(COPYING)).toHaveTextContent(
    "The paper is built, but there is no copy with its changes marked. Why is said below.",
  );
  expect(
    within(how(COPYING)).getByRole("list", { name: "Why there is no copy" }),
  ).toHaveTextContent(why);
});

test("where the checks refuse the paper, a draft of it still has its copy", async () => {
  const app = await complete();
  await app.press(BOTH);
  await app.ends("respond", withLetter());
  await app.ends("build", build.REFUSED, 1);
  await app.press("Build a draft all the same");
  expect(asked(app)).toMatchObject({ command: "build", values: { ...MARKED, skip_checks: true } });
  // The letter is there all the same.
  expect(button("Open response-to-reviewers.docx")).toBeVisible();
});

test("a draft of the paper is built of text that was saved first, and of none that cannot be", async () => {
  const save = vi.fn(async () => true);
  const app = await complete({ writing: typed(["manuscript/main.md"], save) });
  await app.press(SAVES);
  await app.ends("respond", withLetter());
  await app.ends("build", build.REFUSED, 1);
  expect(save).toHaveBeenCalledOnce();
  save.mockResolvedValue(false);
  await app.press("Build a draft all the same");
  expect(save).toHaveBeenCalledTimes(2);
  expect(since(app)).toHaveLength(2);
  // The letter was made, so it is not said that nothing was.
  expect(within(ending()).getByRole("alert")).toHaveTextContent(
    /^Not all of the text could be saved, so the paper was not built. The letter is still there./,
  );
  expect(button("Open response-to-reviewers.docx")).toBeVisible();
  save.mockResolvedValue(true);
  await app.press("Build a draft all the same");
  expect(save).toHaveBeenCalledTimes(3);
  expect(asked(app)).toMatchObject({ command: "build", values: { ...MARKED, skip_checks: true } });
  expect(within(ending()).queryByRole("alert")).toBeNull();
});

test("the letter and its copy are of one text: what is typed meanwhile waits for the next time", async () => {
  const unsaved: string[] = [];
  const save = vi.fn(async () => true);
  const app = await complete({ writing: typed(unsaved, save) });
  await app.press(BOTH);
  unsaved.push("manuscript/main.md");
  await app.ends("respond", withLetter());
  expect(asked(app)?.values).toEqual(MARKED);
  expect(save).toHaveBeenCalledOnce();
  await app.ends("build", BUILT);
  // And the page says that there is some.
  expect(ending()).toHaveTextContent("There is text you typed and have not saved.");
  expect(button(SAVES)).toBeVisible();
});

test("a paper that is not to be sent is said not to be, also where it has no copy", async () => {
  const app = await complete();
  await app.press(BOTH);
  await app.ends("respond", withLetter());
  const checks = "2 check(s) were failing, so this is named UNCHECKED.";
  const why = "no marked-up copy: the document that was sent cannot be read";
  const reasons = [
    { code: "unchecked", says: checks },
    { code: "stopped", says: why },
  ];
  const error = { code: "marked-up", says: why, instead: [] };
  await app.ends("build", build.held(PAPER, "", "", { not_sendable: reasons, error }), 1);
  expect(went(COPYING)).toHaveTextContent(
    "The paper is built, and the engine says not to send it as it is. Why is said below.",
  );
  const list = within(how(COPYING)).getByRole("list", { name: "Why it is not to be sent" });
  expect(
    within(list)
      .getAllByRole("listitem")
      .map((one) => one.textContent),
  ).toEqual([checks, why]);
  expect(within(how(COPYING)).queryByRole("list", { name: "Why there is no copy" })).toBeNull();
});

test("a round whose file has not the form of one lets no letter be made, and is named", async () => {
  await answering(said([round(1), unreadable(2)]));
  expect(ending()).toHaveTextContent(
    "No letter can be made while the file of a round does not have the form of one: revision/round-2.yaml",
  );
  expect(maybe(DRAFTED)).toBeNull();
  expect(maybe(BOTH)).toBeNull();
});

test("where all is answered and a round itself is refused, the page says that it is the round", async () => {
  const [only] = answered().rounds as object[];
  await answering(
    said([{ ...only, findings: [against("sent-copy-missing", "there is no copy")] }]),
  );
  expect(within(ending()).queryByRole("list")).toBeNull();
  expect(ending()).toHaveTextContent(
    "Every point is answered, but the checks refuse something of a round itself.",
  );
  expect(button(DRAFTED)).toBeVisible();
});

test("a round with no point has no letter", async () => {
  await answering(said([round(1, { reviewers: [] })]));
  expect(screen.queryByRole("region", { name: /^The response letter/ })).toBeNull();
});

test("a letter that was cut short is not said to be whole", async () => {
  const app = await complete();
  await app.press(BOTH);
  await app.press("Stop");
  await app.fails(-32800, "cancelled");
  expect(how()).toHaveTextContent(
    "The letter that is there can be the one of before, or half of this one.",
  );
  expect(maybe("Open response-to-reviewers.docx")).toBeNull();
  expect(since(app)).toHaveLength(1);
});

test("a letter that was stopped while it waited is not said to be half written", async () => {
  const app = await complete();
  await app.press(BOTH);
  await app.waits();
  await app.press("Stop");
  await app.fails(-32800, "cancelled");
  expect(went()).toHaveTextContent("You stopped it before it started. Nothing was run.");
  expect(how()).not.toHaveTextContent("half of this one");
  expect(since(app)).toHaveLength(1);
});

test("the copy can be stopped, and the letter is still there", async () => {
  const app = await complete();
  await app.press(BOTH);
  await app.ends("respond", withLetter());
  await app.press("Stop");
  await app.fails(-32800, "cancelled");
  expect(went(COPYING)).toHaveTextContent("You stopped it.");
  expect(maybe("Open marked-up\\manuscript.docx")).toBeNull();
  expect(button("Open response-to-reviewers.docx")).toBeVisible();
});

test("what the app cannot read of a letter is not taken for one, and what was printed is shown", async () => {
  const app = await complete();
  await app.press(BOTH);
  await app.prints("wrote build/response-to-reviewers.docx\n");
  await app.ends("respond", answered());
  expect(went()).toHaveTextContent(
    /^The command ended, and the app cannot read what the engine says/,
  );
  expect(how()).toHaveTextContent("wrote build/response-to-reviewers.docx");
  expect(since(app)).toHaveLength(1);
});

test("one press at a time: neither the letter nor a round is asked for while the engine makes one", async () => {
  const app = await complete();
  await app.press("Open another round");
  await app.press(BOTH);
  await app.press(BOTH);
  expect(button(BOTH)).toHaveAttribute("aria-disabled", "true");
  expect(button("Open the round")).toHaveAttribute("aria-disabled", "true");
  // How it goes is said of the letter alone.
  expect(
    screen.queryByRole("region", { name: "How opening the round goes" })?.textContent ?? "",
  ).toBe("");
  await app.ends("respond", withLetter());
  expect(button(BOTH)).toHaveAttribute("aria-disabled", "true");
  await app.press(BOTH);
  expect(since(app)).toHaveLength(2);
  await app.ends("build", BUILT);
  expect(button(BOTH)).not.toHaveAttribute("aria-disabled", "true");
});

test("while the paper is built on its own page the letter waits, and the page says for what", async () => {
  const app = await complete();
  await app.press("Back to the project");
  await app.press("Build the paper");
  await app.press("Build it");
  await app.press("Back to the project");
  await app.press("Answer the reviewers");
  const says = "The paper is being built. The letter can be made once that is done.";
  expect(ending()).toHaveTextContent(says);
  expect(button(BOTH)).toHaveAttribute("aria-disabled", "true");
  // That one makes no copy, and is not shown as one.
  expect(screen.queryByRole("region", { name: COPYING })).toBeNull();
  await app.ends("build", build.said(PAPER));
  expect(ending()).not.toHaveTextContent(says);
  expect(screen.queryByRole("region", { name: COPYING })).toBeNull();
});

test("a letter that was made is still there to be opened for who comes back", async () => {
  const documents = opens();
  const app = await complete({ documents });
  await app.press(BOTH);
  await app.ends("respond", withLetter());
  await app.ends("build", BUILT);
  await app.press("Back to the project");
  await app.press("Answer the reviewers");
  await app.press("Open response-to-reviewers.docx");
  await app.press("Open marked-up\\manuscript.docx");
  expect(documents.open.mock.calls).toEqual([[LETTER], [COPY]]);
  await app.ends("respond", answered());
  // The paper is then built by itself, and what comes of that is no copy.
  await app.press("Back to the project");
  await app.press("Build the paper");
  await app.press("Build it");
  await app.ends("build", build.said(PAPER));
  await app.press("Back to the project");
  await app.press("Answer the reviewers");
  expect(button("Open response-to-reviewers.docx")).toBeVisible();
  expect(screen.queryByRole("region", { name: COPYING })).toBeNull();
});

test("a letter of another project is not shown, nor its copy", async () => {
  const app = await complete();
  await app.press(BOTH);
  await app.ends("respond", withLetter());
  await app.ends("build", BUILT);
  await app.press("Back to the project");
  await app.press("Open another project");
  const other = `${ROOT}-2`;
  const field = screen.getByLabelText(/^The project’s folder/);
  await app.user.clear(field);
  await app.user.type(field, other);
  await app.press("Open the project");
  await app.ends("next", { ...NEXT, root: other });
  await app.ends("check", FOUND);
  await app.press("Answer the reviewers");
  await app.ends("respond", answered());
  expect(button(BOTH)).toBeVisible();
  expect(screen.queryByRole("region", { name: "How making the letter goes" })).toBeNull();
  expect(screen.queryByRole("region", { name: COPYING })).toBeNull();
});

test("what was made before is not shown as of this time", async () => {
  const app = await complete();
  await app.press(BOTH);
  await app.ends("respond", withLetter());
  await app.ends("build", BUILT);
  await app.press(BOTH);
  expect(screen.queryByRole("region", { name: COPYING })).toBeNull();
  await app.ends("respond", withLetter(letter({ written: false, why: "no" })), 1);
  expect(screen.queryByRole("region", { name: COPYING })).toBeNull();
});

test("everyone can read it, and every word of it can be translated", async () => {
  const look = async (app: App) => {
    await act(() => i18n.changeLanguage("en"));
    const { violations } = await axe.run(app.view.container);
    expect(violations).toEqual([]);
    await act(() => i18n.changeLanguage(INVENTED));
    expect(notTranslated(app.view.container)).toEqual([]);
    await act(() => i18n.changeLanguage("en"));
  };
  const app = await answering(answered(null));
  await look(app);
  await app.press(BOTH);
  await app.ends("respond", withLetter(letter({ unknown: ["doe2020"], kept: [build.kept(ROOT)] })));
  await look(app);
  app.view.unmount();
  const open = await answering(said());
  await open.press(DRAFTED);
  await open.ends("respond", withLetter(DRAFT, said()));
  await look(open);
});
