import "vscode-jsonrpc/node";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, expect, test, vi } from "vitest";
import { App } from "../../src/App.tsx";
import { AiUses } from "../../src/ai-use/ai-use.ts";
import { Assistant } from "../../src/assistant/assistant.ts";
import { Audit } from "../../src/audit/audit.ts";
import { CoAuthors } from "../../src/co-authors/co-authors.ts";
import { Desk } from "../../src/commands/desk.ts";
import { Session } from "../../src/engine/session.ts";
import { i18n } from "../../src/i18n/index.ts";
import { Panel } from "../../src/panel/panel.ts";
import { Project, type Said } from "../../src/project/project.ts";
import { Recent } from "../../src/project/recent.ts";
import { Turns } from "../../src/project/turns.ts";
import { Assents } from "../../src/send/assents.ts";
import { Packs } from "../../src/send/there.ts";
import { Providers } from "../../src/settings/providers.ts";
import { NOTHING_SAID, READING } from "../support/ai-use.ts";
import { ASSISTANT, ended, SENDING } from "../support/assistant.ts";
import { ADA, APPROVALS, CHECKS, CHECKS_BLINDLY, NOBODY_YET } from "../support/co-authors.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import { MISTRAL, PROVIDERS, StandInKeys } from "../support/keys.ts";
import { panelParts } from "../support/panel-parts.ts";
import {
  BUILDS,
  command,
  DOCUMENT,
  FILES,
  KEPT,
  noWriting,
  ROUNDS,
  StandInShell,
  THEIR_FOLDER,
} from "../support/shell.ts";

const ROOT = "C:/papers/論文";
/** The same as Windows shows it. */
const SHOWN = "C:\\papers\\論文";
const CAPABLE = {
  ...DOCUMENT,
  commands: [...DOCUMENT.commands, command("next", "say what to do now")],
};
const ACTION = {
  id: "ask-authors",
  title: "Ask the authors 1 question only they can answer",
  why: "What is drafted before is drafted on a guess.",
  who: "author",
  skill: "project-setup",
  command: null,
  argv: null,
  findings: [{ code: "c", path: "authors.yaml", line: 3, message: "nobody is named" }],
  choice: null,
  asked: [
    { question: "Who are the authors?", why: "The title page.", answered_in: "authors.yaml" },
  ],
};
const CHOICE = {
  ...ACTION,
  id: "advance",
  title: "Move on to analysis",
  who: "agent",
  command: "manuscript-guard check",
  argv: ["check"],
  asked: undefined,
  findings: [],
  choice: {
    question: "Is the plan done?",
    recommended: "yes",
    options: [
      { id: "yes", label: "Yes, go on", effect: "The stage becomes analysis." },
      { id: "no", label: "Not yet", effect: "Nothing changes." },
    ],
  },
};
const next = (kind = "project", more = {}) => ({
  schema: "manuscript-guard/next/2",
  root: ROOT,
  project: { kind, error: null },
  stage: { current: "design", description: "writing the analysis plan" },
  notes: ["a round is open"],
  actions: [ACTION, CHOICE],
  ...more,
});
const found = (...said: string[]) => ({
  ok: said.length === 0,
  stage: "design",
  findings: said.map((message) => ({
    ...{ gate: "G1", code: "no-review", severity: "fail", message, key: message },
  })),
});

/** The app with its engine ready, at the page for a project. `joins` says whether that engine's check
 * also says what to do now. */
