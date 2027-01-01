import "vscode-jsonrpc/node";
import { act, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, expect, test } from "vitest";
import { i18n } from "../../src/i18n/index.ts";
import {
  ANOTHER,
  begun,
  COVERING_LETTER,
  exitOf,
  found,
  GAPS,
  NO_JOURNAL,
  NONE,
  NUMBER,
  REPORTS,
  THERE,
  TITLE,
  told,
  WHY,
} from "../support/covering.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import { ASKED, LETTER } from "../support/letter-journal.ts";
import { ready } from "../support/respond-page.tsx";
import { CAPABLE, ROOT, said } from "../support/send.ts";
import { command } from "../support/shell.ts";
import { file, NEXT, opened } from "../support/write-page.tsx";
import { MAIN } from "../support/writing.ts";

const BEGIN = "Begin the letter";
const WRITE = "Write the letter";
const SET = {
  ...command("set", "write one setting of paper.yaml"),
  arguments: {
    ...{ type: "object", additionalProperties: false, required: ["key"] },
    properties: {
      key: { type: "string", enum: ["stage", "target_journal"], "x-argv": { position: 0 } },
      value: { type: "string", "x-argv": { position: 1 } },
    },
  },
  ...{ undeclared: [], effects: [] },
};
const ABLE = { ...CAPABLE, commands: [...CAPABLE.commands, COVERING_LETTER, SET] };
type Json = ReturnType<typeof told>;

/** The app at the page "Send it", once the engine has said this of the letter. */
async function sending(json: Json = NONE) {
  const app = await ready({ document: ABLE });
  await app.press("Send it");
  const answers = (now: Json) => app.ends("covering-letter", now, exitOf(now));
  await answers(json);
  return { ...app, answers };
}
const region = (name: string) => screen.getByRole("region", { name });
const line = () => region("The covering letter");
const stands = () => within(line()).getAllByRole("status")[0] as HTMLElement;
const button = (name: string) => within(line()).getByRole("button", { name });
const buttons = () =>
  within(line())
    .getAllByRole("button")
    .map((one) => one.textContent);
/** What the findings of a list say. */
const listed = (name: string) =>
  within(within(line()).getByRole("list", { name }))
    .getAllByRole("listitem")
    .map((one) => one.querySelector(".finding-says")?.textContent);

afterEach(() => i18n.changeLanguage("en"));

test("the letter is the first line of the page, and the engine begins one on a press alone", async () => {
  const app = await sending();
  const lines = screen.getByRole("list", { name: /^What there is to do/ });
  expect([...lines.children].map((one) => one.querySelector("h2")?.textContent)).toEqual([
    "The covering letter",
    "The pack",
  ]);
  expect(stands()).toHaveTextContent(/^Not begun There is none\. Some journals take none/);
  expect(line()).toHaveTextContent("It goes to: An invented journal");
  expect(buttons()).toEqual([BEGIN, "Look again"]);
  const ran = () => app.runs().filter(({ params }) => params.command === "covering-letter");
  expect(ran().map(({ params }) => params.values)).toEqual([{ json: true }]);
  await app.press(BEGIN);
  expect(ran().at(-1)?.params).toEqual({
    ...{ command: "covering-letter", folder: ROOT, values: { json: true, begin: true } },
  });
  expect(within(line()).getByText("The engine is beginning the letter.")).toBeVisible();
  await app.answers(begun());
  expect(ran()).toHaveLength(2);
  expect(stands()).toHaveTextContent(/^Not done 2 things in it stop the pack\.$/);
  expect(within(line()).getByText(/^The letter is begun\./)).toBeVisible();
  expect(buttons()).toEqual([WRITE, "Look again"]);
  // What was pressed has gone with what it was for.
  expect(screen.getByRole("heading", { name: "The covering letter" })).toHaveFocus();
});

