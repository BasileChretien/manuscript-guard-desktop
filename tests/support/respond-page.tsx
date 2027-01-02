// The app at the page where the reviewers are answered, with an engine that says what a test makes it say.

import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect } from "vitest";
import { App } from "../../src/App.tsx";
import { AiUses } from "../../src/ai-use/ai-use.ts";
import { Audit } from "../../src/audit/audit.ts";
import { Builds, type Documents } from "../../src/build/build.ts";
import { Desk } from "../../src/commands/desk.ts";
import { Session } from "../../src/engine/session.ts";
import { Panel } from "../../src/panel/panel.ts";
import { Project, type Said, type Watcher } from "../../src/project/project.ts";
import { Recent } from "../../src/project/recent.ts";
import { Turns } from "../../src/project/turns.ts";
import { Rounds } from "../../src/respond/rounds.ts";
import { ChecklistsOfPapers } from "../../src/send/checklist.ts";
import { CoveringLetters } from "../../src/send/covering.ts";
import { FiguresOfPapers, type ReadPicture } from "../../src/send/figures.ts";
import { Providers } from "../../src/settings/providers.ts";
import { noAssistant } from "./assistant.ts";
import { StandInKeys } from "./keys.ts";
import { StandInStore } from "./letters.ts";
import { panelParts } from "./panel-parts.ts";
import { CAPABLE, ROOT, said } from "./respond.ts";
import { CO_AUTHORS, FILES, KEPT, noWriting, StandInShell, THEIR_FOLDER } from "./shell.ts";
import { editors } from "./writing.ts";

/** What the engine says of the project at `ROOT`. */
export const NEXT = {
  ...{ schema: "manuscript-guard/next/2", root: ROOT, notes: [], actions: [] },
  project: { kind: "project", error: null },
  stage: { current: "drafting", description: "writing" },
};
export const FOUND = { ok: true, stage: "drafting", findings: [] };

/** The app at the page of a project that was opened. */
export async function ready({
  document = CAPABLE as unknown,
  unwatched = false,
  writing = noWriting(),
  folder = async (): Promise<string | null> => ROOT,
  file = async (): Promise<string | null> => null,
  letters = new StandInStore(),
  /** What is typed for the points and not saved. */
  answers = new StandInStore(),
  /** What was seen in the figures and is not filed. */
  seen = new StandInStore(),
  /** What is in a picture of the paper. */
  picture = (async () => new ArrayBuffer(0)) as ReadPicture,
  /** What opens a file that was built. */
  documents = { open: async () => {}, show: async () => {} } as Documents,
  /** The engine's own name for the folder that the person opens as `ROOT`. */
  root = ROOT,
} = {}) {
  const shell = new StandInShell();
  shell.document = document;
  const session = new Session(shell);
  const turns = new Turns(session);
  let hears: (said: Said) => void = () => {};
  const watcher: Watcher = {
    watch: async (_, __, hear) => {
      if (unwatched) throw new Error("it is on another computer");
      hears = hear;
    },
    leave: async () => {},
  };
  const project = new Project(turns, watcher);
  const providers = new Providers(session, new StandInKeys());
  const rounds = new Rounds(turns, { text: session.text, store: letters, answers });
  const view = render(
    <App
      session={session}
      desk={new Desk(turns)}
      audit={new Audit(new Desk(turns), FILES, THEIR_FOLDER)}
      project={project}
      builds={new Builds(new Desk(turns), documents, project)}
      aiUses={new AiUses(turns)}
      coAuthors={CO_AUTHORS}
      rounds={rounds}
      covering={new CoveringLetters(turns)}
      figures={new FiguresOfPapers(turns, { text: session.text, picture, store: seen })}
      checklists={new ChecklistsOfPapers(turns, { text: session.text, edit: editors().edit })}
      writing={writing}
      assistant={noAssistant()}
      recent={new Recent(KEPT)}
      drops={() => {}}
      choose={{ file, folder, newFile: async () => null }}
      providers={providers}
      panel={new Panel(turns, providers, panelParts())}
    />,
  );
  const user = userEvent.setup();
  const press = async (name: string | RegExp) =>
    user.click(await screen.findByRole("button", { name }));
  /** Each message that the engine was sent. */
  const sent = () => shell.latest.sent.map((one) => JSON.parse(one));
  const runs = () => sent().filter(({ method }) => method === "run");
  const says = (message: object) =>
    act(async () => {
      shell.latest.say({ kind: "message", text: JSON.stringify({ jsonrpc: "2.0", ...message }) });
    });
  const last = () => (runs().at(-1) as { id: number }).id;
  const ends = async (name: string, json: unknown, exit = 0) => {
    await waitFor(() => expect(runs().at(-1)?.params.command).toBe(name));
    await says({ id: last(), result: { exit, line: [name], json } });
  };
  /** It ends without having done what it was asked. */
  const fails = (code: number, message: string, data?: object) =>
    says({ id: last(), error: { code, message, data } });
  const prints = (text: string, stream = "stderr") =>
    says({ method: "job/output", params: { id: last(), stream, text } });
  /** An agent's tool is at work in the same paper, so what was asked for last has not begun. */
  const waits = () => says({ method: "job/waiting", params: { id: last(), command: "bind" } });
  const hear = (what: Said) => act(async () => hears(what));
  const changes = async () => {
    await hear("changing");
    await hear("still");
  };
  await press("Open a project");
  await user.type(screen.getByLabelText(/^The project’s folder/), ROOT);
  await press("Open the project");
  await ends("next", { ...NEXT, root });
  await ends("check", FOUND);
  // Only then is it watched under that name, and what was read before may have changed.
  if (root !== ROOT) await ends("next", { ...NEXT, root });
  const asked = { sent, runs, says, ends, fails, prints, waits };
  return { view, shell, rounds, user, press, ...asked, hear, changes };
}

/** The same, at the page where the reviewers are answered, once the rounds are read. */
export async function answering(json: unknown = said(), given: Parameters<typeof ready>[0] = {}) {
  const app = await ready(given);
  await app.press("Answer the reviewers");
  await app.ends("respond", json, 1);
  return app;
}

export const heading = () => screen.getByRole("heading", { level: 1 });
/** The point the person is at. */
export const shown = () => screen.getByRole("region", { name: /^Point / });
/** What the page says of the rounds. How a command goes that the person runs is said apart from it. */
export const status = () => screen.getAllByRole("status")[0] as HTMLElement;
