// The statement on the use of AI, from its page to its place in the text.

import "vscode-jsonrpc/node";
import { act, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { i18n } from "../../src/i18n/index.ts";
import { ALL_SAID, DECLARES } from "../support/ai-use.ts";
import { ASSISTANT, begins, noAssistant, StandInEngine } from "../support/assistant.ts";
import { CAPABLE as ANSWERS, point, round, said } from "../support/respond.ts";
import { AT_FIRST, CAPABLE, file, opened, readable, THEIRS } from "../support/write-page.tsx";
import { MAIN, MORE, refused } from "../support/writing.ts";

const CODE = "{{statement.ai_use}}";
const words = (key: string, given = {}) => i18n.t(`write.statement.${key}` as "name", given);
const PUT = () => words("put");
const question = () => screen.findByRole("alertdialog");

/** The person has declared, and goes from there to the text. */
async function came(written = CODE, format = "markdown", assistant = noAssistant()) {
  const answers = ANSWERS.commands.filter(
    ({ name }) => name === "respond",
  ) as typeof CAPABLE.commands;
  const can = {
    ...CAPABLE,
    commands: [...CAPABLE.commands, DECLARES, ...answers],
    assistant: ASSISTANT,
  };
  const app = await opened(undefined, undefined, can, assistant);
  app.shell.texts.format = format;
  await app.press("How AI was used");
  const statement = { ...ALL_SAID.statement, written };
  await app.ends("review", { schema: "manuscript-guard/ai-use/1", ...ALL_SAID, statement });
  await app.press("Put it in the text");
  await screen.findByRole("heading", { level: 2, name: MAIN });
  /** The person clicks there in the text. */
  const clicks = (at: number) => {
    app.editor().selected = [at, at];
  };
  return { ...app, clicks };
}

test("the place is shown first, and on a yes the statement stands there on a line of its own", async () => {
  const app = await came();
  await readable(app.view.container);
  app.clicks(3);
  await app.press(PUT());
  const asked = await question();
  expect(asked).toHaveAccessibleName(words("title"));
  expect(asked).toHaveTextContent(`${words("behind")}# Methods${words("before")}We counted.`);
  expect(asked).toHaveTextContent(CODE);
  await readable(document.body);
  expect(app.editor().text).toBe(AT_FIRST);
  await app.press(words("yes"));
  expect(app.editor().text).toBe(`# Methods\n\n${CODE}\n\nWe counted.\n`);
  // The person goes on in the text, which is theirs to save.
  await waitFor(() => expect(app.editor().focused).toBe(1));
  expect(screen.queryByRole("button", { name: PUT() })).toBeNull();
  expect(screen.getByText(/^Not saved yet/)).toBeInTheDocument();
  expect(app.shell.texts.files.get(MAIN)).toBe(AT_FIRST);
});

test("on a no nothing is put, and another place can be chosen", async () => {
  const app = await came();
  app.clicks(3);
  await app.press(PUT());
  await question();
  await app.press(words("no"));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(app.editor().text).toBe(AT_FIRST);
  await waitFor(() => expect(screen.getByRole("button", { name: PUT() })).toHaveFocus());
  app.clicks(AT_FIRST.length - 1);
  await app.press(PUT());
  expect(await question()).toHaveTextContent(`${words("behind")}We counted.${words("last")}`);
});

test("at the start of a file it says so", async () => {
  const app = await came();
  await app.type("\n\nOne.\n");
  app.clicks(0);
  await app.press(PUT());
  expect(await question()).toHaveTextContent(`${words("first")}${words("before")}One.`);
  await app.press(words("yes"));
  expect(app.editor().text).toBe(`${CODE}\n\nOne.\n`);
});

test("a text that changed since is asked about again, and nothing is put where nobody was shown", async () => {
  const app = await came();
  app.clicks(3);
  await app.press(PUT());
  await question();
  // A co-author's file comes in, with another part on top.
  const now = `# Aims\n\nTo count.\n\n${AT_FIRST}`;
  await app.changes({ [MAIN]: now });
  expect(screen.queryByText(words("changed"))).toBeNull();
  await app.press(words("yes"));
  expect(app.editor().text).toBe(now);
  const asked = await question();
  expect(within(asked).getByRole("alert")).toHaveTextContent(words("changed"));
  expect(asked).toHaveTextContent(`${words("behind")}# Aims${words("before")}To count.`);
  await readable(document.body);
  await app.press(words("yes"));
  expect(app.editor().text).toBe(`# Aims\n\n${CODE}\n\nTo count.\n\n${AT_FIRST}`);
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
});

test("nor where the cursor alone is elsewhere, in the same text", async () => {
  const app = await came();
  app.clicks(3);
  await app.press(PUT());
  await question();
  await app.changes({ [MAIN]: `More.\n\n${AT_FIRST}` });
  await app.changes({ [MAIN]: AT_FIRST });
  app.clicks(AT_FIRST.length - 1);
  await app.press(words("yes"));
  expect(app.editor().text).toBe(`# Methods\n\n${CODE}\n\nWe counted.\n`);
});

test("where the text that changed has no place for it, the page says so", async () => {
  const app = await came();
  app.clicks(3);
  await app.press(PUT());
  await question();
  const now = `---\ntitle: One\n---\n\n${AT_FIRST}`;
  await app.changes({ [MAIN]: now });
  await app.press(words("yes"));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(screen.getByRole("alert")).toHaveTextContent(words("nowhere"));
  expect(app.editor().text).toBe(now);
  // Asked anew, it does not say that the text was changed.
  app.clicks(now.length - 1);
  await app.press(PUT());
  expect(await question()).toHaveTextContent("We counted.");
  expect(screen.queryByText(words("changed"))).toBeNull();
});

test("where nothing is printed there is no question, and the page says why", async () => {
  const app = await came();
  await app.type("---\ntitle: One\n---\n\nTwo.\n");
  app.clicks(0);
  await app.press(PUT());
  expect(screen.getByRole("alert")).toHaveTextContent(words("nowhere"));
  expect(screen.queryByRole("alertdialog")).toBeNull();
  app.clicks(24);
  await app.press(PUT());
  expect(await question()).toHaveTextContent("Two.");
  expect(screen.queryByText(words("nowhere"))).toBeNull();
});

test("it goes with the person to another file, and is put in one alone", async () => {
  const app = await came();
  await app.user.click(file(MORE));
  await screen.findByRole("heading", { level: 2, name: MORE });
  await app.press(PUT());
  await question();
  await app.press(words("yes"));
  expect(app.editor().text).toContain(CODE);
  expect(app.made[0]?.text).toBe(AT_FIRST);
  await waitFor(() => expect(screen.queryByText(words("says"))).toBeNull());
});

test("a statement that somebody writes by hand is not put there again", async () => {
  const app = await came();
  await app.type(`${AT_FIRST}\n{{ statement.ai_use }}\n`);
  expect(screen.getByText(words("has", { file: MAIN }))).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: PUT() })).toBeNull();
  // Nor in another file, with that one not saved.
  await app.user.click(file(MORE));
  await screen.findByRole("heading", { level: 2, name: MORE });
  expect(screen.getByText(words("has", { file: MAIN }))).toBeInTheDocument();
  await app.press(words("close"));
  expect(screen.queryByText(words("has", { file: MAIN }))).toBeNull();
});

