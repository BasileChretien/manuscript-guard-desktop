import "vscode-jsonrpc/node";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, expect, test, vi } from "vitest";
import { App } from "../../src/App.tsx";
import { Audit } from "../../src/audit/audit.ts";
import { Builds } from "../../src/build/build.ts";
import { Desk } from "../../src/commands/desk.ts";
import { Session } from "../../src/engine/session.ts";
import { i18n } from "../../src/i18n/index.ts";
import { Panel } from "../../src/panel/panel.ts";
import { Project, type Said } from "../../src/project/project.ts";
import { Recent } from "../../src/project/recent.ts";
import { Turns } from "../../src/project/turns.ts";
import { Providers } from "../../src/settings/providers.ts";
import { Writing } from "../../src/write/writing.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import { StandInKeys } from "../support/keys.ts";
import { command, DOCUMENT, FILES, KEPT, StandInShell } from "../support/shell.ts";
import { editors, left, MAIN, MORE, ROOT, StandInFolder } from "../support/writing.ts";

const CAPABLE = {
  ...DOCUMENT,
  commands: [
    ...DOCUMENT.commands,
    command("next", "say what to do now"),
    { ...command("build", "produce the .docx"), effects: [] },
  ],
};
const NEXT = {
  schema: "manuscript-guard/next/2",
  root: ROOT,
  project: { kind: "project", error: null },
  stage: { current: "draft", description: "writing" },
  notes: [],
  actions: [],
};
const FOUND = { ok: true, stage: "draft", findings: [] };
const AT_FIRST = "# Methods\n\nWe counted.\n";
const TYPED = "# Methods\n\nWe counted everybody.\n";
const THEIRS = "# Methods\n\nWe counted.\n\nThen we asked.\n";

/** The app at the page of a project that was opened, with a paper whose text is in the test's hands. */
async function opened(folder = new StandInFolder()) {
  const shell = new StandInShell();
  shell.document = CAPABLE;
  const session = new Session(shell);
  const turns = new Turns(session);
  const watched: ((said: Said) => void)[] = [];
  const watcher = {
    watch: async (_folder: string, _whole: boolean, says: (said: Said) => void) => {
      watched.push(says);
    },
    leave: async () => {},
  };
  const project = new Project(turns, watcher);
  const documents = { open: async () => {}, show: async () => {} };
  const providers = new Providers(session, new StandInKeys());
  const { edit, made } = editors();
  const view = render(
    <App
      session={session}
      desk={new Desk(turns)}
      audit={new Audit(new Desk(turns), FILES)}
      project={project}
      builds={new Builds(new Desk(turns), documents, project)}
      writing={new Writing(session, folder.unsaved, folder.aside, edit)}
      recent={new Recent(KEPT)}
      drops={() => {}}
      choose={{ file: async () => null, folder: async () => ROOT, newFile: async () => null }}
      providers={providers}
      panel={new Panel(session, providers)}
    />,
  );
  const user = userEvent.setup();
  const button = (name: string | RegExp) => screen.findByRole("button", { name });
  const press = async (name: string | RegExp) => user.click(await button(name));
  const runs = () =>
    shell.latest.sent.map((one) => JSON.parse(one)).filter(({ method }) => method === "run");
  const ends = async (name: string, json: unknown) => {
    await waitFor(() => expect(runs().at(-1)?.params.command).toBe(name));
    const message = { jsonrpc: "2.0", id: runs().at(-1)?.id, result: { exit: 0, line: [], json } };
    await act(async () => shell.latest.say({ kind: "message", text: JSON.stringify(message) }));
  };
  await press("Open a project");
  await user.type(screen.getByLabelText(/^The project’s folder/), ROOT);
  await press("Open the project");
  await ends("next", NEXT);
  await ends("check", FOUND);
  const editor = () => {
    const last = made.at(-1);
    if (!last) throw new Error("no editor was made");
    return last;
  };
  const type = async (text: string) => act(async () => editor().type(text));
  const changes = async (files: Record<string, string | null>) => {
    for (const [file, text] of Object.entries(files)) {
      if (text === null) shell.texts.files.delete(file);
      else shell.texts.files.set(file, text);
    }
    await act(async () => watched.at(-1)?.("changing"));
    await act(async () => watched.at(-1)?.("still"));
  };
  return { view, user, button, press, runs, ends, editor, type, changes, shell, folder, made };
}

