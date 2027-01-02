// The reporting checklist of a paper: its line on "Send it", with the question before a guideline is fetched,
// and the page where a person answers its items with words of the paper.

import "vscode-jsonrpc/node";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { useState } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { Outcome } from "../../src/engine/client.ts";
import { i18n } from "../../src/i18n/index.ts";
import { ChecklistLine } from "../../src/send/ChecklistLine.tsx";
import { ChecklistScreen } from "../../src/send/ChecklistScreen.tsx";
import { ChecklistsOfPapers, canAnswer, standingOf } from "../../src/send/checklist.ts";
import { done, engine, project, ROOT, settled } from "../support/ai-use.ts";
import {
  AWAY,
  answered,
  COMMANDS,
  finding,
  ITEMS,
  item,
  list,
  NAME,
  says,
  told,
  wrote,
} from "../support/checklists.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import { ready } from "../support/respond-page.tsx";
import { CAPABLE } from "../support/send.ts";
import { command, DOCUMENT } from "../support/shell.ts";
import { USABLE } from "../support/usable.ts";
import { editors, MAIN, MORE, StandInTexts } from "../support/writing.ts";

afterEach(() => i18n.changeLanguage("en"));

const MEAN = "The mean age was {{results.age.mean}} years.";
const PAPER = `# Setting\n\nWe counted people who do not exist.\n\n# Results\n\n${MEAN}\n`;
type Given = Pick<
  Parameters<typeof ChecklistScreen>[0],
  "lists" | "project" | "text" | "capabilities"
> &
  Pick<Parameters<typeof ChecklistLine>[0], "open">;

/** Both, as the person goes from one to the other. */
function Host(given: Given) {
  const [at, setAt] = useState<string | null>(null);
  if (at === null) return <ChecklistLine {...given} toList={setAt} />;
  return <ChecklistScreen {...given} name={at} back={() => setAt(null)} />;
}

/** The line, with an engine that has said this. */
async function line(...checklists: object[]) {
  const one = engine();
  const texts = new StandInTexts();
  texts.files.set(MAIN, PAPER);
  const { edit, made } = editors();
  const open = project();
  const papers = new ChecklistsOfPapers(one.turns, { text: texts.text, edit });
  const lists = papers.of(ROOT);
  const text = { subscribe: () => () => {}, unsaved: [] as string[] };
  const tool = vi.fn();
  const capabilities = { ...DOCUMENT, commands: [command("set", "change a setting")] } as never;
  const view = render(<Host {...{ lists, project: open, text, capabilities, open: tool }} />);
  const user = userEvent.setup();
  const press = async (name: string | RegExp) => user.click(screen.getByRole("button", { name }));
  const ended = new Set<object>();
  /** The jobs of a command that the test has not ended. */
  const running = (name: string) =>
    one.jobs.filter((each) => each.job.command === name && !ended.has(each));
  /** Ends the last one of this command. */
  const ends = async (
    name: string,
    how: Outcome,
    said = "",
    stream: "stdout" | "stderr" = "stderr",
  ) => {
    const job = running(name).at(-1);
    if (!job) throw new Error(`no ${name} runs`);
    ended.add(job);
    await act(async () => {
      if (said) job.say({ kind: "output", stream, text: said });
      job.end(how);
      await settled();
    });
  };
  const tells = (...now: object[]) => ends("checklist", says(...now));
  /** They select these words in the file that is on the screen. */
  const selects = (words: string) => {
    const editor = made.findLast((each) => each.host !== null);
    const from = editor?.text.indexOf(words) ?? -1;
    if (!editor || from < 0) throw new Error(`no ${words}`);
    editor.select({ from, to: from + words.length });
  };
  /** The engine has said what the paper's results are. */
  const names = async () => {
    for (const json of [{ results: USABLE.results }, { references: [] }])
      await ends("read", done(json));
  };
  const changes = () =>
    act(() =>
      open.becomes({
        changes: open.state.changes + 1,
        old: { next: true, check: true },
      }),
    );
  /** What the person had the engine do. */
  const asked = () => one.jobs.filter(({ own }) => !own).map(({ job }) => job);
  const answers = () => asked().filter(({ values }) => "item" in values);
  await tells(...checklists);
  const page = { ...one, texts, made, project: open, papers, lists, text, tool, view, user };
  return { ...page, press, ends, tells, selects, names, changes, asked, answers, running };
}

