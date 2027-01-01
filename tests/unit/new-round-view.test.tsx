import "vscode-jsonrpc/node";
import { act, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, expect, test, vi } from "vitest";
import { i18n } from "../../src/i18n/index.ts";
import type { Paper } from "../../src/write/paper.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import { ROOT, round, said, unreadable } from "../support/respond.ts";
import { answering, shown, status } from "../support/respond-page.tsx";
import { noWriting } from "../support/shell.ts";

const SENT = "D:\\sent\\論文";
const YES = /^Yes, neither has changed/;
const NO = /^No, or I am not sure\. I have a copy of the whole project/;
const FILE = /^No, or I am not sure\. I have the file/;
const DOCUMENT = "The file that the journal received";
const SUPPLEMENT = "Its supplement, if that was a file of its own";
const WHERE = "The folder of the project as it was sent";

type App = Awaited<ReturnType<typeof answering>>;
const radio = (name: RegExp) => screen.getByRole("radio", { name });
const button = (name: string) => screen.getByRole("button", { name });
/** What the engine was asked for last. */
const asked = (app: App) => app.runs().at(-1)?.params;
/** How the command goes that the person runs. */
const how = (name = "How opening the round goes") => screen.getByRole("region", { name });
const KEEPING = "How keeping the text goes";
const went = (name?: string) => within(how(name)).getByRole("status");
const isHeld = (name: string) => button(name).getAttribute("aria-disabled") === "true";

/** The page of a project with no round, with the first of them on its way. */
async function opening() {
  const app = await answering(said([]));
  await app.user.click(radio(YES));
  await app.press("Open the round");
  return app;
}

/** A round with no copy of what was sent, as one of an older version. */
const bare = (number: number) =>
  round(number, {
    sent: { folder: `revision/round-${number}/submitted`, kept: false, document: null, files: [] },
  });

afterEach(() => {
  vi.restoreAllMocks();
  return i18n.changeLanguage("en");
});