async function ready(document: unknown = CAPABLE, joins = false, keys = new StandInKeys()) {
  const shell = new StandInShell();
  shell.document = document;
  const session = new Session(shell);
  const turns = new Turns(session);
  const watched: { folder: string; says: (said: Said) => void }[] = [];
  const watcher = {
    watch: vi.fn(async (folder: string, _whole: boolean, says: (said: Said) => void) => {
      watched.push({ folder, says });
    }),
    leave: vi.fn(async () => {}),
  };
  const choose = {
    file: async () => null,
    folder: vi.fn(async (): Promise<string | null> => ROOT),
    newFile: async () => null,
  };
  const desk = new Desk(turns);
  const providers = new Providers(session, keys);
  const view = render(
    <App
      session={session}
      desk={desk}
      audit={new Audit(new Desk(turns), FILES, THEIR_FOLDER)}
      project={new Project(turns, watcher, () => joins)}
      builds={BUILDS}
      aiUses={new AiUses(turns)}
      coAuthors={new CoAuthors(turns)}
      assents={new Assents(turns)}
      packs={new Packs(turns)}
      rounds={ROUNDS}
      writing={noWriting()}
      assistant={new Assistant(session, turns, providers)}
      recent={new Recent(KEPT)}
      drops={() => {}}
      choose={choose}
      providers={providers}
      panel={new Panel(turns, providers, panelParts())}
    />,
  );
  const user = userEvent.setup();
  const press = async (name: string | RegExp) =>
    user.click(await screen.findByRole("button", { name }));
  const runs = () =>
    shell.latest.sent.map((one) => JSON.parse(one)).filter(({ method }) => method === "run");
  const says = (message: object) =>
    act(async () => {
      shell.latest.say({ kind: "message", text: JSON.stringify({ jsonrpc: "2.0", ...message }) });
    });
  const ends = async (name: string, json: unknown, exit = 0) => {
    await waitFor(() => expect(runs().at(-1)?.params.command).toBe(name));
    await says({ id: runs().at(-1)?.id, result: { exit, line: [name], json } });
  };
  const changes = (said: Said = "still") => act(async () => watched.at(-1)?.says(said));
  return { view, user, press, runs, says, ends, changes, watched, watcher, turns, shell };
}

/** One that is open, with what was found in it. */
const opened = (...said: string[]) => openedBy(CAPABLE, ...said);
async function openedBy(document: unknown, ...said: string[]) {
  return openedIn(await ready(document), ...said);
}

async function openedIn(app: Awaited<ReturnType<typeof ready>>, ...said: string[]) {
  await app.press("Open a project");
  await app.press(/^Choose a folder/);
  await app.press("Open the project");
  await app.ends("next", next());
  await app.ends("check", found(...said), said.length > 0 ? 1 : 0);
  return app;
}

afterEach(() => i18n.changeLanguage("en"));

test("a project is opened from its folder, and says what to do and what was found", async () => {
  const app = await opened("no review is recorded");
  expect(app.runs()[0].params).toMatchObject({ folder: ROOT });
  expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
  expect(screen.getByText(SHOWN)).toHaveAttribute("data-from", "person");
  expect(screen.getByText(/^The stage the paper is at:/)).toHaveTextContent(/design/);
  expect(screen.getByText("a round is open")).toHaveAttribute("data-from", "engine");
  const now = screen.getByRole("region", { name: "What to do now" });
  expect(now).toHaveTextContent(ACTION.title);
  expect(now).toHaveTextContent("Who are the authors?");
  expect(now).toHaveTextContent("Where the answer goes: authors.yaml");
  expect(now).toHaveTextContent("authors.yaml (line 3): nobody is named");
  expect(now).toHaveTextContent("This is for the author to do or to decide.");
  const after = within(now).getByText("1 more after it").closest("details");
  expect(after).toHaveTextContent("Yes, go on");
  expect(within(after as HTMLElement).getAllByText("Recommended")).toHaveLength(1);
  expect(screen.getByRole("list", { name: "What it found" })).toHaveTextContent(
    "no review is recorded",
  );
});

test("a project leads to how AI was used for it, and back", async () => {
  const app = await openedBy({
    ...CAPABLE,
    commands: [...CAPABLE.commands, command("declare", "record an author's word")],
  });
  await app.press("How AI was used");
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("How AI was used");
  expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
  await app.ends("review", { schema: "manuscript-guard/ai-use/1", ...NOTHING_SAID });
  expect(app.runs().at(-1)?.params).toMatchObject({
    ...{ folder: SHOWN, values: { ai_use: true, json: true } },
  });
  expect(screen.getByText(READING.record)).toBeInTheDocument();
  await app.press("Back to the project");
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(i18n.t("project.title"));
  expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
});