/** The page of a guideline with these items, and the paper beside them. */
async function page(items: object[] = ITEMS, otherwise: object = {}) {
  const one = await line(list(items, otherwise));
  await one.press(`Answer its items: ${NAME}`);
  await one.tells(list(items, otherwise));
  await one.names();
  /** They answer the item they are at with these, up to the question. */
  const proposes = async (words = "We counted people who do not exist.") => {
    one.selects(words);
    await one.press("Take the words selected in the paper");
    await one.press("Answer with these words");
  };
  const yes = () => one.press("Yes, write it");
  return { ...one, proposes, yes };
}
const at = () => screen.getByRole("region", { name: /^\w+ the / });
const question = () => screen.queryByRole("group");
const field = (name: RegExp) => screen.getByLabelText(name);
const WORDS = /^The words that do what it asks/;
const REASON = /^Why it does not apply/;
const COUNTED = "We counted people who do not exist.";

describe("the line", () => {
  test("says of each guideline how many of its items are answered, and leads to them", async () => {
    const app = await line(
      list([answered("1", "the title", "An invented paper"), ...ITEMS.slice(1)]),
    );
    expect(screen.getByText("2 items have no answer yet, or one to put right.")).toBeVisible();
    expect(screen.getByText("1 of 3 items is answered.")).toBeVisible();
    // Of the line, and of the guideline.
    expect(screen.getAllByText("Not done", { selector: "[data-stands=left]" })).toHaveLength(2);
    // As the app's own, so that it gives way to what the person presses meanwhile.
    expect(app.asked()).toEqual([]);
    await app.press(`Answer its items: ${NAME}`);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(`The checklist ${NAME}`);
  });

  test("is done once every item is answered, or says why it does not apply", async () => {
    const excluded = item("2", "harms", { state: "excluded", not_applicable: "nobody took part" });
    const app = await line(
      list([answered("1", "the title", "An invented paper"), excluded], { state: "complete" }),
    );
    expect(standingOf(app.lists.state)).toEqual({ kind: "done" });
    const no = finding("checklist-quote-not-found", "not there", { severity: "fail" });
    await app.changes();
    await app.tells(
      list([answered("1", "the title", "An invented paper", { findings: [no] })], {
        state: "complete",
      }),
    );
    expect(standingOf(app.lists.state)).toEqual({ kind: "left", items: 1, away: 0, unread: 0 });
  });

  test("where the paper names no guideline, leads to where one is named", async () => {
    const app = await line();
    expect(screen.getByText("The paper names no reporting guideline.")).toBeVisible();
    await app.press("Name the guideline");
    expect(app.tool.mock.calls[0]?.[1]).toEqual({ key: "reporting_guideline" });
  });

  test("where the engine cannot say where it stands, that is said with its words", async () => {
    const app = await line(list(ITEMS));
    await app.press("Look again where it stands");
    await app.ends("checklist", done(null, 2), "paper.yaml cannot be read");
    expect(screen.getByText("paper.yaml cannot be read")).toBeVisible();
    expect(screen.getByText("Not known")).toBeVisible();
  });

  test("a guideline that nobody can fetch has the engine's own words", async () => {
    const no = finding("checklist-not-retrieved", "there is no recipe for it");
    await line({ ...AWAY, can_fetch: false, findings: [no] });
    expect(screen.getByText("there is no recipe for it")).toBeVisible();
    expect(screen.queryByRole("button", { name: /^Fetch/ })).toBeNull();
  });
});

