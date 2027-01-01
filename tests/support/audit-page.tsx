// The audit's page as the tests reach it: an engine that audits and compares, the app on that page, and
// a paper named there.

import "vscode-jsonrpc/node";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, vi } from "vitest";
import { App } from "../../src/App.tsx";
import { Audit } from "../../src/audit/audit.ts";
import { Desk } from "../../src/commands/desk.ts";
import type { Command } from "../../src/engine/capabilities.ts";
import { Session } from "../../src/engine/session.ts";
import { i18n } from "../../src/i18n/index.ts";
import { Panel } from "../../src/panel/panel.ts";
import { Project } from "../../src/project/project.ts";
import { Recent } from "../../src/project/recent.ts";
import { Turns } from "../../src/project/turns.ts";
import { Providers } from "../../src/settings/providers.ts";
import { noAssistant } from "./assistant.ts";
import { StandInKeys } from "./keys.ts";
import { StandInStore } from "./letters.ts";
import {
  AI_USES,
  BUILDS,
  CO_AUTHORS,
  command,
  DOCUMENT,
  FILES,
  KEPT,
  noWriting,
  ROUNDS,
  StandInShell,
  WATCHER,
} from "./shell.ts";

export const LOOKS_UP = "ask Crossref about each DOI of the reference list";
const paths = { type: "array", items: { type: "string", "x-kind": "path" } } as const;
const option = (name: string, sets = true) => ({ "x-argv": { option: name, sets } });
export const AUDIT: Command = {
  ...command("audit", "check a paper"),
  arguments: {
    type: "object",
    properties: {
      paper: { ...paths, "x-argv": { position: 0 } },
      against: { ...paths, minItems: 1, "x-argv": { option: "--against" } },
      lookup: { type: "boolean", description: LOOKS_UP, ...option("--lookup") },
      dry_run: { type: "boolean", ...option("--dry-run") },
      json: { type: "boolean", ...option("--json") },
      minimum: { type: "integer", description: "the least", "x-argv": { option: "--minimum" } },
      pdf: { type: "string", "x-kind": "path", "x-argv": { option: "--pdf" } },
      commented: { type: "string", "x-kind": "path", "x-argv": { option: "--commented" } },
      design: {
        type: "string",
        enum: ["observational", "trial"],
        "x-argv": { option: "--design" },
      },
      cited: { type: "string", "x-kind": "path", "x-argv": { option: "--cited" } },
      report_draft: { type: "string", "x-kind": "path", "x-argv": { option: "--report-draft" } },
    },
    additionalProperties: false,
  },
};
const place = (how: object) => ({ type: "string", "x-kind": "path", "x-argv": how }) as const;
export const COMPARE = {
  ...command("compare", "set two versions side by side"),
  arguments: {
    type: "object",
    properties: {
      old: place({ position: 0 }),
      new: place({ position: 1 }),
      response: place({ option: "--response" }),
      comments: place({ option: "--comments" }),
      json: { type: "boolean", ...option("--json") },
      out: place({ option: "--out" }),
      report_draft: place({ option: "--report-draft" }),
    },
    additionalProperties: false,
    required: ["old", "new"],
  },
} as unknown as Command;
export const CHECK = DOCUMENT.commands[0] as Command;
export const WITH_AUDIT = {
  ...DOCUMENT,
  commands: [CHECK, AUDIT, COMPARE],
  codes: [{ code: "sum-off", route: { skill: "paper-audit", command: ["check"], who: "agent" } }],
};
export const FOUND = {
  ok: false,
  findings: [
    {
      gate: "audit",
      section: "Totals",
      code: "sum-off",
      severity: "fail",
      message: "the rows add up to 119",
      path: "C:/papers/論文.docx",
      heading: "Results",
      paragraph: 2,
      key: "a",
    },
  ],
};

/** The app with its engine ready, and what the tests ask of it. */
export async function ready(document: unknown = WITH_AUDIT) {
  const shell = new StandInShell();
  shell.document = document;
  const session = new Session(shell);
  const choose = {
    file: vi.fn(async (): Promise<string | null> => "C:/papers/論文.docx"),
    folder: vi.fn(async (): Promise<string | null> => "C:/papers/results"),
    newFile: vi.fn(async (): Promise<string | null> => null),
  };
  const files = { make: vi.fn(FILES.make), save: vi.fn(FILES.save) };
  const audit = new Audit(new Desk(session), files);
  const providers = new Providers(session, new StandInKeys());
  const view = render(
    <App
      session={session}
      desk={new Desk(session)}
      audit={audit}
      project={new Project(new Turns(session), WATCHER)}
      builds={BUILDS}
      aiUses={AI_USES}
      coAuthors={CO_AUTHORS}
      rounds={ROUNDS}
      writing={noWriting()}
      assistant={noAssistant()}
      recent={new Recent(KEPT)}
      drops={() => {}}
      choose={choose}
      providers={providers}
      panel={new Panel(new Turns(session), providers, new StandInStore())}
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
  const ends = (result: object) =>
    says({ id: runs().at(-1)?.id, result: { exit: 0, line: ["audit"], json: null, ...result } });
  return { view, user, press, runs, says, ends, files, choose, shell, audit };
}

export type Ready = Awaited<ReturnType<typeof ready>>;
export const words = (key: string, given = {}) => i18n.t(key as "name", given);
export const label = (key: string) => screen.getByLabelText(new RegExp(`^${words(key)}`));

/** The audit's page, as the menu leads to it. */
export async function opened(document?: unknown) {
  const app = await ready(document);
  const menu = await screen.findByRole("navigation");
  await app.user.click(within(menu).getByRole("button", { name: words("menu.audit") }));
  return app;
}
export const radio = (key: string) =>
  screen.getByRole("radio", { name: new RegExp(`^${words(key)}`) });

/** The page once the person has said whose the paper is. */
export async function auditing(document?: unknown, whose = "mine") {
  const app = await opened(document);
  await app.user.click(radio(`audit.whose.${whose}`));
  return app;
}

/** The page for a paper that a journal sent, with this one named. */
export async function reviewing(paper = "C:/papers/theirs.pdf") {
  const app = await auditing(undefined, "theirs");
  await app.user.type(label("audit.paper"), paper);
  return app;
}
export const run = async (app: Ready, count = 1) => {
  await app.press(words("audit.run"));
  await waitFor(() => expect(app.runs()).toHaveLength(count));
};

export async function audited(paper = "C:/papers/論文.docx") {
  const app = await auditing();
  await app.user.type(label("audit.paper"), paper);
  await app.press(words("audit.run"));
  await waitFor(() => expect(app.runs()).toHaveLength(1));
  return app;
}