test("nor where it was typed since the page last said so", async () => {
  const app = await came();
  await app.type(`${AT_FIRST}More.\n`);
  await app.type(`${AT_FIRST}\n${CODE}\n`);
  await app.press(PUT());
  expect(await screen.findByText(words("has", { file: MAIN }))).toBeInTheDocument();
  expect(screen.queryByRole("alertdialog")).toBeNull();
  // Once it is taken out there is a place for it again, and no question that nobody asked for.
  await app.type(`${AT_FIRST}More.\n`);
  await app.press("Save");
  expect(await app.button(PUT())).toBeInTheDocument();
  expect(screen.queryByRole("alertdialog")).toBeNull();
});

test("a file of another format takes none", async () => {
  const app = await came("\\mg{statement.ai_use}");
  expect(screen.getByText(words("other_format"))).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: PUT() })).toBeNull();
  expect(app.editor().text).toBe(AT_FIRST);
});

test("in LaTeX it is put as LaTeX has it", async () => {
  const app = await came("\\mg{statement.ai_use}", "latex");
  await app.type("\\begin{document}\nOne.\n\\end{document}\n");
  app.clicks(18);
  await app.press(PUT());
  await question();
  await app.press(words("yes"));
  expect(app.editor().text).toBe(
    "\\begin{document}\nOne.\n\n\\mg{statement.ai_use}\n\n\\end{document}\n",
  );
});

test("while the person chooses between two versions nothing is put in either", async () => {
  const app = await came();
  await app.type(`${AT_FIRST}More.\n`);
  await app.changes({ [MAIN]: THEIRS });
  await app.press(i18n.t("write.see_both"));
  expect(screen.queryByRole("button", { name: PUT() })).toBeNull();
});

test("who does not want it now is not asked again", async () => {
  const app = await came();
  await app.press(words("not_now"));
  expect(screen.queryByText(words("says"))).toBeNull();
  await act(async () => {});
  await app.press("Back to the project");
  await app.press("Write");
  expect(within(app.view.container).queryByText(words("says"))).toBeNull();
});

test("who comes to the text another way is not asked where it goes", async () => {
  const app = await came();
  expect(screen.getByText(words("says"))).toBeInTheDocument();
  await app.press("Back to the project");
  await app.press("Write");
  await screen.findByRole("heading", { level: 2, name: MAIN });
  expect(screen.queryByText(words("says"))).toBeNull();
});

test("nor who comes to it for a point of a reviewer", async () => {
  const app = await came();
  expect(screen.getByText(words("says"))).toBeInTheDocument();
  await app.press("Back to the project");
  await app.press("Answer the reviewers");
  const reviewers = [{ id: "reviewer-1", points: [point("1.1")] }];
  await app.ends("respond", said([round(1, { reviewers })]));
  await app.press("Go to the text");
  await screen.findByRole("heading", { level: 2, name: MAIN });
  expect(screen.getByRole("region", { name: "The point you came from" })).toBeInTheDocument();
  expect(screen.queryByText(words("says"))).toBeNull();
});

test("nor who comes to it from the assistant, with a text that could not be saved", async () => {
  const engine = new StandInEngine();
  const assistant = noAssistant(engine);
  const app = await came(CODE, "markdown", assistant);
  await act(() => begins(assistant, engine));
  await app.type("Not saved.");
  await app.press("Back to the project");
  await app.press("Ask the assistant");
  app.shell.texts.instead.set("text/save", refused(-32603, "the disk is full"));
  await app.user.type(screen.getByRole("textbox"), "one");
  await app.press("Save and send");
  await app.press("Go to the text");
  await screen.findByRole("heading", { level: 2, name: MAIN });
  expect(screen.queryByText(words("says"))).toBeNull();
});