test("each gap is named in the engine's words, apart from what is only to look at", async () => {
  await sending(found([...GAPS, NUMBER, TITLE]));
  expect(stands()).toHaveTextContent(/^Not done 3 things/);
  expect(listed("What stops the pack")).toEqual([REPORTS, WHY, NUMBER.message]);
  expect(listed("What to look at in it")).toEqual([TITLE.message]);
  expect(within(line()).getByText("We saw 46 people.")).toBeVisible();
  expect(within(line()).getAllByText(/^covering-letters/)).toHaveLength(4);
  const asks = within(line()).getByRole("list", { name: /^What the journal asks of it/ });
  expect(asks).toHaveTextContent(`${ASKED.rule}${ASKED.quote}`);
});

test("a letter that nothing stops is done, and the page does not say that it is right", async () => {
  await sending(told({ letter: { ...THERE, round: 2 }, asks: [] }));
  expect(stands()).toHaveTextContent(/^Done Nothing in it stops the pack\. That does not say/);
  expect(line()).toHaveTextContent("An invented journal for round 2 of the revision");
  expect(within(line()).queryByRole("list")).toBeNull();
});

test("with no journal there is none to begin, and the person is led to name one", async () => {
  const app = await sending(NO_JOURNAL);
  expect(stands()).toHaveTextContent(/^Not begun .* The engine says why:$/);
  expect(within(line()).getByText(NO_JOURNAL_SAYS)).toBeVisible();
  expect(buttons()).toEqual(["Name the journal", "Look again"]);
  await app.press("Name the journal");
  expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("set");
  expect(screen.getByDisplayValue("target_journal")).toBeVisible();
});
const NO_JOURNAL_SAYS =
  "there is no covering letter, and none can be begun until paper.yaml names the journal";

test("where the engine does not begin one, its reason is said, and the letter that is there stands", async () => {
  const app = await sending();
  await app.press(BEGIN);
  await app.prints(`${LETTER} is there already: nothing was written\n`);
  await app.answers(ANOTHER);
  await app.answers(found([NUMBER]));
  expect(within(line()).getByRole("alert")).toHaveTextContent(
    `The letter was not begun. ${LETTER} is there already: nothing was written`,
  );
  expect(stands()).toHaveTextContent(/^Not done 1 thing in it stops the pack/);
  await app.press("Look again");
  expect(button("Look again")).toHaveAttribute("aria-disabled", "true");
  await app.answers(found([NUMBER]));
  expect(within(line()).queryByRole("alert")).toBeNull();
});

test("one that cannot be read is not known, and what was said before is said to be from before", async () => {
  const app = await sending(found(GAPS));
  await app.press("Look again");
  await app.prints("paper.yaml cannot be read");
  await app.ends("covering-letter", null, 2);
  expect(stands()).toHaveTextContent(/^Not known/);
  expect(within(line()).getByRole("alert")).toHaveTextContent("paper.yaml cannot be read");
  expect(within(line()).getByText(/from before/)).toBeVisible();
  expect(button(WRITE)).toBeVisible();
});

test("what the person presses while the letter is being read goes before it", async () => {
  const app = await ready({ document: ABLE });
  await app.press("Send it");
  expect(stands()).toHaveTextContent(/^Being read/);
  await app.press("Make the pack");
  const ran = () => app.runs().map(({ params }) => params.command);
  // The engine takes one job at a time in a paper, and says when the app's own has stopped.
  expect(ran().at(-1)).toBe("covering-letter");
  await app.fails(-32800, "stopped");
  await waitFor(() => expect(ran().at(-1)).toBe("submit"));
  await app.ends("submit", said());
  await waitFor(() => expect(ran().at(-1)).toBe("covering-letter"));
  await app.ends("covering-letter", told());
  expect(stands()).toHaveTextContent(/^Done/);
});

test("an engine with no such command has no such line", async () => {
  const app = await ready({ document: CAPABLE });
  await app.press("Send it");
  expect(screen.getAllByRole("heading", { level: 2 }).map((one) => one.textContent)).toEqual([
    "The pack",
  ]);
});

