// The audit's page as the tests reach it: an engine that audits and compares, the app on that page, and
// a paper named there.

import "vscode-jsonrpc/node";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, vi } from "vitest";
import { App } from "../../src/App.tsx";
import { Audit } from "../../src/audit/audit.ts";
import type { Deletion, Held } from "../../src/audit/held.ts";
import { TheirFolder } from "../../src/audit/their-folder.ts";
import { Desk } from "../../src/commands/desk.ts";
import type { Drag } from "../../src/dropped/landing.ts";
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
import { panelParts } from "./panel-parts.ts";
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
    required: ["old"],
  },
} as unknown as Command;
/** Keeps a paper somebody else wrote in a folder of its own, and deletes it. */
export const CONFIDENTIAL = {
  ...command("confidential", "keep somebody else's paper"),
  arguments: {
    type: "object",
    properties: {
      verb: { type: "string", "x-argv": { position: 0 } },
      folder: place({ position: 1 }),
    },
    additionalProperties: true,
    required: ["verb", "folder"],
  },
} as unknown as Command;
export const CHECK = DOCUMENT.commands[0] as Command;
export const WITH_AUDIT = {
  ...DOCUMENT,
  commands: [CHECK, AUDIT, COMPARE, CONFIDENTIAL],
  codes: [{ code: "sum-off", route: { skill: "paper-audit", command: ["check"], who: "agent" } }],
};
/** One that has a project to open too. */
export const WITH_PROJECTS = {
  ...WITH_AUDIT,
  commands: [...WITH_AUDIT.commands, command("next", "say what to do now")],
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

/** The folder of a paper that a journal sent, and what the engine says of it. */
export const FOLDER = "C:/reviews/Review A";
export const kept = (more: Partial<Held> = {}): Held => ({
  ...({ schema: "manuscript-guard/confidential-told/1" } as object),
  ...{ folder: FOLDER, since: "2026-12-30", unread: null, gone: [], other: [] },
  readings: [],
  versions: [{ files: ["version-1/theirs.pdf"] }],
  ...more,
});
export const MADE = {
  started: {
    ...{ copied_from: ["C:/papers/theirs.pdf"], repository: null },
    claude_code_rules: ["Read(//c/reviews/Review A/**)"],
  },
};
const FIRST = { files: ["version-1/theirs.docx"], comments: "version-1/mine.md" };
const SECOND = { files: ["version-2/v2.docx"], letter: "version-2/letter.docx" };
/** The same once the revised version came. */
export const REVISED = kept({ versions: [FIRST, SECOND] });
/** What would go with it, or went. */
export const going = (more: Partial<Deletion> = {}): Deletion => ({
  ...({ schema: "manuscript-guard/confidential-deletion/1" } as object),
  ...{ folder: FOLDER, folders: ["version-1"], bytes: 2_500_300, repository: null },
  ...{ fingerprint: "one", deleted: false, left: [] },
  files: [
    { path: "confidential-paper.yaml", size: 300, link: false },
    { path: "version-1/theirs.pdf", size: 2_500_000, link: false },
  ],
  ...more,
});

/** The app with its engine ready, and what the tests ask of it. */
export async function ready(document: unknown = WITH_AUDIT, papers: readonly string[] = []) {
  const shell = new StandInShell();
  shell.document = document;
  const session = new Session(shell);
  const choose = {
    file: vi.fn(async (): Promise<string | null> => "C:/papers/論文.docx"),
    folder: vi.fn(async (): Promise<string | null> => "C:/papers/results"),
    newFile: vi.fn(async (): Promise<string | null> => null),
  };
  const files = {
    ...{ make: vi.fn(FILES.make), save: vi.fn(FILES.save) },
    ...{ note: vi.fn(FILES.note), drop: vi.fn(FILES.drop) },
    ...{ place: vi.fn(FILES.place), open: vi.fn(FILES.open) },
  };
  const their = {
    marked: vi.fn(async (_: string): Promise<string | null> => null),
    copied: vi.fn(async (_: string) => false),
    ours: vi.fn(async (_: string): Promise<string[]> => []),
  };
  const list = {
    read: async () => [...papers],
    write: vi.fn(async (_: readonly string[]) => {}),
  };
  // One for the whole app, as it is there: what one page runs, another can wait for.
  const turns = new Turns(session);
  const theirs = new TheirFolder(turns, their, new Recent(list));
  const audit = new Audit(new Desk(session), files, theirs);
  const providers = new Providers(session, new StandInKeys());
  let tell: (drag: Drag) => void = () => {};
  /** What is dropped on the window. */
  const drops = (...paths: string[]) => {
    const things = paths.map((path) => ({ path, folder: false }));
    return act(async () => tell({ kind: "dropped", things }));
  };
  const view = render(
    <App
      session={session}
      desk={new Desk(session)}
      audit={audit}
      project={new Project(turns, WATCHER)}
      builds={BUILDS}
      aiUses={AI_USES}
      coAuthors={CO_AUTHORS}
      rounds={ROUNDS}
      writing={noWriting()}
      assistant={noAssistant()}
      recent={new Recent(KEPT)}
      drops={(each) => {
        tell = each;
      }}
      choose={choose}
      providers={providers}
      panel={new Panel(new Turns(session), providers, panelParts())}
    />,
  );
  const user = userEvent.setup();
  const press = async (name: string | RegExp) =>
    user.click(await screen.findByRole("button", { name }));
  const all = () =>
    shell.latest.sent.map((one) => JSON.parse(one)).filter(({ method }) => method === "run");
  const isOfFolder = (one: { params: { command: string } }) =>
    one.params.command === "confidential";
  const runs = () => all().filter((one) => !isOfFolder(one));
  /** What the engine was asked of the folder of somebody else's paper. */
  const folders = () => all().filter(isOfFolder);
  const says = (message: object) =>
    act(async () => {
      shell.latest.say({ kind: "message", text: JSON.stringify({ jsonrpc: "2.0", ...message }) });
    });
  const ends = (result: object) =>
    says({ id: all().at(-1)?.id, result: { exit: 0, line: ["audit"], json: null, ...result } });
  /** Says so many things of the folder were asked for, and answers the last. */
  const tells = async (count: number, json: object, exit = 0) => {
    await waitFor(() => expect(folders()).toHaveLength(count));
    await ends({ json, exit });
  };
  return {
    ...{ view, user, press, runs, folders, says, ends, tells, files, choose, shell, audit },
    ...{ their, list, drops },
  };
}

export type Ready = Awaited<ReturnType<typeof ready>>;
export const words = (key: string, given = {}) => i18n.t(key as "name", given);
/** A field, and none of the answers of a question that begin with the same words. */
export const label = (key: string) =>
  screen.getByLabelText(new RegExp(`^${words(key)}`), {
    selector: "input:not([type=radio]), textarea, select",
  });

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

/** Puts this in a field, in the place of what it holds. */
export async function put({ user }: Pick<Ready, "user">, key: string, text: string) {
  await user.tripleClick(label(key));
  await user.paste(text);
}

/** The form that keeps a paper a journal sent, filled in. */
export async function sent(paper = "C:/papers/theirs.pdf", document?: unknown) {
  const app = await auditing(document, "theirs");
  await put(app, "audit.paper", paper);
  await put(app, "audit.keep.place", "C:/reviews");
  await put(app, "audit.keep.name", "Review A");
  return app;
}

/** The page for a paper that a journal sent, once it is kept, with what the engine says of its folder. */
export async function reviewing(told: Held = kept(MADE), document?: unknown) {
  const app = await sent(undefined, document);
  await app.press(words("audit.keep.run"));
  await app.tells(1, told);
  await screen.findByRole("heading", { level: 2, name: words("audit.held.title") });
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