test("with no round yet the page asks whether the project is as it was sent, and opens the round", async () => {
  const app = await answering(said([]));
  expect(screen.getByText(/^There is no round of review in this project yet/)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Open another round" })).toBeNull();
  // Nothing is taken for granted.
  for (const one of screen.getAllByRole("radio")) expect(one).not.toBeChecked();
  expect(screen.queryByLabelText(WHERE)).toBeNull();
  await app.user.click(radio(YES));
  expect(screen.queryByLabelText(WHERE)).toBeNull();
  await app.press("Open the round");
  expect(asked(app)).toEqual({
    ...{ command: "respond", folder: ROOT, values: { json: true, open: true } },
  });
  expect(went()).toHaveTextContent("Running.");
  await app.prints("opened revision/round-1.yaml");
  await app.prints('{"schema": "a"}', "stdout");
  await app.ends("respond", said([round()]));
  expect(went()).toHaveTextContent(/^Round 1 is open\./);
  expect(screen.getByText("opened revision/round-1.yaml")).toHaveAttribute("data-from", "engine");
  // The round is on the page at once, and what asked for it is gone, so nothing opens another.
  expect(shown()).toHaveAccessibleName("Point 1.2 of reviewer-1");
  expect(screen.queryByRole("button", { name: "Open the round" })).toBeNull();
  expect(screen.queryByText(/^There is no round of review/)).toBeNull();
  // The button that was pressed went with it, and the focus is not lost.
  expect(how()).toHaveFocus();
});

test("a project that has changed since gives the folder of what was sent", async () => {
  const app = await answering(said([]), { folder: async () => SENT });
  await app.user.click(radio(NO));
  await app.press(`Choose a folder: ${WHERE}`);
  expect(screen.getByLabelText(WHERE)).toHaveValue(SENT);
  await app.press("Open the round");
  expect(asked(app)?.values).toEqual({ json: true, open: true, sent: [SENT] });
});

test("where the project has changed the file that was sent stands for it", async () => {
  const app = await answering(said([]), { file: async () => "D:\\sent\\論文.docx" });
  await app.user.click(radio(FILE));
  expect(screen.queryByLabelText(WHERE)).toBeNull();
  await app.press(`Choose a file: ${DOCUMENT}`);
  expect(screen.getByLabelText(DOCUMENT)).toHaveValue("D:\\sent\\論文.docx");
  await app.press("Open the round");
  const sent = ["D:\\sent\\論文.docx"];
  expect(asked(app)?.values).toEqual({ json: true, open: true, sent });
  const files = ["論文.docx"];
  const copy = { folder: "revision/round-1/submitted", kept: true, document: null, files };
  await app.ends("respond", said([round(1, { sent: copy })]));
  expect(screen.getByText("論文.docx")).toHaveAttribute("data-from", "person");
});

test("with its supplement where that was a file of its own, which can be left empty", async () => {
  const app = await answering(said([]));
  const before = app.runs().length;
  await app.user.click(radio(FILE));
  await app.press("Open the round");
  expect(screen.getByLabelText(DOCUMENT)).toHaveFocus();
  expect(screen.getAllByText("This is needed.")).toHaveLength(1);
  await app.user.type(screen.getByLabelText(DOCUMENT), "D:\\paper.tex");
  await app.user.type(screen.getByLabelText(SUPPLEMENT), "supplement.docx");
  await app.press("Open the round");
  // The one that is wrong takes the focus.
  expect(screen.getByLabelText(SUPPLEMENT)).toHaveFocus();
  expect(app.runs()).toHaveLength(before);
  await app.user.clear(screen.getByLabelText(SUPPLEMENT));
  await app.user.type(screen.getByLabelText(SUPPLEMENT), '"D:\\supplement.docx"');
  await app.press("Open the round");
  const sent = ["D:\\paper.tex", "D:\\supplement.docx"];
  expect(asked(app)?.values).toEqual({ json: true, open: true, sent });
});

test("a folder that was given is not used where the person then says that nothing changed", async () => {
  const app = await answering(said([]));
  await app.user.click(radio(NO));
  await app.user.type(screen.getByLabelText(WHERE), SENT);
  await app.user.click(radio(YES));
  await app.press("Open the round");
  expect(asked(app)?.values).toEqual({ json: true, open: true });
});

test("nothing is run before the person has said which it is, and where the folder is", async () => {
  const app = await answering(said([]));
  const before = app.runs().length;
  await app.press("Open the round");
  expect(screen.getByRole("radiogroup")).toHaveAccessibleDescription(/Say which it is\./);
  expect(radio(YES)).toHaveFocus();
  await app.user.click(radio(NO));
  expect(screen.queryByText("Say which it is.")).toBeNull();
  // Said once it is asked for, and not while the person has yet to come to it.
  expect(screen.queryByText("This is needed.")).toBeNull();
  await app.press("Open the round");
  expect(screen.getByText("This is needed.")).toBeVisible();
  expect(screen.getByLabelText(WHERE)).toHaveFocus();
  await app.user.type(screen.getByLabelText(WHERE), "sent");
  expect(screen.getByText(/^This needs the whole path/)).toBeVisible();
  await app.press("Open the round");
  expect(app.runs()).toHaveLength(before);
  await app.user.clear(screen.getByLabelText(WHERE));
  await app.user.type(screen.getByLabelText(WHERE), `"${SENT}"`);
  await app.press("Open the round");
  expect(asked(app)?.values).toEqual({ json: true, open: true, sent: [SENT] });
});

test("a project that has changed is not itself what was sent", async () => {
  const app = await answering(said([]));
  await app.user.click(radio(NO));
  await app.user.type(screen.getByLabelText(WHERE), `${ROOT.toLowerCase()}\\`);
  const before = app.runs().length;
  await app.press("Open the round");
  expect(screen.getByText(/^This is the project that is open/)).toBeVisible();
  expect(screen.getByLabelText(WHERE)).toHaveFocus();
  expect(app.runs()).toHaveLength(before);
});

test("nor is it by another name, as of a drive that stands for a folder of the network", async () => {
  const app = await answering(said([]), { root: "\\\\server\\share\\論文" });
  expect(asked(app)?.folder).toBe("\\\\server\\share\\論文");
  await app.user.click(radio(NO));
  const before = app.runs().length;
  // As the person named it when they opened it, and as the page names it.
  for (const name of [ROOT, "\\\\server\\share\\論文"]) {
    await app.user.clear(screen.getByLabelText(WHERE));
    await app.user.type(screen.getByLabelText(WHERE), name);
    await app.press("Open the round");
    expect(screen.getByText(/^This is the project that is open/), name).toBeVisible();
  }
  expect(app.runs()).toHaveLength(before);
});

test("where the engine opens none it is said, with why, and what was filled in stays", async () => {
  const app = await answering(said([]));
  await app.user.click(radio(NO));
  await app.user.type(screen.getByLabelText(WHERE), SENT);
  await app.press("Open the round");
  await app.prints(`${SENT} holds no paper.yaml`);
  await app.ends("respond", said([]), 2);
  expect(went()).toHaveTextContent(/^No round was opened\./);
  expect(screen.getByText(/holds no paper\.yaml$/)).toHaveAttribute("data-from", "engine");
  expect(screen.getByLabelText(WHERE)).toHaveValue(SENT);
  expect(isHeld("Open the round")).toBe(false);
  expect(button("Open the round")).toHaveFocus();
});

test("how it went is brought in sight, but for who has gone elsewhere on the page meanwhile", async () => {
  const brought = vi.spyOn(Element.prototype, "scrollIntoView");
  const isBrought = () => brought.mock.contexts.some((one) => (one as Element).contains(how()));
  const app = await opening();
  expect(isBrought()).toBe(false);
  await app.ends("respond", said([]), 1);
  expect(isBrought()).toBe(true);
  brought.mockClear();
  await app.press("Open the round");
  await app.user.click(button("Read them again"));
  await app.ends("respond", said([]), 1);
  expect(went()).toHaveTextContent(/^No round was opened\./);
  expect(isBrought()).toBe(false);
  expect(button("Read them again")).toHaveFocus();
});

test("a press while it is at work opens no second round", async () => {
  const app = await opening();
  const before = app.runs().length;
  expect(isHeld("Open the round")).toBe(true);
  await app.press("Open the round");
  expect(app.runs()).toHaveLength(before);
});

test("one that was stopped may be open all the same, and none is opened before that is known", async () => {
  const app = await opening();
  await app.press("Stop");
  await app.fails(-32800, "cancelled");
  expect(went()).toHaveTextContent(/^You stopped it\./);
  expect(screen.getByText(/^A round may have been opened all the same\./)).toBeVisible();
  await waitFor(() => expect(asked(app)?.values).toEqual({ json: true }));
  const before = app.runs().length;
  expect(isHeld("Open the round")).toBe(true);
  expect(screen.getByText(/^The rounds are read again first\./)).toBeVisible();
  await app.press("Open the round");
  expect(app.runs()).toHaveLength(before);
  await app.ends("respond", said([]), 1);
  expect(isHeld("Open the round")).toBe(false);
  expect(screen.queryByText(/^The rounds are read again first\./)).toBeNull();
});

test("an engine that stopped on an error of its own may have opened one before that", async () => {
  const app = await opening();
  await app.prints("OSError: there is no space left on the disk");
  // A refusal comes with the rounds, and this did not.
  await app.ends("respond", null, 2);
  expect(went()).not.toHaveTextContent(/No round was opened/);
  expect(screen.getByText(/^A round may have been opened all the same\./)).toBeVisible();
  await waitFor(() => expect(asked(app)?.values).toEqual({ json: true }));
  const before = app.runs().length;
  expect(isHeld("Open the round")).toBe(true);
  await app.press("Open the round");
  expect(app.runs()).toHaveLength(before);
  await app.ends("respond", said([round(1)]), 1);
  expect(screen.getByRole("heading", { level: 2, name: "Round 1" })).toBeVisible();
});

test("where the rounds cannot be read after one was stopped, none is opened before they are", async () => {
  const app = await opening();
  await app.press("Stop");
  await app.fails(-32800, "cancelled");
  await waitFor(() => expect(asked(app)?.values).toEqual({ json: true }));
  await app.ends("respond", null, 2);
  expect(screen.getByText("The rounds of review could not be read.")).toBeVisible();
  expect(isHeld("Open the round")).toBe(true);
  expect(screen.queryByText(/^The rounds are read again first\./)).toBeNull();
  expect(screen.getByText(/^Press “Read them again” first\./)).toBeVisible();
  const before = app.runs().length;
  await app.press("Open the round");
  expect(app.runs()).toHaveLength(before);
  await app.press("Read them again");
  await app.ends("respond", said([]), 1);
  expect(isHeld("Open the round")).toBe(false);
  expect(screen.queryByText(/^Press “Read them again” first\./)).toBeNull();
});

test("one that did not run is said not to have, and opened nothing", async () => {
  const app = await opening();
  await app.fails(-32001, "busy", { command: "build" });
  expect(went()).toHaveTextContent(
    /build is under way, or waits its turn, in the same paper or folder/,
  );
  expect(screen.queryByText(/^A round may have been opened/)).toBeNull();
});

test("another round is asked for by itself, and the page goes to it", async () => {
  const app = await answering(said([round(1), round(2)]));
  expect(screen.queryByRole("button", { name: "Open the round" })).toBeNull();
  expect(button("Open another round")).toHaveAttribute("aria-expanded", "false");
  // The person is at an earlier one.
  await app.user.click(screen.getByRole("radio", { name: "Round 1" }));
  await app.press("Open another round");
  expect(button("Open another round")).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByText(/^Open another round when the journal sends comments/)).toBeVisible();
  await app.user.click(radio(YES));
  await app.press("Open the round");
  await app.ends("respond", said([round(1), round(2), round(3)]));
  expect(went()).toHaveTextContent(/^Round 3 is open\./);
  expect(screen.getByRole("heading", { level: 2, name: "Round 3" })).toBeVisible();
  // The next takes a press of its own, and the question again. How the last went is not under it.
  expect(screen.queryByRole("button", { name: "Open the round" })).toBeNull();
  await app.press("Open another round");
  expect(went()).toHaveTextContent(/^$/);
  for (const one of [YES, FILE, NO]) expect(radio(one)).not.toBeChecked();
  await app.press("Open another round");
  expect(screen.queryByRole("button", { name: "Open the round" })).toBeNull();
});