describe("a guideline that is not here", () => {
  test("that cannot be read is not said to be away", async () => {
    await line(list([], { state: "unreadable", findings: [finding("other", "it is no YAML")] }));
    expect(screen.getByText(/^The items of 1 guideline, or the paper’s answers/)).toBeVisible();
    expect(screen.queryByText(/not on this computer yet/)).toBeNull();
    expect(screen.getByText("it is no YAML")).toBeVisible();
  });

  test("is fetched on the yes alone, and made a list of", async () => {
    const app = await line(AWAY);
    expect(screen.getByText(/^The items of 1 guideline are not on this computer/)).toBeVisible();
    await app.press(`Fetch it: ${NAME}`);
    expect(question()).toHaveFocus();
    expect(question()).toHaveTextContent("Nothing of your paper is sent.");
    expect(question()).toHaveTextContent("The app shows it above the items.");
    expect(app.asked()).toEqual([]);
    await app.press("Yes, fetch it");
    const values = { guideline: NAME };
    expect(app.asked()).toEqual([{ command: "fetch", values, folder: ROOT }]);
    await app.ends("fetch", done(null));
    expect(app.asked().at(-1)).toEqual({ command: "transcribe", values, folder: ROOT });
    await app.ends("transcribe", done(null), "INVENT-2026.yaml: 3 items", "stdout");
    await app.tells(list(ITEMS, { state: "not-started" }));
    expect(screen.getByText(`The items of ${NAME} are here, and can be answered.`)).toBeVisible();
    expect(screen.getByRole("button", { name: `Answer its items: ${NAME}` })).toBeVisible();
  });

  test("is said with its page and its terms, where the engine knows them before", async () => {
    const app = await line({ ...AWAY, source_url: "https://guideline.invalid/", licence: "CC BY" });
    await app.press(`Fetch it: ${NAME}`);
    expect(question()).toHaveTextContent("From: https://guideline.invalid/");
    expect(question()).toHaveTextContent("What its document says of its use: CC BY");
  });

  test("is not fetched on a no", async () => {
    const app = await line(AWAY);
    await app.press(`Fetch it: ${NAME}`);
    await app.press("No, not now");
    expect(question()).toBeNull();
    expect(screen.getByRole("button", { name: `Fetch it: ${NAME}` })).toHaveFocus();
    expect(app.asked()).toEqual([]);
  });

  test("whose site does not give it is said, with what the person can do", async () => {
    const app = await line(AWAY);
    await app.press(`Fetch it: ${NAME}`);
    await app.press("Yes, fetch it");
    await app.ends("fetch", done(null, 1), "FAILED: could not download", "stdout");
    await app.tells(AWAY);
    expect(screen.getByText("FAILED: could not download")).toBeVisible();
    expect(screen.getByText(`${NAME} was not fetched.`)).toBeVisible();
    expect(screen.getByText(/^Publishers move their files often/)).toBeVisible();
    expect(app.asked().some(({ command }) => command === "transcribe")).toBe(false);
    // Nor is that said again to who comes back.
    const { lists, project: open } = app;
    act(() => lists.enter(open)());
    expect(screen.queryByText(`${NAME} was not fetched.`)).toBeNull();
  });

  test("of which no list can be made is said", async () => {
    const app = await line(AWAY);
    await app.press(`Fetch it: ${NAME}`);
    await app.press("Yes, fetch it");
    await app.ends("fetch", done(null));
    await app.ends("transcribe", done(null, 1), "it is not the document", "stdout");
    await app.tells(AWAY);
    expect(screen.getByText(/is here, and the engine could not make a list/)).toBeVisible();
    expect(screen.getByText("it is not the document")).toBeVisible();
  });

  test("whose list the engine is not sure of is said", async () => {
    const app = await line(AWAY);
    await app.press(`Fetch it: ${NAME}`);
    await app.press("Yes, fetch it");
    await app.ends("fetch", done(null));
    await app.ends("transcribe", done(null, 1), "3 items [1 NOT VERBATIM: 2a]", "stdout");
    await app.tells(list(ITEMS, { state: "not-started" }));
    expect(screen.getByText("3 items [1 NOT VERBATIM: 2a]")).toBeVisible();
    expect(screen.getByText(/is not sure of all of it/)).toBeVisible();
  });
});