/** The same, at the page where the paper is written. */
async function writing(folder?: StandInFolder) {
  const app = await opened(folder);
  await app.press("Write");
  await screen.findByRole("heading", { level: 2, name: MAIN });
  return app;
}

const file = (name: string | RegExp) =>
  within(screen.getByRole("navigation", { name: "The files of the paper’s text" })).getByRole(
    "button",
    { name },
  );
const SAVED = "All of this text is saved.";
const UNSAVED = /^Not saved yet/;

async function readable(container: Element) {
  const { violations } = await axe.run(container, {
    // jsdom draws nothing, so no colour can be measured in it; the app's own test does.
    rules: { "color-contrast": { enabled: false } },
  });
  expect(violations).toEqual([]);
}

afterEach(() => i18n.changeLanguage("en"));

test("the text is shown, typed in and saved, and the page says each time whether it is saved", async () => {
  const app = await writing();
  expect(screen.getByRole("heading", { level: 1, name: "Write" })).toHaveFocus();
  expect(file(MAIN)).toHaveAttribute("aria-current", "page");
  expect(app.editor().given).toMatchObject({ label: `The text of ${MAIN}`, format: "markdown" });
  expect(screen.getByText(SAVED)).toHaveRole("status");
  expect(await app.button("Save")).toHaveAttribute("aria-disabled", "true");
  await app.type(TYPED);
  expect(screen.getByText(UNSAVED)).toBeInTheDocument();
  expect(file(/Not saved$/)).toHaveTextContent(MAIN);
  await readable(app.view.container);
  await app.press("Save");
  expect(await screen.findByText(SAVED)).toBeInTheDocument();
  expect(app.shell.texts.files.get(MAIN)).toBe(TYPED);
  expect(file(MAIN)).toHaveAccessibleName(MAIN);
});

test("Ctrl+S saves from anywhere on the page, and no other page", async () => {
  const app = await writing();
  await app.type(TYPED);
  file(/^manuscript\/main/).focus();
  await app.user.keyboard("{Control>}s{/Control}");
  expect(await screen.findByText(SAVED)).toBeInTheDocument();
  await app.type(AT_FIRST);
  // On a Russian keyboard that key writes another letter.
  await app.user.keyboard("{Control>}[KeyS]{/Control}");
  await act(async () => {
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ы", code: "KeyS", ctrlKey: true, cancelable: true }),
    );
  });
  await waitFor(() => expect(app.shell.texts.files.get(MAIN)).toBe(AT_FIRST));
  await app.type(TYPED);
  await app.press("Back to the project");
  await app.user.keyboard("{Control>}s{/Control}");
  expect(app.shell.texts.files.get(MAIN)).toBe(AT_FIRST);
});

test("what is typed is there when the person comes back, and the project says that it is not saved", async () => {
  const app = await writing();
  await app.type(TYPED);
  await app.press("Back to the project");
  expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
  const note = screen.getByText("Not all of the text is saved").closest(".note");
  expect(note).toHaveTextContent(MAIN);
  await app.press("All tools");
  await app.press("Your project");
  await app.press("Go to the text");
  expect(await screen.findByText(UNSAVED)).toBeInTheDocument();
  expect(app.editor().text).toBe(TYPED);
  expect(app.made).toHaveLength(1);
});

test("another file is opened from the list, and the person is in its text", async () => {
  const app = await writing();
  await app.user.click(file(MORE));
  await screen.findByRole("heading", { level: 2, name: MORE });
  expect(app.made).toHaveLength(2);
  expect(app.editor()).toMatchObject({ text: "# More\n", focused: 1 });
  expect(file(MORE)).toHaveAttribute("aria-current", "page");
  expect(file(MAIN)).toHaveAttribute("aria-current", "false");
});