test("the line is one that everybody can use, in every state and language", async () => {
  const app = await sending();
  const look = async () => {
    const { violations } = await axe.run(app.view.container);
    expect(violations).toEqual([]);
    await act(() => i18n.changeLanguage(INVENTED));
    expect(notTranslated(app.view.container)).toEqual([]);
    await act(() => i18n.changeLanguage("en"));
  };
  await look();
  await app.press(BEGIN);
  await look();
  await app.says({ id: app.runs().at(-1)?.id, error: { code: -32002, message: "late" } });
  await app.ends("covering-letter", null, 2);
  await look();
  for (const json of [found([...GAPS, TITLE], { letter: { ...THERE, round: 2 } }), NO_JOURNAL]) {
    await app.press("Look again");
    await app.answers(json);
    await look();
  }
});

const TEXT = `To the editor of An invented journal\n\n[TO BE WRITTEN: why this journal]\n`;

/** The app at the letter, where the paper is written, for who came from "Send it". */
async function atLetter(json: Json = found(GAPS)) {
  const app = await opened(undefined, undefined, ABLE as never);
  const answers = (now: Json) => app.ends("covering-letter", now);
  app.shell.texts.files.set(LETTER, TEXT);
  await app.press("Send it");
  await answers({ ...json });
  await app.press(WRITE);
  // The page follows the letter too, and reads where it stands as the person comes.
  await answers(json);
  await screen.findByRole("heading", { level: 2, name: LETTER });
  return { ...app, answers };
}

test("the letter is opened where the paper is written, with what the journal asks beside it", async () => {
  const app = await atLetter();
  expect(app.editor().given.text).toBe(TEXT);
  expect(file(LETTER)).toHaveAttribute("aria-current", "page");
  expect(line()).toHaveTextContent(
    /^Not done 2 things in it stop the pack\.What stops the pack is among/,
  );
  expect(line()).toHaveTextContent(ASKED.quote);
  // A number that is typed in it is found once it is saved, and no sooner.
  expect(region("Findings in this text")).toHaveTextContent(
    "The live checks do not read the covering letter. It is checked each time you save.",
  );
  await app.user.click(file(MAIN));
  await screen.findByRole("heading", { level: 2, name: MAIN });
  expect(screen.queryByRole("region", { name: "The covering letter" })).toBeNull();
  expect(region("Findings in this text")).not.toHaveTextContent("covering letter");
});

test("what the check finds in the letter stands beside its text, and leads to its place", async () => {
  const app = await atLetter();
  await app.changes({});
  await app.answers(found(GAPS));
  const gap = { ...GAPS[1], severity: "info", line: 3 };
  await app.ends("check", { ok: true, stage: "draft", findings: [gap] });
  await app.ends("next", NEXT);
  const list = await within(region("Findings in this text")).findByRole("list");
  expect(list).toHaveTextContent(WHY);
  expect(within(list).getByRole("button", { name: "Go to it in the text" })).toBeVisible();
});

test("what is typed in the letter is saved as the paper is, and until then both pages say so", async () => {
  const app = await atLetter();
  const typed = TEXT.replace("[TO BE WRITTEN: why this journal]", "It is about age.");
  await app.type(typed);
  expect(line()).toHaveTextContent(/You typed something in the letter that is not saved/);
  await app.press("Back to “Send it”");
  await app.answers(found(GAPS));
  expect(line()).toHaveTextContent(/You typed something in the letter that is not saved/);
  await app.press(WRITE);
  await app.answers(found(GAPS));
  await app.press("Save");
  await waitFor(() => expect(app.shell.texts.files.get(LETTER)).toBe(typed));
  expect(line()).not.toHaveTextContent(/is not saved/);
  await app.changes({});
  await app.answers(told());
  expect(line()).toHaveTextContent(/^Done/);
});

test("who leaves the page comes back to the text as it was, with no letter beside it", async () => {
  const app = await atLetter();
  await app.press("Back to the project");
  await app.press("Write");
  await screen.findByRole("heading", { level: 2, name: LETTER });
  expect(screen.queryByRole("region", { name: "The covering letter" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Back to “Send it”" })).toBeNull();
});

test("the page of the letter is one that everybody can use, in every language", async () => {
  const app = await atLetter();
  await app.type(`${TEXT} `);
  const { violations } = await axe.run(app.view.container);
  expect(violations).toEqual([]);
  await act(() => i18n.changeLanguage(INVENTED));
  const beside = app.view.container.querySelector(".asked");
  expect(beside && notTranslated(beside)).toEqual([]);
});