describe("the page", () => {
  test("has each item in the guideline's words, whose they are, and what they may be used for", async () => {
    const app = await page([
      answered("1", "the title", "An invented paper", { section: "Title" }),
      ...ITEMS.slice(1),
    ]);
    const nav = within(screen.getByRole("navigation", { name: "The items" }));
    expect(nav.getAllByRole("heading").map(({ textContent }) => textContent)).toEqual([
      ...["Title", "Methods"],
    ]);
    expect(nav.getByRole("button", { name: "1 the title Answered" })).toBeVisible();
    expect(screen.getByText("CC BY 4.0, as its invented document says.")).toBeVisible();
    expect(screen.getByText("https://guideline.invalid/")).toBeVisible();
    // The first that is not answered.
    expect(at()).toHaveTextContent("Tell the readers of the setting.");
    expect(at()).toHaveTextContent("The guideline asks it of these studies alone: cohort");
    await app.press("1 the title Answered");
    expect(at()).toHaveTextContent("An invented paper");
    expect(at()).toHaveTextContent("They stand under: Results");
  });

  test("does not say twice what it shows, and says the rest in the engine's words", async () => {
    const app = await page(
      [item("1", "the title", { findings: [finding("checklist-item-unanswered", "no answer")] })],
      {
        state: "not-started",
        findings: [finding("checklist-not-started", "run it"), finding("other", "it is replaced")],
      },
    );
    expect(at()).toHaveTextContent("Nothing yet.");
    expect(screen.queryByText("no answer")).toBeNull();
    expect(screen.queryByText("run it")).toBeNull();
    expect(screen.getByText("it is replaced")).toBeVisible();
    await app.press("Back to “Send it”");
    expect(screen.queryByText("run it")).toBeNull();
    expect(screen.getByText("it is replaced")).toBeVisible();
  });

  test("says that it reads the checklist again, and that what it shows can be from before", async () => {
    const app = await page();
    await app.changes();
    expect(screen.getByText(/^This may be from before the last change/)).toBeVisible();
    await app.tells(list(ITEMS));
    expect(screen.queryByText(/^This may be from before/)).toBeNull();
  });

  test("says what each score of a scale stands for", async () => {
    const options = [{ score: "0", statement: "It is not said." }];
    await page([item("1", "the aim", { options, clarification: "In the introduction." })]);
    expect(at()).toHaveTextContent("0: It is not said.");
    expect(at()).toHaveTextContent("In the introduction.");
  });

  test("another file of the paper can be shown, to select in that", async () => {
    const app = await page();
    app.texts.files.set(MORE, "# More\n");
    await app.press(/The file of the paper$/);
    await app.user.click(screen.getByRole("option", { name: MORE }));
    app.selects("More");
    await app.press("Take the words selected in the paper");
    expect(field(WORDS)).toHaveValue("More");
  });

  test("text that is not saved is said to be that", async () => {
    const app = await line(list(ITEMS));
    app.text.unsaved.push(MAIN);
    await app.press(`Answer its items: ${NAME}`);
    expect(screen.getByText(/^You typed something in the paper that is not saved/)).toBeVisible();
  });

  test("a paper that cannot be read is said, and read again on a press", async () => {
    const app = await line(list(ITEMS));
    app.texts.held.add(MAIN);
    await app.press(`Answer its items: ${NAME}`);
    await app.tells(list(ITEMS));
    expect(screen.getByText("The paper could not be shown.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Answer with these words" })).toHaveAttribute(
      ...(["aria-disabled", "true"] as const),
    );
    app.texts.held.clear();
    await app.press("Try again");
    await app.names();
    expect(screen.queryByText("The paper could not be shown.")).toBeNull();
    app.selects(COUNTED);
  });
});