test("files that are not edited here are named with why, and so is a script that may write one", async () => {
  const app = await opened();
  app.shell.texts.leftOut = [
    { file: "manuscript/tables/t1.md", why: "analysis", script: "analysis/02_tables.R" },
    { file: "manuscript/away.md", why: "link", script: null },
    { file: "manuscript/new.md", why: "a later reason", script: null },
  ];
  app.shell.texts.namedBy = "analysis/03.R";
  await app.press("Write");
  const list = (await screen.findByText("3 files that are not edited here")).closest("details");
  expect(list).toHaveTextContent(/t1\.md.*02_tables\.R writes it/);
  expect(list).toHaveTextContent(/away\.md.*a link to a file outside/);
  expect(list).toHaveTextContent(/new\.md.*has no words for/);
  expect(screen.getByText(/^The script analysis\/03\.R names this file/)).toBeInTheDocument();
});

test("why a text was not saved is said, in the engine's words where it has some", async () => {
  const app = await writing();
  await app.type(TYPED);
  const said = "Word holds the file";
  app.shell.texts.instead.set("text/save", { kind: "refused", code: -32004, said, data: null });
  await app.press("Save");
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("The text was not saved. It is still here.");
  expect(within(alert).getByText(said)).toHaveAttribute("data-from", "engine");
  expect(screen.getByText(UNSAVED)).toBeInTheDocument();
  await app.press("Save");
  expect(await screen.findByText(SAVED)).toBeInTheDocument();
  expect(screen.queryByRole("alert")).toBeNull();
});

test("an engine that lists no file says why, and one that has none says so", async () => {
  const app = await opened();
  const said = "paper.yaml, line 3: a value is missing";
  app.shell.texts.instead.set("text/files", { kind: "refused", code: -32602, said, data: null });
  await app.press("Write");
  expect(await screen.findByRole("alert")).toHaveTextContent(said);
  app.shell.texts.files.clear();
  await app.press("Back to the project");
  await app.press("Write");
  expect(await screen.findByText(/^There is no file of the paper’s text/)).toBeInTheDocument();
});

test("somebody else's change is shown, said, and can be looked at", async () => {
  const app = await writing();
  await app.changes({ [MAIN]: THEIRS });
  expect(await screen.findByText(/^This file was changed outside the app\. You had/)).toHaveRole(
    "status",
  );
  expect(app.editor().text).toBe(THEIRS);
  expect(screen.getByText(SAVED)).toBeInTheDocument();
  await app.press("Show what changed");
  const [place] = screen.getAllByRole("listitem").filter((one) => one.closest(".places"));
  expect(place).toHaveTextContent("Line 4");
  expect(place).toHaveTextContent(/Now:.*Then we asked\./);
  expect(within(place as HTMLElement).getByText("Nothing here")).toBeInTheDocument();
  await readable(app.view.container);
  await app.press("I have seen it");
  expect(screen.queryByText(/^This file was changed outside/)).toBeNull();
  expect(app.editor().focused).toBeGreaterThan(0);
});

test("with text unsaved, the person chooses between the two versions, one place at a time", async () => {
  const app = await writing();
  await app.type(TYPED);
  await app.changes({ [MAIN]: THEIRS });
  expect(await screen.findByRole("alert")).toHaveTextContent(/^This file was changed outside/);
  expect(app.editor().text).toBe(TYPED);
  expect(await app.button("Save")).toHaveAttribute("aria-disabled", "true");
  expect(screen.getByText(/^Nothing is saved until you have answered/)).toBeInTheDocument();
  await app.press("See the two versions");
  expect(
    screen.getByRole("heading", { level: 1, name: "Two versions of this text" }),
  ).toHaveFocus();
  await readable(app.view.container);
  const places = screen.getAllByRole("radiogroup");
  expect(places).toHaveLength(2);
  await app.press("Take what I chose");
  expect(screen.getByRole("alert")).toHaveTextContent("Choose at each place first.");
  expect(within(places[0] as HTMLElement).getAllByRole("radio")[0]).toHaveFocus();
  const choose = (place: number, name: RegExp) =>
    app.user.click(within(places[place] as HTMLElement).getByRole("radio", { name }));
  await choose(0, /^What you typed/);
  await choose(1, /^What the file says/);
  await app.press("Take what I chose");
  expect(await screen.findByText(UNSAVED)).toBeInTheDocument();
  expect(app.editor().text).toBe("# Methods\n\nWe counted everybody.\n\nThen we asked.\n");
  expect(app.editor().focused).toBeGreaterThan(0);
  // Both versions are among those that are kept.
  expect(app.folder.texts.versions).toHaveLength(2);
  await app.press("Save");
  expect(await screen.findByText(SAVED)).toBeInTheDocument();
});