test("an engine that records no declaration has no such page", async () => {
  await opened();
  expect(screen.queryByRole("button", { name: "How AI was used" })).toBeNull();
});

test("a project leads to its co-authors, and back", async () => {
  const app = await openedBy({ ...CAPABLE, commands: [...CAPABLE.commands, CHECKS] });
  await app.press("Co-authors");
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Co-authors");
  expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
  await app.ends("checker", { schema: "manuscript-guard/checker-status/1", ...NOBODY_YET });
  await app.ends("approve", { schema: "manuscript-guard/approve/1", authors: APPROVALS });
  expect(screen.getByRole("checkbox", { name: ADA })).toBeInTheDocument();
  await app.press("Back to the project");
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(i18n.t("project.title"));
});

test("an engine that cannot look at a file before it records it has no such page", async () => {
  await openedBy({ ...CAPABLE, commands: [...CAPABLE.commands, CHECKS_BLINDLY] });
  expect(screen.queryByRole("button", { name: "Co-authors" })).toBeNull();
});

test("a folder has to be named, and whole, before anything runs", async () => {
  const app = await ready();
  await app.press("Open a project");
  await app.press("Open the project");
  const field = screen.getByLabelText(/^The project’s folder/);
  expect(field).toHaveFocus();
  expect(field).toHaveAccessibleDescription(expect.stringContaining(i18n.t("wrong.missing")));
  await app.user.type(field, "papers/one");
  await app.press("Open the project");
  expect(field).toHaveAccessibleDescription(expect.stringContaining(i18n.t("wrong.not-whole")));
  expect(app.runs()).toHaveLength(0);
});

test("after a change what was there is marked as old, until each is new again", async () => {
  const app = await opened("a", "b");
  const old = /^This is from before the last change/;
  expect(screen.queryByText(old)).toBeNull();
  expect(screen.getByText(/^This is how the project is/)).toBeInTheDocument();
  await app.changes();
  expect(screen.getAllByText(old)).toHaveLength(2);
  expect(screen.getByText("Checking the project.")).toBeInTheDocument();
  await app.ends("check", found("b"), 1);
  expect(screen.getAllByText(old)).toHaveLength(1);
  expect(screen.getByText("1 thing the run before found is gone or has changed")).toBeVisible();
  await app.ends("next", next("project", { actions: [] }));
  expect(screen.queryByText(old)).toBeNull();
  expect(screen.getByText("The engine has nothing to ask of you now.")).toBeInTheDocument();
});

test.each([
  ["none", /^There is no project in this folder/],
  ["missing", /^This folder is not there/],
  ["authors-only", /^This folder names the authors/],
  ["unreadable", /^The project cannot be read/],
])("a folder that is %s is said to be, and is not checked", async (kind, says) => {
  const app = await ready();
  await app.press("Open a project");
  await app.press(/^Choose a folder/);
  await app.press("Open the project");
  const error = kind === "unreadable" ? "line 2: no" : null;
  await app.ends("next", next(kind, { project: { kind, error }, stage: {} }));
  expect(screen.getByText(says)).toBeInTheDocument();
  expect(screen.queryAllByText("line 2: no")).toHaveLength(error ? 1 : 0);
  expect(screen.queryByRole("list", { name: "What it found" })).toBeNull();
  if (kind === "none") await app.ends("next", next(kind, { project: { kind, error }, stage: {} }));
  expect(app.runs().map((one) => one.params.command)).not.toContain("check");
  const added = "The app looks again when something is added to this folder.";
  expect(screen.queryAllByText(added)).toHaveLength(kind === "none" ? 1 : 0);
});

test("files that go on changing are said to, and so is a command the app waits for", async () => {
  const app = await opened("a");
  await app.changes("changing");
  expect(screen.getByText(/^Files in this project are changing/)).toBeInTheDocument();
  expect(screen.queryByText(/^This is how the project is/)).toBeNull();
  expect(app.runs()).toHaveLength(2);
  await act(async () => {
    app.turns.run({ command: "check", values: {}, folder: ROOT }, () => {});
  });
  await app.changes("still");
  expect(screen.getByText(/^The app waits for another command/)).toBeInTheDocument();
  expect(screen.queryByText("Checking the project.")).toBeNull();
  await app.ends("check", null);
  await waitFor(() => expect(app.runs()).toHaveLength(4));
  expect(screen.getByText("Checking the project.")).toBeInTheDocument();
});