describe("an answer", () => {
  test("is shown first, and written on the yes, with what the person was shown", async () => {
    const app = await page();
    await app.press("2a the setting");
    await app.proposes(MEAN);
    // As the paper prints it, which is where the engine looks for it.
    expect(question()).toHaveTextContent("The mean age was 63.4 years.");
    expect(question()).toHaveTextContent("Write this as the answer to 2a the setting");
    expect(question()).toHaveTextContent(`reporting/${NAME}.yaml`);
    expect(question()).toHaveFocus();
    expect(app.answers()).toEqual([]);
    await app.yes();
    await act(settled);
    expect(app.answers()).toEqual([
      {
        command: "checklist",
        values: {
          ...{ json: true, guideline: NAME, item: "2a", agreed: "2a at first" },
          quote: "The mean age was 63.4 years.",
        },
        folder: ROOT,
      },
    ]);
    await app.ends(
      "checklist",
      wrote(answered("2a", "the setting", "The mean age was 63.4 years.")),
    );
    expect(screen.getByText("The answer is written.")).toBeVisible();
    expect(at()).toHaveTextContent("They stand under: Results");
    expect(field(WORDS)).toHaveValue("");
    await app.press("Go to the next item without an answer");
    expect(at()).toHaveTextContent("Tell the readers of the mean.");
    expect(screen.queryByText("The answer is written.")).toBeNull();
  });

  test("with nothing selected or typed, asks for words", async () => {
    const app = await page();
    await app.press("Take the words selected in the paper");
    expect(screen.getByText("Select some words in the text first.")).toBeVisible();
    await app.press("Answer with these words");
    expect(field(WORDS)).toBeInvalid();
    await app.press("It does not apply");
    expect(field(/^Why it does not apply/)).toBeInvalid();
    expect(question()).toBeNull();
  });

  test("can be typed, as the title is, and can be that the item does not apply", async () => {
    const app = await page();
    await app.user.type(field(WORDS), "  An invented paper ");
    await app.press("Answer with these words");
    await app.yes();
    await act(settled);
    expect(app.answers()[0]?.values).toMatchObject({ item: "1", quote: "An invented paper" });
    await app.ends("checklist", wrote(answered("1", "the title", "An invented paper")));
    await app.press("2a the setting");
    await app.user.type(field(/^Why it does not apply/), "nobody took part");
    await app.press("It does not apply");
    expect(question()).toHaveTextContent("It does not apply, since:");
    await app.yes();
    await act(settled);
    const { values } = app.answers()[1] ?? {};
    expect(values).toMatchObject({ item: "2a", not_applicable: "nobody took part" });
    expect(values).not.toHaveProperty("quote");
  });

  test("that there is can be taken back, and is said where another takes its place", async () => {
    const app = await page([answered("1", "the title", "An invented paper")]);
    await app.press("Take the answer back");
    expect(question()).toHaveTextContent("The item has no answer then.");
    await app.press("No, not now");
    await app.proposes();
    expect(question()).toHaveTextContent("It takes the place of the answer above.");
    await app.press("No, not now");
    expect(app.answers()).toEqual([]);
    await app.press("Take the answer back");
    await app.press("Yes, take it back");
    await act(settled);
    expect(app.answers()[0]?.values).toMatchObject({ item: "1", take_back: true });
    await app.ends("checklist", wrote(item("1", "the title")));
    expect(screen.getByText("The answer is taken back.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Take the answer back" })).toBeNull();
  });

  test("the first one makes every item another, so all are read again", async () => {
    const app = await page(ITEMS, { state: "not-started" });
    await app.proposes();
    await app.yes();
    await act(settled);
    await app.ends("checklist", wrote(answered("1", "the title", COUNTED)));
    const now = ITEMS.slice(1).map((one) => ({ ...one, fingerprint: `${one.id} with a row` }));
    await app.tells(list([answered("1", "the title", COUNTED), ...now]));
    expect(screen.getByText("The answer is written.")).toBeVisible();
    await app.press("2a the setting");
    await app.proposes();
    await app.yes();
    await act(settled);
    expect(app.answers()[1]?.values).toMatchObject({ item: "2a", agreed: "2a with a row" });
  });

  test("what was typed for an item is there when the person comes back to it", async () => {
    const app = await page();
    await app.user.type(field(WORDS), "An invented");
    await app.press("2a the setting");
    expect(field(WORDS)).toHaveValue("");
    await app.press("1 the title");
    expect(field(WORDS)).toHaveValue("An invented");
  });

  test("once written takes away what it was made of, and nothing else that was typed", async () => {
    const app = await page([answered("1", "the title", "An invented paper")]);
    await app.user.type(field(WORDS), "A better title");
    await app.press("Take the answer back");
    await app.press("Yes, take it back");
    await act(settled);
    await app.ends("checklist", wrote(item("1", "the title")));
    expect(screen.getByText("The answer is taken back.")).toBeVisible();
    expect(field(WORDS)).toHaveValue("A better title");
    await app.user.type(field(REASON), "nobody took part");
    await app.press("It does not apply");
    await app.yes();
    await act(settled);
    const excluded = { state: "excluded", not_applicable: "nobody took part" };
    await app.ends("checklist", wrote(item("1", "the title", excluded)));
    expect(field(REASON)).toHaveValue("");
    expect(field(WORDS)).toHaveValue("A better title");
  });

  test("keeps what is typed for the item while all are read again after it", async () => {
    const app = await page(ITEMS, { state: "not-started" });
    await app.proposes();
    await app.yes();
    await act(settled);
    await app.ends("checklist", wrote(answered("1", "the title", COUNTED)));
    await app.user.type(field(REASON), "typed meanwhile");
    await app.tells(list([answered("1", "the title", COUNTED), ...ITEMS.slice(1)]));
    expect(screen.getByText("The answer is written.")).toBeVisible();
    expect(field(REASON)).toHaveValue("typed meanwhile");
  });

  test("keeps the words that are others by the time it is written", async () => {
    const app = await page(ITEMS, { state: "not-started" });
    await app.proposes();
    await app.yes();
    await act(settled);
    await app.ends("checklist", wrote(answered("1", "the title", COUNTED)));
    await app.user.type(field(WORDS), " And more.");
    await app.tells(list([answered("1", "the title", COUNTED), ...ITEMS.slice(1)]));
    expect(screen.getByText("The answer is written.")).toBeVisible();
    expect(field(WORDS)).toHaveValue(`${COUNTED} And more.`);
  });

  test("keeps the reason that is another by the time it is written", async () => {
    const app = await page(ITEMS, { state: "not-started" });
    await app.user.type(field(REASON), "nobody took part");
    await app.press("It does not apply");
    await app.yes();
    await act(settled);
    const excluded = { state: "excluded", not_applicable: "nobody took part" };
    await app.ends("checklist", wrote(item("1", "the title", excluded)));
    await app.user.type(field(REASON), " in it");
    await app.tells(list([item("1", "the title", excluded), ...ITEMS.slice(1)]));
    expect(field(REASON)).toHaveValue("nobody took part in it");
  });

  test("for another item is typed while one is written, and takes nothing from that one", async () => {
    const app = await page();
    await app.proposes();
    await app.yes();
    await app.press("2a the setting");
    await app.user.type(field(WORDS), "Typed while it is written");
    await act(settled);
    await app.ends("checklist", wrote(answered("1", "the title", COUNTED)));
    expect(app.answers()).toHaveLength(1);
    expect(field(WORDS)).toHaveValue("Typed while it is written");
    await app.press("1 the title Answered");
    expect(field(WORDS)).toHaveValue("");
  });

  test("that names a heading and quotes nothing is said, and is not replaced in silence", async () => {
    const app = await page([item("1", "the title", { state: "unquoted", where: "Methods" })]);
    expect(at()).toHaveTextContent(/It names a place in the paper, .*: Methods/);
    expect(at()).not.toHaveTextContent("Nothing yet.");
    expect(screen.getByRole("button", { name: "Take the answer back" })).toBeVisible();
    await app.proposes();
    expect(question()).toHaveTextContent("It takes the place of the answer above.");
  });

  test("said yes to is written though the person leaves the page", async () => {
    const app = await page();
    await app.proposes();
    const { promise, resolve } = Promise.withResolvers<void>();
    app.texts.holds.set("text/files", promise);
    await app.yes();
    await app.press("Back to “Send it”");
    expect(app.answers()).toEqual([]);
    resolve();
    await waitFor(() => expect(app.answers()).toHaveLength(1));
  });

  test("is asked about no more once the person goes to another item, or away", async () => {
    const app = await page();
    await app.proposes();
    await app.press("2a the setting");
    await app.press("1 the title");
    expect(question()).toBeNull();
    await app.press("Answer with these words");
    expect(question()).toBeVisible();
    await app.press("Back to “Send it”");
    await app.press(`Answer its items: ${NAME}`);
    await app.tells(list(ITEMS));
    expect(question()).toBeNull();
    expect(field(WORDS)).toHaveValue(COUNTED);
  });

  test("that is written is not said to be so again to who comes back", async () => {
    const app = await page();
    await app.proposes();
    await app.yes();
    await act(settled);
    const now = answered("1", "the title", COUNTED);
    await app.ends("checklist", wrote(now));
    await app.press("2a the setting");
    await app.press("1 the title Answered");
    expect(screen.queryByText("The answer is written.")).toBeNull();
    await app.proposes();
    await app.yes();
    await act(settled);
    await app.ends("checklist", wrote(now));
    await app.press("Back to “Send it”");
    await app.press(`Answer its items: ${NAME}`);
    await app.press("1 the title Answered");
    expect(screen.queryByText("The answer is written.")).toBeNull();
  });
});

