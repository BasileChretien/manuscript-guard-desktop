// The app at the page of a project, and at the page where its paper is written, with the shell, the
// engine and the folder in the test's hands.

import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { expect } from "vitest";
import { App } from "../../src/App.tsx";
import { AiUses } from "../../src/ai-use/ai-use.ts";
import { Audit } from "../../src/audit/audit.ts";
import { Builds } from "../../src/build/build.ts";
import { Desk } from "../../src/commands/desk.ts";
import type { LiveChecks } from "../../src/engine/live.ts";
import { Session } from "../../src/engine/session.ts";
import { noAssistant } from "./assistant.ts";
import "../../src/i18n/index.ts";
import { Panel } from "../../src/panel/panel.ts";
import { Project, type Said } from "../../src/project/project.ts";
import { Recent } from "../../src/project/recent.ts";
import { Turns } from "../../src/project/turns.ts";
import { Rounds } from "../../src/respond/rounds.ts";
import { CoveringLetters } from "../../src/send/covering.ts";
import { Providers } from "../../src/settings/providers.ts";
import { Writing } from "../../src/write/writing.ts";
import { StandInKeys } from "./keys.ts";
import { noLetters } from "./letters.ts";
import { panelParts } from "./panel-parts.ts";
import {
  CHECKLISTS,
  CO_AUTHORS,
  command,
  DOCUMENT,
  FIGURES,
  FILES,
  KEPT,
  StandInShell,
  THEIR_FOLDER,
} from "./shell.ts";
import { editors, MAIN, noChecks, ROOT, StandInFolder } from "./writing.ts";

export const CAPABLE = {
  ...DOCUMENT,
  commands: [
    ...DOCUMENT.commands,
    command("next", "say what to do now"),
    { ...command("build", "produce the .docx"), effects: [] },
  ],
};
export const NEXT = {
  schema: "manuscript-guard/next/2",
  root: ROOT,
  project: { kind: "project", error: null },
  stage: { current: "draft", description: "writing" },
  notes: [],
  actions: [],
};
export const FOUND = { ok: true, stage: "draft", findings: [] };
export const AT_FIRST = "# Methods\n\nWe counted.\n";
export const TYPED = "# Methods\n\nWe counted everybody.\n";
export const THEIRS = "# Methods\n\nWe counted.\n\nThen we asked.\n";

/** The app at the page of a project that was opened, with a paper whose text is in the test's hands. */
export async function opened(
  folder = new StandInFolder(),
  live = noChecks(),
  can = CAPABLE,
  assistant = noAssistant(),
) {
  const shell = new StandInShell();
  shell.document = can;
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
  const writing = new Writing(session, folder.unsaved, folder.aside, live, edit);
  const view = render(
    <App
      session={session}
      desk={new Desk(turns)}
      audit={new Audit(new Desk(turns), FILES, THEIR_FOLDER)}
      project={project}
      builds={new Builds(new Desk(turns), documents, project)}
      aiUses={new AiUses(turns)}
      coAuthors={CO_AUTHORS}
      rounds={new Rounds(turns, noLetters())}
      covering={new CoveringLetters(turns)}
      figures={FIGURES}
      checklists={CHECKLISTS}
      writing={writing}
      assistant={assistant}
      recent={new Recent(KEPT)}
      drops={() => {}}
      choose={{ file: async () => null, folder: async () => ROOT, newFile: async () => null }}
      providers={providers}
      panel={new Panel(turns, providers, panelParts())}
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
  return {
    ...{ view, user, button, press, runs, ends, editor, type, changes, shell, folder, made },
    ...{ writing, assistant },
  };
}

/** The same, at the page where the paper is written. */
export async function writing(folder?: StandInFolder, live?: LiveChecks, format = "markdown") {
  const app = await opened(folder, live);
  app.shell.texts.format = format;
  await app.press("Write");
  await screen.findByRole("heading", { level: 2, name: MAIN });
  return app;
}

export const file = (name: string | RegExp) =>
  within(screen.getByRole("navigation", { name: "The files of the paper’s text" })).getByRole(
    "button",
    { name },
  );
export async function readable(container: Element) {
  const { violations } = await axe.run(container, {
    // jsdom draws nothing, so no colour can be measured in it; the app's own test does.
    rules: { "color-contrast": { enabled: false } },
  });
  expect(violations).toEqual([]);
}