test("what went wrong is said with what the engine printed, and can be tried again", async () => {
  const app = await ready();
  await app.press("Open a project");
  await app.press(/^Choose a folder/);
  await app.press("Open the project");
  const { id } = app.runs()[0];
  await app.says({
    method: "job/output",
    params: { id, stream: "stderr", text: "an odd end" },
  });
  await app.ends("next", null, 2);
  expect(screen.getByText("The app could not find out what to do now.")).toBeInTheDocument();
  expect(screen.getByText("an odd end")).toHaveAttribute("data-from", "engine");
  await app.press("Check again");
  await app.ends("next", next());
  await app.ends("check", found());
  expect(screen.queryByText("an odd end")).toBeNull();
});

test.each([
  ["from the check alone", true],
  ["from the one run, with no word on what to do", false],
])(
  "what was found is shown also where the project could not be read before, %s",
  async (_, alone) => {
    const app = await ready(CAPABLE, true);
    await app.press("Open a project");
    await app.press(/^Choose a folder/);
    await app.press("Open the project");
    await app.ends("check", null, 2);
    await app.ends("next", next("unreadable"));
    expect(screen.getByText(/nothing in it was checked/)).toBeInTheDocument();
    await app.press("Check again");
    await app.ends("check", alone ? null : found("no review is recorded"), 1);
    await app.ends("next", null, 1);
    if (alone) await app.ends("check", found("no review is recorded"), 1);
    expect(screen.queryByText(/nothing in it was checked/)).toBeNull();
    expect(screen.queryByRole("region", { name: "What to do now" })).toBeNull();
    expect(screen.getByRole("list", { name: "What it found" })).toHaveTextContent(
      "no review is recorded",
    );
  },
);

test("what was found is shown also where what to do now cannot be said", async () => {
  const app = await ready(CAPABLE, true);
  await app.press("Open a project");
  await app.press(/^Choose a folder/);
  await app.press("Open the project");
  await app.ends("check", null, 1);
  await app.ends("next", null, 1);
  await app.ends("check", found("no review is recorded"), 1);
  expect(screen.getByText("The app could not find out what to do now.")).toBeInTheDocument();
  expect(screen.getByRole("list", { name: "What it found" })).toHaveTextContent(
    "no review is recorded",
  );
});

test("a folder that cannot be followed is said to be, with the reason", async () => {
  const app = await ready();
  app.watcher.watch.mockRejectedValue({ code: "not-watched", quoted: "the network is down" });
  await app.press("Open a project");
  await app.press(/^Choose a folder/);
  await app.press("Open the project");
  await app.ends("next", next());
  await app.ends("check", found());
  expect(screen.getByText("the network is down")).toHaveAttribute("data-from", "outside");
  expect(screen.queryByText(/^This is how the project is/)).toBeNull();
});

test("a tool opened from the project works in its folder, and goes before the app’s check", async () => {
  const app = await opened();
  await app.user.click(screen.getByText("1 more after it"));
  await app.press("Open the tool check");
  expect(screen.getByLabelText(/^Folder to work in/)).toHaveValue(SHOWN);
  await app.user.type(screen.getByLabelText(/^paper/), "p.docx");
  await app.changes();
  const own = app.runs().at(-1);
  expect(own.params.values).toEqual({ json: true });
  await app.press("Run");
  await app.press("Run it");
  expect(app.runs()).toHaveLength(3);
  await app.says({ id: own.id, error: { code: -32800, message: "stopped" } });
  await waitFor(() => expect(app.runs()).toHaveLength(4));
  expect(app.runs()[3].params.values).toMatchObject({ paper: "p.docx" });
  await app.says({ id: app.runs()[3].id, result: { exit: 0, line: ["check"], json: null } });
  await waitFor(() => expect(app.runs()).toHaveLength(5));
  expect(app.runs()[4].params.values).toEqual({ json: true });
});