describe("where something is another by then, nothing is written:", () => {
  test("the item, or its answer, as the engine says while the person is asked", async () => {
    const app = await page();
    await app.proposes();
    await app.changes();
    await app.tells(list([answered("1", "the title", "Of somebody else"), ...ITEMS.slice(1)]));
    expect(question()).toBeNull();
    expect(screen.getByText(/^Nothing was written. The item, or the answer/)).toBeVisible();
    expect(at()).toHaveTextContent("Of somebody else");
    // What they had chosen is still there.
    expect(field(WORDS)).toHaveValue(COUNTED);
    expect(app.answers()).toEqual([]);
  });

  test("the same, as the engine finds it on the yes", async () => {
    const app = await page();
    await app.proposes();
    await app.yes();
    await act(settled);
    await app.ends("checklist", done(null, 2), "it has changed since it was shown");
    await app.tells(list([answered("1", "the title", "Of somebody else"), ...ITEMS.slice(1)]));
    expect(screen.getByText(/^Nothing was written. The item, or the answer/)).toBeVisible();
    expect(at()).toHaveTextContent("Of somebody else");
  });

  test("the same, as the engine says it while the paper is read once more", async () => {
    const app = await page();
    await app.proposes();
    const { promise, resolve } = Promise.withResolvers<void>();
    app.texts.holds.set("text/files", promise);
    await app.yes();
    await app.changes();
    await app.tells(list([answered("1", "the title", "Of somebody else"), ...ITEMS.slice(1)]));
    resolve();
    await act(settled);
    expect(app.answers()).toEqual([]);
    expect(screen.getByText(/^Nothing was written. The item, or the answer/)).toBeVisible();
  });

  test("the paper, which is shown as it is now", async () => {
    const app = await page();
    await app.proposes();
    app.texts.files.set(MAIN, PAPER.replace("who do not exist", "of one town"));
    await app.yes();
    await act(settled);
    expect(app.answers()).toEqual([]);
    expect(screen.getByText(/^Nothing was written. The paper has changed/)).toBeVisible();
    expect(app.made.findLast(({ host }) => host)?.host).toHaveTextContent("people of one town");
    expect(question()).toBeNull();
  });

  test("the paper, as its files change while the person is asked", async () => {
    const app = await page();
    await app.proposes();
    app.texts.files.set(MAIN, PAPER.replace("who do not exist", "of one town"));
    await app.changes();
    await app.tells(list(ITEMS));
    expect(screen.getByText(/^Nothing was written. The paper has changed/)).toBeVisible();
    expect(question()).toBeNull();
  });

  test("the paper, where it cannot be read once more", async () => {
    const app = await page();
    await app.proposes();
    app.texts.held.add(MAIN);
    await app.yes();
    await act(settled);
    expect(app.answers()).toEqual([]);
    expect(screen.getByText(/could not read the paper once more/)).toBeVisible();
  });

  test("but a change that touches neither leaves the question", async () => {
    const app = await page();
    await app.proposes();
    await app.changes();
    await app.tells(list(ITEMS));
    await app.names();
    expect(question()).toHaveTextContent(COUNTED);
  });
});