test("the choice can wait, and then be of all at once", async () => {
  const app = await writing();
  await app.type(TYPED);
  await app.changes({ [MAIN]: THEIRS });
  await app.press("See the two versions");
  await app.press("Go on writing, and choose later");
  expect(app.editor().host).not.toBeNull();
  await app.press("See the two versions");
  await app.press("Take all of the file");
  expect(await screen.findByText(SAVED)).toBeInTheDocument();
  expect(app.editor().text).toBe(THEIRS);
  const kept = (await screen.findByText("1 version kept for you")).closest("details");
  expect(kept).toHaveTextContent(/What you had typed, kept on December 27, 2026/);
  expect(kept).toHaveTextContent("We counted everybody.");
});

test("a version that is kept can be copied, and deleted", async () => {
  const folder = new StandInFolder();
  const version = { ...left(TYPED, AT_FIRST), whose: "mine" as const };
  folder.versions = [version, { ...version, project: "C:\\papers\\other", kept: 1 }];
  const app = await writing(folder);
  await app.user.click(await screen.findByText("1 version kept for you"));
  await app.press("Copy the text");
  expect(await screen.findByText("Copied.")).toBeInTheDocument();
  expect(await navigator.clipboard.readText()).toBe(TYPED);
  vi.spyOn(navigator.clipboard, "writeText").mockRejectedValueOnce(new Error("no"));
  await app.press("Copy the text");
  expect(await screen.findByText(/^It could not be copied/)).toBeInTheDocument();
  await app.press("Delete this version");
  await waitFor(() => expect(screen.queryByText(/kept for you/)).toBeNull());
  expect(folder.versions).toHaveLength(1);
});

test("text whose file is gone stays, and can be closed and kept", async () => {
  const app = await writing();
  await app.type(TYPED);
  await app.changes({ [MAIN]: null });
  expect(await screen.findByRole("alert")).toHaveTextContent(/^This file is no longer there/);
  expect(app.editor().text).toBe(TYPED);
  await readable(app.view.container);
  await app.press("Close this text");
  expect(await screen.findByText("1 version kept for you")).toBeInTheDocument();
  expect(screen.queryByRole("heading", { level: 2, name: MAIN })).toBeNull();
});

test("where such a file is back, somebody who writes on is not taken from the text", async () => {
  const app = await writing();
  await app.type(TYPED);
  await app.changes({ [MAIN]: THEIRS });
  await app.press("See the two versions");
  await app.changes({ [MAIN]: null });
  expect(await screen.findByText(/^This file is no longer there/)).toBeInTheDocument();
  expect(app.editor().host).not.toBeNull();
  await app.changes({ [MAIN]: THEIRS });
  expect(await app.button("See the two versions")).toBeInTheDocument();
  expect(app.editor().host).not.toBeNull();
});

test("where the file of text from before is back, somebody who types on it stays in the text", async () => {
  const folder = new StandInFolder();
  folder.copies = [left(TYPED, AT_FIRST)];
  const app = await writing(folder);
  await screen.findByRole("heading", { name: "Text you had not saved" });
  await app.changes({ [MAIN]: null });
  await screen.findByText(/^This file is no longer there/);
  await app.type(`${TYPED}And more.\n`);
  await app.changes({ [MAIN]: THEIRS });
  const see = await app.button("See the two versions");
  expect(app.editor().host).not.toBeNull();
  await app.user.click(see);
  await screen.findByRole("heading", { name: "Two versions of this text" });
  await app.press("Go on writing, and choose later");
  expect(app.editor().host).not.toBeNull();
  expect(app.editor().text).toBe(`${TYPED}And more.\n`);
});

