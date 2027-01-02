// The review panel's page, as the person comes to it, with an engine that a test answers for.

import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "../../src/App.tsx";
import { Audit } from "../../src/audit/audit.ts";
import { Desk } from "../../src/commands/desk.ts";
import type { Sending } from "../../src/engine/sending.ts";
import { Session } from "../../src/engine/session.ts";
import { i18n } from "../../src/i18n/index.ts";
import { Panel } from "../../src/panel/panel.ts";
import type { Told } from "../../src/panel/told.ts";
import { Project } from "../../src/project/project.ts";
import { Recent } from "../../src/project/recent.ts";
import { Turns } from "../../src/project/turns.ts";
import type { ProjectStore } from "../../src/respond/kept-text.ts";
import { Providers } from "../../src/settings/providers.ts";
import { noAssistant } from "./assistant.ts";
import { StandInKeys } from "./keys.ts";
import { StandInStore } from "./letters.ts";
import { type Parts, panelParts } from "./panel-parts.ts";
import { TOLD } from "./panel-rounds.ts";
import { SENDING } from "./sending.ts";
import {
  AI_USES,
  BUILDS,
  CHECKLISTS,
  CO_AUTHORS,
  COVERING,
  FIGURES,
  FILES,
  KEPT,
  noWriting,
  ROUNDS,
  StandInShell,
  THEIR_FOLDER,
  WATCHER,
} from "./shell.ts";

const nothing = async () => null;
const NO_CHOICE = { file: nothing, folder: nothing, newFile: nothing };
export const FOLDER = "C:/papers/論文";
export const MISTRAL = { variable: "MISTRAL_API_KEY", address: "https://api.mistral.ai/v1" };
export const LAB = { variable: "LAB_KEY", address: "https://llm.example.org/v1" };
export const words = (key: string, given = {}) => i18n.t(key as "name", given);

export const withKeys = (...places: { variable: string; address: string }[]) => {
  const keys = new StandInKeys();
  for (const { variable, address } of places) keys.kept.set(`${variable} ${address}`, "invented");
  return keys;
};

export async function opened(
  keys = withKeys(MISTRAL, LAB),
  /** Where what is typed for the points is kept. */
  store: ProjectStore = new StandInStore(),
  /** What a person's own reading needs. */
  parts: Partial<Parts> = {},
) {
  const shell = new StandInShell();
  const session = new Session(shell);
  const providers = new Providers(session, keys);
  const turns = new Turns(session);
  const panel = new Panel(turns, providers, panelParts({ answers: store, ...parts }));
  const desk = new Desk(session);
  render(
    <App
      session={session}
      desk={desk}
      audit={new Audit(new Desk(session), FILES, THEIR_FOLDER)}
      project={new Project(turns, WATCHER)}
      builds={BUILDS}
      aiUses={AI_USES}
      coAuthors={CO_AUTHORS}
      rounds={ROUNDS}
      covering={COVERING}
      figures={FIGURES}
      checklists={CHECKLISTS}
      writing={noWriting()}
      assistant={noAssistant()}
      recent={new Recent(KEPT)}
      drops={() => {}}
      choose={NO_CHOICE}
      providers={providers}
      panel={panel}
    />,
  );
  const user = userEvent.setup();
  const press = async (name: string | RegExp) =>
    user.click(await screen.findByRole("button", { name }));
  await press(words("menu.panel"));
  const sent = () => shell.latest.sent.map((one) => JSON.parse(one));
  const runs = () => sent().filter((one) => one.method === "run");
  const says = (message: object) =>
    act(async () => {
      shell.latest.say({ kind: "message", text: JSON.stringify({ jsonrpc: "2.0", ...message }) });
    });
  const answers = (answer: object) => says({ id: runs().at(-1).id, ...answer });
  const names = async (folder = FOLDER) => {
    const field = screen.getByLabelText(new RegExp(`^${words("panel.folder")}`));
    await user.clear(field);
    await user.type(field, folder);
  };
  /** The person asks what would be sent, and the engine says it. */
  const shows = async (change: Partial<Sending> = {}, exit = 0) => {
    await names();
    await press(words("panel.look"));
    await answers({ result: { exit, line: [], json: { ...SENDING, ...change } } });
  };
  /** And says yes. */
  const sends = async (change: Partial<Sending> = {}) => {
    await shows(change);
    await press(words("panel.send"));
    await press(words("ask_panel.yes"));
  };
  /** The person asks what the readers wrote, and the engine says it. */
  const tells = async (change: Partial<Told> = {}) => {
    await names();
    await press(words("wrote.show"));
    await answers({ result: { exit: 0, line: [], json: { ...TOLD, ...change } } });
  };
  return { shell, keys, user, press, sent, runs, says, answers, names, shows, sends, tells, panel };
}

export type Opened = Awaited<ReturnType<typeof opened>>;