describe("an answer that the engine does not take", () => {
  test("is said with its words, and the person is asked where the words stand", async () => {
    const app = await page();
    await app.proposes();
    await app.yes();
    await act(settled);
    await app.ends("checklist", done(null, 2), "these words stand under 'A' and 'B'");
    await app.tells(list(ITEMS));
    expect(screen.getByText("The answer was not written.")).toBeVisible();
    expect(screen.getByText("these words stand under 'A' and 'B'")).toBeVisible();
    expect(field(WORDS)).toHaveValue(COUNTED);
    await app.user.type(field(/^The heading they stand under/), "B");
    await app.press("Answer with these words");
    expect(question()).toHaveTextContent("They stand under: B");
    await app.yes();
    await act(settled);
    expect(app.answers()[1]?.values).toMatchObject({ quote: COUNTED, where: "B" });
  });

  test.each([
    ["is written after all", answered("1", "the title", COUNTED), "The answer is written."],
    ["is not", ITEMS[0], "The answer was not written."],
  ])("or of which no answer came %s, as the item then says", async (_, now, said) => {
    const app = await page();
    await app.proposes();
    await app.yes();
    await act(settled);
    await app.ends("checklist", { kind: "late" } as Outcome);
    await app.tells(list([now as object, ...ITEMS.slice(1)]));
    expect(screen.getByText(new RegExp(`^${said}`))).toBeVisible();
  });

  test("or of which nothing can be known is said to be that", async () => {
    const app = await page();
    await app.proposes();
    await app.yes();
    await act(settled);
    await app.ends("checklist", { kind: "late" } as Outcome);
    await app.ends("checklist", { kind: "late" } as Outcome);
    expect(screen.getByText(/could not find out whether the answer was written/)).toBeVisible();
  });
});