test("text whose file has another name now is in the list, and both pages lead to it", async () => {
  const app = await writing();
  await app.user.click(file(MORE));
  await screen.findByRole("heading", { level: 2, name: MORE });
  await app.type("# More of it\n");
  await app.changes({ [MORE]: null, "manuscript/renamed.md": "# More\n" });
  await app.user.click(file(MAIN));
  await screen.findByRole("heading", { level: 2, name: MAIN });
  const gone = within(
    screen.getByRole("list", { name: "Open here, and no longer in the paper’s text" }),
  ).getByRole("button");
  expect(gone).toHaveAccessibleName(`${MORE} Not saved`);
  await readable(app.view.container);
  await app.user.click(gone);
  await screen.findByRole("heading", { level: 2, name: MORE });
  expect(app.editor().text).toBe("# More of it\n");
  await app.user.click(file(MAIN));
  await app.press("Back to the project");
  await app.press("Go to the text");
  expect(await screen.findByRole("heading", { level: 2, name: MORE })).toBeInTheDocument();
  // A build cannot save it, and leads to it as well.
  await app.user.click(file(MAIN));
  await app.press("Back to the project");
  await app.press("Build the paper");
  await app.press("Save and build it");
  await app.press("Go to the text");
  expect(await screen.findByRole("heading", { level: 2, name: MORE })).toBeInTheDocument();
  await app.press("Close this text");
  await waitFor(() =>
    expect(screen.queryByRole("list", { name: /^Open here, and no longer/ })).toBeNull(),
  );
  await app.press("Back to the project");
  // The checks that followed the change come before it.
  await app.ends("check", FOUND);
  await app.ends("next", NEXT);
  await app.press("Build the paper");
  await app.press("Build it");
  await waitFor(() => expect(app.runs().at(-1)?.params.command).toBe("build"));
});

test("a change that cannot be read is no save that failed, and the page does not say that all is saved", async () => {
  const app = await writing();
  const said = "it is not UTF-8";
  app.shell.texts.instead.set("text/read", { kind: "refused", code: -32602, said, data: null });
  await app.changes({ [MAIN]: "\ufffd" });
  const note = (await screen.findByText(/^This file was changed outside the app, and/)).closest(
    ".note",
  );
  expect(within(note as HTMLElement).getByText(said)).toHaveAttribute("data-from", "engine");
  expect(screen.queryByText(/^The text was not saved/)).toBeNull();
  expect(screen.queryByText(SAVED)).toBeNull();
  expect(screen.getByText(/^Nothing is saved while the file cannot be read/)).toHaveRole("status");
  await readable(app.view.container);
  app.shell.texts.files.set(MAIN, THEIRS);
  await app.press("Look again");
  expect(await screen.findByText(SAVED)).toBeInTheDocument();
  expect(app.editor().text).toBe(THEIRS);
  expect(screen.queryByText(/cannot be read/)).toBeNull();
});

test("looked at again, a file that cannot be read yet is said to be that, and one that can leads to the text", async () => {
  const app = await writing();
  app.shell.texts.held.add(MAIN);
  app.shell.texts.files.delete(MAIN);
  await app.changes({ [MAIN]: null });
  await app.changes({ [MAIN]: THEIRS });
  await screen.findByText(/^This file was changed outside the app, and/);
  const still = "The app has looked again. The file still cannot be read.";
  expect(screen.queryByText(still)).toBeNull();
  let look = () => {};
  const hold = () =>
    app.shell.texts.holds.set("text/files", new Promise<void>((done) => (look = done)));
  for (let time = 0; time < 2; time++) {
    hold();
    await app.press("Look again");
    // Said anew each time, or nobody who listens would hear it the second time.
    expect(await screen.findByText("The app is looking again.")).toHaveRole("status");
    expect(screen.queryByText(still)).toBeNull();
    await act(async () => look());
    expect(await screen.findByText(still)).toHaveRole("status");
    expect(await app.button("Look again")).toHaveFocus();
  }
  await readable(app.view.container);
  app.shell.texts.held.clear();
  expect(app.editor().focused).toBe(0);
  hold();
  await app.press("Look again");
  await act(async () => look());
  await waitFor(() => expect(screen.queryByText(/cannot be read/)).toBeNull());
  expect(app.editor().focused).toBe(1);
});