test("a round that cannot be shown does not keep another from being opened", async () => {
  await answering(said([unreadable(1)]));
  expect(button("Open another round")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Give the text as it was sent" })).toBeNull();
});

test("how it went is no longer said to who comes back, but for one that ended while they were away", async () => {
  const app = await opening();
  await app.press("Back to the project");
  await app.ends("respond", said([round()]));
  await app.press("Answer the reviewers");
  expect(went()).toHaveTextContent(/^Round 1 is open\./);
  expect(shown()).toBeVisible();
  await app.press("Back to the project");
  await app.press("Answer the reviewers");
  expect(went()).toHaveTextContent(/^$/);
});

test("what is not saved is not in the copy, which is said where the project is what was sent", async () => {
  const writing = noWriting();
  const watchers = new Set<() => void>();
  const subscribe = (watcher: () => void) => {
    watchers.add(watcher);
    return () => watchers.delete(watcher);
  };
  const paper = {
    subscribe,
    unsaved: [] as string[],
    state: { files: { files: [], leftOut: [] } },
  };
  writing.of = () => paper as unknown as Paper;
  const app = await answering(said([]), { writing });
  const says = /^Some of the text is not saved\./;
  expect(screen.queryByText(says)).toBeNull();
  await app.user.click(radio(YES));
  expect(screen.queryByText(says)).toBeNull();
  paper.unsaved.push("manuscript/main.md");
  act(() => {
    for (const hears of watchers) hears();
  });
  expect(screen.getByText(says)).toBeVisible();
  await app.user.click(radio(NO));
  expect(screen.queryByText(says)).toBeNull();
});

test("a round with no copy of what was sent is given it, where it is said to have none", async () => {
  const app = await answering(said([bare(1), round(2)]));
  expect(screen.queryByRole("button", { name: "Give the text as it was sent" })).toBeNull();
  await app.user.click(screen.getByRole("radio", { name: "Round 1" }));
  expect(screen.getByText(/^This round has no copy of the text from before/)).toBeVisible();
  const give = button("Give the text as it was sent");
  expect(give).toHaveAttribute("aria-expanded", "false");
  await app.user.click(give);
  expect(screen.queryByText("This is needed.")).toBeNull();
  const before = app.runs().length;
  await app.press("Keep this text");
  expect(screen.getByText("This is needed.")).toBeVisible();
  expect(screen.getByLabelText(WHERE)).toHaveFocus();
  expect(app.runs()).toHaveLength(before);
  await app.user.type(screen.getByLabelText(WHERE), SENT);
  await app.press("Keep this text");
  expect(asked(app)?.values).toEqual({ json: true, sent: [SENT] });
  expect(isHeld("Keep this text")).toBe(true);
  // How it goes is said where it was asked for, and nowhere else.
  expect(went()).toHaveTextContent(/^$/);
  expect(went(KEEPING)).toHaveTextContent("Running.");
  await app.ends("respond", said([round(1), round(2)]));
  // The person stays at the round they are at.
  expect(screen.getByRole("heading", { level: 2, name: "Round 1" })).toBeVisible();
  expect(went(KEEPING)).toHaveTextContent(/^The text as it was sent is now kept\./);
  expect(how(KEEPING)).toHaveFocus();
  expect(screen.queryByText(/^This round has no copy/)).toBeNull();
  expect(screen.queryByRole("button", { name: "Keep this text" })).toBeNull();
  await app.user.click(screen.getByRole("radio", { name: "Round 2" }));
  expect(screen.queryByText(/^The text as it was sent is now kept\./)).toBeNull();
});

test("a folder that holds another text is refused, with why, and can be put right", async () => {
  const app = await answering(said([bare(1)]));
  await app.press("Give the text as it was sent");
  await app.user.type(screen.getByLabelText(WHERE), SENT);
  await app.press("Keep this text");
  await app.prints("round 1 records other text for main.md");
  await app.ends("respond", said([bare(1)]), 1);
  expect(screen.getByText(/^Nothing was kept\./)).toBeVisible();
  expect(screen.getByText(/other text for main\.md$/)).toHaveAttribute("data-from", "engine");
  expect(screen.getByLabelText(WHERE)).toHaveValue(SENT);
  expect(isHeld("Keep this text")).toBe(false);
});

test("a text that another round was opened for is not said to be kept for this one", async () => {
  const app = await answering(said([bare(1), bare(2), round(3)]));
  await app.user.click(screen.getByRole("radio", { name: "Round 1" }));
  await app.press("Give the text as it was sent");
  await app.user.type(screen.getByLabelText(WHERE), SENT);
  await app.press("Keep this text");
  await app.prints("round 2 now keeps the manuscript as it was sent");
  await app.ends("respond", said([bare(1), round(2), round(3)]));
  expect(went(KEEPING)).toHaveTextContent(/^This round was given no copy\./);
  expect(screen.getByText(/^round 2 now keeps/)).toHaveAttribute("data-from", "engine");
  expect(screen.getByText(/^This round has no copy of the text from before/)).toBeVisible();
  // Another folder can be given at once.
  expect(screen.getByLabelText(WHERE)).toHaveValue(SENT);
  expect(isHeld("Keep this text")).toBe(false);
});

test("a text that may have been kept all the same is not said not to be", async () => {
  const app = await answering(said([bare(1)]));
  await app.press("Give the text as it was sent");
  await app.user.type(screen.getByLabelText(WHERE), SENT);
  await app.press("Keep this text");
  await app.ends("respond", null, 2);
  expect(went(KEEPING)).not.toHaveTextContent(/Nothing was kept/);
  expect(screen.getByText(/^The text may have been kept all the same\./)).toBeVisible();
  await waitFor(() => expect(asked(app)?.values).toEqual({ json: true }));
  await app.ends("respond", said([bare(1)]), 1);
  // Nor is it said which round has it, where the engine did not.
  await app.press("Keep this text");
  await app.ends("respond", null);
  expect(went(KEEPING)).toHaveTextContent(/^It finished without an error/);
});

test("while one is at work the other waits for it", async () => {
  const app = await answering(said([bare(1)]));
  await app.press("Give the text as it was sent");
  await app.user.type(screen.getByLabelText(WHERE), SENT);
  await app.press("Open another round");
  await app.user.click(radio(YES));
  await app.press("Open the round");
  const before = app.runs().length;
  expect(isHeld("Keep this text")).toBe(true);
  await app.press("Keep this text");
  expect(app.runs()).toHaveLength(before);
  expect(status()).toBeVisible();
});

test("both forms have no fault a machine can find, and every word of the app's is translated", async () => {
  const writing = noWriting();
  const paper = {
    ...{ subscribe: () => () => {}, unsaved: ["manuscript/main.md"] },
    state: { files: { files: [], leftOut: [] } },
  } as unknown as Paper;
  writing.of = () => paper;
  const app = await answering(said([bare(1)]), { writing });
  await app.press("Give the text as it was sent");
  await app.press("Keep this text");
  await app.press("Open another round");
  await app.press("Open the round");
  const look = async () => {
    await act(() => i18n.changeLanguage("en"));
    const { violations } = await axe.run(app.view.container);
    expect(violations).toEqual([]);
    await act(() => i18n.changeLanguage(INVENTED));
    expect(notTranslated(app.view.container)).toEqual([]);
    await act(() => i18n.changeLanguage("en"));
  };
  await look();
  await app.user.click(radio(NO));
  await app.press("Open the round");
  await look();
  await app.user.click(radio(YES));
  await app.press("Open the round");
  await app.press("Stop");
  await app.fails(-32800, "cancelled");
  await look();
});