test("all of it can be translated, and read by everyone", async () => {
  await i18n.changeLanguage(INVENTED);
  const options = [{ score: "0", statement: "It is not said." }];
  const all = [answered("1", "the title", "An invented paper"), item("2", "the aim", { options })];
  const app = await line(list(all), { ...AWAY, name: "OTHER" });
  await app.user.click(screen.getByRole("button", { name: /Fetch it: OTHER/ }));
  expect(notTranslated(app.view.container)).toEqual([]);
  const rules = { "color-contrast": { enabled: false }, region: { enabled: false } };
  const problems = async () => {
    const { violations } = await axe.run(app.view.container, { rules });
    return violations.map(({ id, nodes }) => [id, nodes.map(({ html }) => html)]);
  };
  expect(await problems()).toEqual([]);
  await app.user.click(screen.getByRole("button", { name: new RegExp(`its items: ${NAME}`) }));
  await app.tells(list(all));
  await app.names();
  await app.user.type(screen.getAllByRole("textbox").at(0) as HTMLElement, "An invented paper");
  expect(notTranslated(app.view.container)).toEqual([]);
  expect(await problems()).toEqual([]);
  await app.user.click(screen.getByRole("button", { name: /Answer with these words/ }));
  expect(question()).not.toBeNull();
  expect(notTranslated(app.view.container)).toEqual([]);
  expect(await problems()).toEqual([]);
});

test("its line is on the page where the engine can write an answer, and leads there and back", async () => {
  expect(canAnswer({ ...CAPABLE, commands: COMMANDS } as never)).toBe(true);
  expect(canAnswer({ ...CAPABLE, commands: COMMANDS.slice(0, 1) } as never)).toBe(false);
  const names = COMMANDS.map(({ name }) => name);
  const commands = [
    ...CAPABLE.commands.filter(({ name }: { name: string }) => !names.includes(name)),
    ...COMMANDS,
  ];
  const app = await ready({ document: { ...CAPABLE, commands } });
  await app.press("Send it");
  await app.ends("checklist", told(list(ITEMS)));
  expect(screen.getByRole("heading", { name: "The reporting checklist" })).toBeVisible();
  await app.press(`Answer its items: ${NAME}`);
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(`The checklist ${NAME}`);
  await app.press("Back to “Send it”");
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Send it");
});