test("somebody who has gone elsewhere while the app looks again is not taken to the text", async () => {
  const app = await writing();
  app.shell.texts.held.add(MAIN);
  await app.changes({ [MAIN]: null });
  await app.changes({ [MAIN]: THEIRS });
  await screen.findByText(/^This file was changed outside the app, and/);
  app.shell.texts.held.clear();
  let look = () => {};
  app.shell.texts.holds.set("text/files", new Promise<void>((done) => (look = done)));
  await app.press("Look again");
  const back = await app.button("Back to the project");
  act(() => back.focus());
  await act(async () => look());
  await waitFor(() => expect(screen.queryByText(/cannot be read/)).toBeNull());
  expect(back).toHaveFocus();
  expect(app.editor().focused).toBe(0);
});

test("what is said of a change stays true once more is typed", async () => {
  const app = await writing();
  await app.changes({ [MAIN]: THEIRS });
  await screen.findByText(/^This file was changed outside the app\. You had/);
  await app.type(`${THEIRS}\nMore.\n`);
  expect(await screen.findByText(UNSAVED)).toBeInTheDocument();
  expect(screen.queryByText(/is now what the file says/)).toBeNull();
  expect(screen.getByText(/was replaced by what the file said then/)).toBeInTheDocument();
});

test("text from before the app ended is said on the project's page, and offered on its own", async () => {
  const folder = new StandInFolder();
  folder.copies = [left(TYPED, AT_FIRST), left("Lost.\n", "", "manuscript/gone.md")];
  folder.unread = 1;
  const app = await opened(folder);
  const note = (await screen.findByText("Not all of the text is saved")).closest(".note");
  expect(note).toHaveTextContent(MAIN);
  expect(note).toHaveTextContent("manuscript/gone.md");
  expect(screen.getByText(/^The app cannot read 1 copy of text/)).toBeInTheDocument();
  await app.press("Go to the text");
  expect(
    await screen.findByRole("heading", { level: 1, name: "Text you had not saved" }),
  ).toBeInTheDocument();
  expect(screen.getByText(/^This was typed on December 27, 2026/)).toBeInTheDocument();
  expect(app.made).toHaveLength(0);
  await readable(app.view.container);
  expect(screen.getByText("1 version kept for you").closest("details")).toHaveTextContent("Lost.");
  await app.press("Take back all I typed");
  expect(await screen.findByText(UNSAVED)).toBeInTheDocument();
  expect(app.editor().text).toBe(TYPED);
  await app.press("Delete this version");
  await waitFor(() => expect(screen.queryByText(/kept for you/)).toBeNull());
});

test("while another program has a copy, the person is asked before the text is opened", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 100 });
  try {
    const folder = new StandInFolder();
    folder.busy = 1;
    const app = await opened(folder);
    await act(() => vi.advanceTimersByTimeAsync(6000));
    expect(screen.getByText(/because another program has it open/)).toBeInTheDocument();
    await app.press("Write");
    const asks = (await screen.findByText(/^This is often an antivirus/)).closest("[role=alert]");
    expect(asks).toHaveTextContent(/what is in the copy can be lost/);
    expect(app.made).toHaveLength(0);
    await readable(app.view.container);
    await app.press("Look again");
    expect(screen.getByText("The app is looking again.")).toBeInTheDocument();
    Object.assign(folder, { copies: [left(TYPED, AT_FIRST)], busy: 0 });
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(
      await screen.findByRole("heading", { level: 1, name: "Text you had not saved" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/because another program has/)).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});