test("it stays open while the person is elsewhere, and is left when they say so", async () => {
  const app = await opened("a");
  await app.press("Start");
  await app.press("Your project");
  expect(screen.getByRole("list", { name: "What it found" })).toBeInTheDocument();
  await app.press("Open another project");
  expect(app.watcher.leave).toHaveBeenCalled();
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Open a project");
  expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
});

test("an engine started again looks at the project that was open", async () => {
  const app = await opened("a");
  await app.changes();
  await act(async () => app.shell.latest.say({ kind: "ended", status: 3, broken: null }));
  await app.press(/start the engine again/i);
  await waitFor(() => expect(app.runs()).toHaveLength(1));
  expect(app.runs()[0].params.command).toBe("check");
});

test("an engine that cannot say what to do has no page for a project", async () => {
  await ready(DOCUMENT);
  await screen.findByRole("button", { name: "All tools" });
  expect(screen.queryByRole("button", { name: "Open a project" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Your project" })).toBeNull();
});

test("each word of the screen can be translated, and each part be read by everyone", async () => {
  const app = await opened("a");
  await app.changes();
  await act(async () => {
    await i18n.changeLanguage(INVENTED);
  });
  expect(notTranslated(app.view.container)).toEqual([]);
  const { violations } = await axe.run(app.view.container, {
    rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
  });
  expect(violations.map((one) => one.id)).toEqual([]);
});

const TITLE = i18n.t("assistant.title");
const LARGE = {
  ...{ reader: "mistral/large", provider: "mistral", model: "large", goes: "third-party" },
  ...{ where: "a third party", terms: MISTRAL.terms },
};

test("an engine with no assistant has no page for one", async () => {
  await opened();
  expect(screen.getByRole("button", { name: i18n.t("write.title") })).toBeVisible();
  expect(screen.queryByRole("button", { name: TITLE })).toBeNull();
});

test("the assistant is a page of the project, whose conversation outlasts the page and not the engine", async () => {
  const keys = new StandInKeys();
  keys.kept.set("MISTRAL_API_KEY https://api.mistral.ai/v1", "invented");
  const app = await openedIn(await ready({ ...CAPABLE, assistant: ASSISTANT }, false, keys));
  const sent = (method: string) =>
    app.shell.latest.sent
      .map((one) => JSON.parse(one))
      .filter((one) => one.method === `assistant/${method}`);
  const gives = async (method: string, result: unknown) => {
    await waitFor(() => expect(sent(method)).not.toEqual([]));
    await app.says({ id: sent(method).at(-1).id, result });
  };
  await app.press(TITLE);
  await app.ends("review", { ...PROVIDERS, project: ROOT, models: [LARGE] });
  await app.press(i18n.t("assistant.choose.use_for", { model: LARGE.reader }));
  await gives("ask", SENDING);
  await app.press(i18n.t("assistant.question.yes"));
  await gives("begin", { conversation: "5f0c" });
  await app.user.type(screen.getByRole("textbox"), "Are the Methods complete?");
  await app.press(i18n.t("assistant.talk.send"));
  await waitFor(() => expect(sent("turn")).toHaveLength(1));
  // The shell adds the key by its place, and the window never has it.
  expect(app.shell.keyed).toHaveLength(1);
  expect(JSON.stringify(sent("turn"))).not.toContain("invented");
  await app.press(i18n.t("assistant.back"));
  const { id } = sent("turn")[0];
  await app.says({ method: "assistant/event", params: { id, event: "words", text: "They are." } });
  await gives("turn", ended("answered"));
  await app.press(TITLE);
  expect(screen.getByText("They are.")).toHaveAttribute("data-from", "model");
  await act(async () => app.shell.latest.say({ kind: "ended", status: 3, broken: null }));
  await app.press(i18n.t("again"));
  // The person is led back to where they were. Nothing can be added to what was said.
  expect(await screen.findByText("They are.")).toBeVisible();
  expect(screen.getByText(i18n.t("assistant.over"))).toBeVisible();
});