test("where the copies cannot be had, no text opens until the person says so", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 100 });
  try {
    const folder = new StandInFolder();
    folder.copies = [left(TYPED, AT_FIRST)];
    folder.failure = { code: "not-kept", quoted: "no access" };
    const app = await opened(folder);
    await app.press("Write");
    await act(() => vi.advanceTimersByTimeAsync(6000));
    const asks = (await screen.findByText(/^Look again first/)).closest("[role=alert]");
    expect(within(asks as HTMLElement).getByText("no access")).toHaveAttribute(
      "data-from",
      "outside",
    );
    expect(app.made).toHaveLength(0);
    await readable(app.view.container);
    await app.press("Look again");
    folder.failure = undefined;
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(
      await screen.findByRole("heading", { level: 1, name: "Text you had not saved" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/could not look for text/)).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});

test("the text can be opened without a copy that another program has, and takes the focus", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 100 });
  try {
    const folder = new StandInFolder();
    folder.busy = 2;
    const app = await opened(folder);
    await app.press("Write");
    await act(() => vi.advanceTimersByTimeAsync(6000));
    await app.press("Open the text without it");
    await waitFor(() => expect(app.made).toHaveLength(1));
    expect(app.editor().focused).toBe(1);
    expect(screen.queryByText(/because another program has/)).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});

test("where no copy can be kept, that is said while something is unsaved", async () => {
  const folder = new StandInFolder();
  const app = await writing(folder);
  folder.failure = { code: "not-kept", quoted: "the disk is full" };
  await app.type(TYPED);
  const alert = await screen.findByText(/^The app cannot keep a copy/, {}, { timeout: 5000 });
  expect(alert).toHaveTextContent("the disk is full");
});

test("a build saves the text first, and does not start where it cannot", async () => {
  const app = await writing();
  await app.type(TYPED);
  await app.press("Back to the project");
  await app.press("Build the paper");
  expect(screen.getByText(/^There is text you typed and have not saved/)).toBeInTheDocument();
  const before = app.runs().length;
  app.shell.texts.instead.set("text/save", {
    kind: "refused",
    code: -32004,
    said: "held",
    data: 0,
  });
  await app.press("Save and build it");
  expect(await screen.findByRole("alert")).toHaveTextContent(/so nothing was built/);
  expect(app.runs()).toHaveLength(before);
  await app.press("Save and build it");
  await waitFor(() => expect(app.runs().at(-1)?.params.command).toBe("build"));
  expect(app.shell.texts.files.get(MAIN)).toBe(TYPED);
  expect(screen.queryByText(/^There is text you typed/)).toBeNull();
  expect(screen.queryByRole("alert")).toBeNull();
});

test("the engine stops while somebody writes, and the text is there once another runs", async () => {
  const app = await writing();
  await app.type(TYPED);
  await act(async () => app.shell.latest.say({ kind: "ended", status: 1, broken: null }));
  await app.press("Start the engine again");
  expect(await screen.findByRole("heading", { level: 1, name: "Write" })).toBeInTheDocument();
  expect(await screen.findByText(UNSAVED)).toBeInTheDocument();
  expect(app.editor().text).toBe(TYPED);
  await app.press("Save");
  expect(await screen.findByText(SAVED)).toBeInTheDocument();
});

test("it says nothing that is not in the catalogue, but what is the person's or the engine's", async () => {
  await i18n.changeLanguage(INVENTED);
  try {
    const folder = new StandInFolder();
    folder.copies = [left(TYPED, AT_FIRST)];
    folder.versions = [{ ...left(TYPED, AT_FIRST), whose: "mine" }];
    const session = i18n.t;
    expect(session("write.title")).toMatch(/^⟦/);
    const { WriteScreen } = await import("../../src/write/WriteScreen.tsx");
    const { StandInTexts } = await import("../support/writing.ts");
    const engine = new StandInTexts();
    engine.leftOut = [{ file: "manuscript/away.md", why: "link", script: null }];
    engine.namedBy = "analysis/03.R";
    const one = new Writing(engine, folder.unsaved, folder.aside, editors().edit);
    const { container } = render(<WriteScreen writing={one} root={ROOT} back={() => {}} />);
    await waitFor(() =>
      expect(container.querySelectorAll("[role=radio], input")).not.toHaveLength(0),
    );
    expect(notTranslated(container)).toEqual([]);
  } finally {
    await i18n.changeLanguage("en");
  }
});
