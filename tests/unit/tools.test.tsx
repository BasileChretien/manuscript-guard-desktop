import "vscode-jsonrpc/node";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, test, vi } from "vitest";
import { App } from "../../src/App.tsx";
import { Audit } from "../../src/audit/audit.ts";
import { Desk } from "../../src/commands/desk.ts";
import { RunView } from "../../src/commands/RunView.tsx";
import type { Call } from "../../src/engine/client.ts";
import { Session } from "../../src/engine/session.ts";
import { i18n } from "../../src/i18n/index.ts";
import { Panel } from "../../src/panel/panel.ts";
import { Project } from "../../src/project/project.ts";
import { Recent } from "../../src/project/recent.ts";
import { Turns } from "../../src/project/turns.ts";
import { Providers } from "../../src/settings/providers.ts";
import { noAssistant } from "../support/assistant.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import { StandInKeys } from "../support/keys.ts";
import { panelParts } from "../support/panel-parts.ts";
import {
  AI_USES,
  BUILDS,
  CHECKLISTS,
  CO_AUTHORS,
  COVERING,
  command,
  DOCUMENT,
  FIGURES,
  FILES,
  KEPT,
  noWriting,
  ROUNDS,
  StandInShell,
  THEIR_FOLDER,
  WATCHER,
} from "../support/shell.ts";

const SERVE = command("serve", "wait for an editor");

const flag = (option: string) => ({
  type: "boolean" as const,
  default: false,
  "x-argv": { option, sets: true },
});
const effect = (kind: string, says: string, argument: string, yes: string | null = null) => ({
  kind,
  says,
  when: [{ argument }],
  unless: [{ argument: "dry_run" }],
  yes,
});
const PLAIN = command("review", "have it read");
/** A command the engine says the effects of, but for one argument. */
const REVIEW = {
  ...PLAIN,
  arguments: {
    ...PLAIN.arguments,
    properties: {
      paper: { type: "string" as const, "x-kind": "path", "x-argv": { position: 0 } },
      run: flag("--run"),
      dry_run: flag("--dry-run"),
      yes: flag("--yes"),
      odd: flag("--odd"),
      unsaid: flag("--unsaid"),
      confirm: flag("--confirm"),
    },
  },
  effects: [
    effect("sends", "Sends the paper to the readers.", "run", "yes"),
    effect("sends", "Asks the registries about its references.", "run"),
    effect("installs", "Installs a reader.", "run"),
    effect("act", "Speaks for the author.", "run"),
    effect("runs", "Runs the analysis.", "run"),
    effect("terminal", "Asks at a terminal which reader.", "run"),
    effect("terminal", "Asks whether to write it down.", "confirm", "yes"),
    effect("teleports", "Teleports the paper.", "odd"),
  ],
  undeclared: ["unsaid"],
};

const WITH_SERVE = {
  ...DOCUMENT,
  commands: [...DOCUMENT.commands.filter(({ name }) => name !== REVIEW.name), SERVE, REVIEW],
  features: [{ id: "checks", stage: "check", commands: ["check", "audit", "serve", "review"] }],
};

/** The app with its engine ready, and what the tests ask of it. */
async function ready(document: unknown = WITH_SERVE) {
  const shell = new StandInShell();
  shell.document = document;
  const session = new Session(shell);
  const providers = new Providers(session, new StandInKeys());
  const choose = {
    file: vi.fn(async (): Promise<string | null> => "C:/papers/論文.docx"),
    folder: vi.fn(async (): Promise<string | null> => "C:/papers"),
    newFile: vi.fn(async (): Promise<string | null> => "C:/papers/report.pdf"),
  };
  const view = render(
    <App
      session={session}
      desk={new Desk(session)}
      audit={new Audit(new Desk(session), FILES, THEIR_FOLDER)}
      project={new Project(new Turns(session), WATCHER)}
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
      providers={providers}
      panel={new Panel(new Turns(session), providers, panelParts())}
      choose={choose}
    />,
  );
  const user = userEvent.setup();
  const press = async (name: string | RegExp) =>
    user.click(await screen.findByRole("button", { name }));
  const runs = () => shell.latest.sent.map((one) => JSON.parse(one)).filter(isRun);
  const says = (message: object) =>
    act(async () => {
      shell.latest.say({ kind: "message", text: JSON.stringify({ jsonrpc: "2.0", ...message }) });
    });
  return { shell, view, user, press, runs, says, choose };
}

test("a run the shell did not send says which key it had not", () => {
  const fault = { code: "no-key", quoted: "MISTRAL_API_KEY" } as const;
  const run = {
    kind: "ended",
    outcome: { kind: "unsent", fault },
    report: null,
    before: null,
    folder: "C:/papers",
    more: {},
    printed: "",
    cut: false,
    step: null,
  } as const;
  const { container } = render(
    <RunView command={SERVE} run={run} stop={vi.fn()} capabilities={DOCUMENT} open={vi.fn()} />,
  );
  expect(container).toHaveTextContent(/There is no key for this provider.*MISTRAL_API_KEY/);
});

const isRun = ({ method }: { method?: string }) => method === "run";
const title = (name: string | RegExp) => screen.findByRole("heading", { level: 1, name });
const words = (key: string, given = {}) => i18n.t(key as "name", given);

type Ready = Awaited<ReturnType<typeof ready>>;

/** Names the folder and the paper. */
async function fillIn({ user }: Ready) {
  await user.type(screen.getByLabelText(new RegExp(`^${words("form.folder")}`)), "C:/papers");
  await user.type(screen.getByLabelText(/^paper/), "p.docx");
}

const FOUND = {
  ok: false,
  findings: [
    {
      gate: "G10",
      code: "no-review",
      severity: "fail",
      message: "nobody has read it",
      path: "C:/papers/paper.md",
      line: 5,
      context: "Of 120 participants",
      hint: "ask a reader",
      key: "a",
    },
  ],
};

/** Each screen of this part, reached as a person reaches it. */
const SCREENS: Record<string, (app: Ready) => Promise<void>> = {
  "the list of tools": async ({ press }) => press(words("menu.tools")),
  "a list with nothing found": async ({ press, user }) => {
    await press(words("menu.tools"));
    await user.type(screen.getByRole("searchbox"), "zzz");
  },
  "a command that another program waits for": async (app) => {
    await SCREENS["the list of tools"]?.(app);
    await app.press(/^serve/);
  },
  "a form": async (app) => {
    await SCREENS["the list of tools"]?.(app);
    await app.press(/^check/);
  },
  "a form with something missing": async (app) => {
    await SCREENS["a form"]?.(app);
    await app.press(words("form.run"));
  },
  "the question before a run": async (app) => {
    await SCREENS["a form"]?.(app);
    await fillIn(app);
    await app.press(words("form.run"));
    await screen.findByRole("alertdialog");
  },
  "a form whose line the engine does not write": async (app) => {
    app.shell.line = () => ({ error: { code: -32602, message: "not a folder" } });
    await SCREENS["a form"]?.(app);
    await fillIn(app);
    await screen.findByText("not a folder");
  },
  "a question about all that the engine says and does not say": async (app) => {
    await SCREENS["the list of tools"]?.(app);
    await app.press(/^review/);
    await fillIn(app);
    for (const one of [/^--run/, /^--odd/, /^--unsaid/]) {
      await app.user.click(screen.getByLabelText(one));
    }
    await app.press(words("form.run"));
    await screen.findByRole("alertdialog");
  },
  "a run": async (app) => {
    await SCREENS["the question before a run"]?.(app);
    await app.press(words("ask.yes"));
    const id = app.runs()[0]?.id;
    await app.says({ method: "job/output", params: { id, stream: "stdout", text: "Reading\n" } });
    await app.says({ method: "job/step", params: { id, step: "lookup", done: 2, total: 9 } });
    await screen.findByText("Reading");
  },
  "a run that waits for an agent's tool": async (app) => {
    await SCREENS["the question before a run"]?.(app);
    await app.press(words("ask.yes"));
    const id = app.runs()[0]?.id;
    await app.says({ method: "job/waiting", params: { id, command: "bind" } });
  },
  "a run that has ended": async (app) => {
    await SCREENS["a run"]?.(app);
    const line = ["check", "--", "my paper.docx"];
    await app.says({ id: app.runs()[0]?.id, result: { exit: 0, line, json: null } });
  },
  "a run that has found something": async (app) => {
    await SCREENS["a run"]?.(app);
    await app.says({ id: app.runs()[0]?.id, result: { exit: 1, line: ["check"], json: FOUND } });
  },
};

afterEach(() => i18n.changeLanguage("en"));

describe.each(Object.entries(SCREENS))("%s", (_, reach) => {
  test("can be used with a screen reader", async () => {
    const app = await ready();
    await reach(app);
    const { violations } = await axe.run(document.body, {
      // jsdom draws nothing, so no colour can be measured in it; the app's own test does.
      rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
    });
    expect(violations.map((one) => [one.id, one.nodes.map((node) => node.html)])).toEqual([]);
  });

  test("says nothing that is not in the catalogue, but what the engine said", async () => {
    await i18n.changeLanguage(INVENTED);
    const app = await ready();
    await reach(app);
    expect(notTranslated(document.body)).toEqual([]);
  });
});

test("every tool is listed under its stage of the work, with the engine's own words", async () => {
  const app = await ready();
  await app.press("All tools");
  await title("All tools");
  const stage = screen.getByRole("region", { name: "Check" });
  expect(
    within(stage)
      .getAllByRole("button")
      .map((one) => one.textContent),
  ).toEqual([
    "check run every gate",
    "audit read a paper",
    "serve wait for an editor",
    "review have it read",
  ]);
});

test("the list is narrowed by what the person looks for, and says when nothing is left", async () => {
  const app = await ready();
  await app.press("All tools");
  await app.user.type(screen.getByRole("searchbox"), "gate");
  expect(screen.getByRole("button", { name: /^check/ })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /^audit/ })).not.toBeInTheDocument();
  await app.user.type(screen.getByRole("searchbox"), "zzz");
  expect(screen.getByRole("status")).toHaveTextContent("No tool has these words");
});

test("a tool opens at its title, and the way back leaves the search as it was", async () => {
  const app = await ready();
  await app.press("All tools");
  await app.user.type(screen.getByRole("searchbox"), "gate");
  await app.press(/^check/);
  expect(await title("check")).toHaveFocus();
  expect(screen.getByText("What check does, at length.")).toHaveAttribute("lang", "en");
  await app.press("Back to all tools");
  expect(screen.getByRole("searchbox")).toHaveValue("gate");
});

test("nothing is asked or run while something is missing, and the first such field has the focus", async () => {
  const app = await ready();
  await SCREENS["a form with something missing"]?.(app);
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  expect(screen.getByRole("alert")).toHaveTextContent("2 fields need something");
  expect(screen.getByLabelText(/^Folder/)).toHaveFocus();
  expect(screen.getByLabelText(/^paper/)).toBeInvalid();
  expect(app.runs()).toEqual([]);
});

test("a form nobody has tried to run says nothing is wrong", async () => {
  const app = await ready();
  await SCREENS["a form"]?.(app);
  expect(screen.getByLabelText(/^paper/)).toBeValid();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("of a tool the engine says nothing of, the app says so, and shows what was filled in", async () => {
  const app = await ready();
  await SCREENS["the question before a run"]?.(app);
  const question = screen.getByRole("alertdialog", { name: /run check/i });
  expect(question).toHaveTextContent(/send something/);
  expect(question).toHaveTextContent(/The engine does not say which of these this one does/);
  expect(within(question).getByText("p.docx")).toBeInTheDocument();
  expect(within(question).getByText("C:/papers")).toBeInTheDocument();
  expect(app.runs()).toEqual([]);
  await app.press("Not now");
  await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  expect(app.runs()).toEqual([]);
});

test("on a yes the command runs with what was filled in, in the folder", async () => {
  const app = await ready();
  await SCREENS["a form"]?.(app);
  await app.user.click(screen.getByLabelText(/^--json/));
  await app.press(/--stage/);
  await app.user.click(await screen.findByRole("option", { name: "draft" }));
  await app.user.type(screen.getByLabelText(/^Folder/), "C:/papers");
  await app.user.type(screen.getByLabelText(/^paper/), "p.docx");
  await app.press("Run");
  await app.press("Run it");
  expect(app.runs().map((one) => one.params)).toEqual([
    {
      command: "check",
      values: { paper: "p.docx", stage: "draft", json: true },
      folder: "C:/papers",
    },
  ]);
});

test("a run shows what it prints and the step it is at, on this screen and after another", async () => {
  const app = await ready();
  await SCREENS["a run"]?.(app);
  expect(screen.getByText("Reading")).toHaveAttribute("data-from", "engine");
  expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "2");
  await app.press("Run");
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  await app.press("Back to all tools");
  await app.press(/^check.*running/i);
  expect(await screen.findByText("Reading")).toBeInTheDocument();
});

test("stopped, it says that it is stopping until the engine says that it has ended", async () => {
  const app = await ready();
  await SCREENS["a run"]?.(app);
  await app.press("Stop");
  await app.press("Stopping");
  expect(app.shell.latest.sent.filter((one) => one.includes("cancelRequest"))).toHaveLength(1);
  await app.says({ id: app.runs()[0]?.id, error: { code: -32800, message: "cancelled" } });
  expect(screen.getByRole("status")).toHaveTextContent("You stopped it");
});

test("a run that waits for an agent's tool says for what, and can be stopped", async () => {
  const app = await ready();
  await SCREENS["a run that waits for an agent's tool"]?.(app);
  const status = screen.getByRole("status");
  expect(status).toHaveTextContent(
    /^It has not started\. An AI agent runs bind in the same paper or folder, and this goes next once that has ended\.$/,
  );
  // Nothing moves on yet.
  expect(screen.queryByRole("progressbar")).toBeNull();
  const id = app.runs()[0]?.id;
  await app.says({ method: "job/begun", params: { id } });
  expect(status).toHaveTextContent(/^Running\.$/);
  expect(screen.getByRole("progressbar")).toBeInTheDocument();
  // The engine cannot always say which command it is.
  await app.says({ method: "job/waiting", params: { id, command: "" } });
  expect(status).toHaveTextContent(/^It has not started\. An AI agent works in the same paper/);
  await app.press("Stop");
  expect(status).toHaveTextContent("Stopping.");
  await app.says({ id, error: { code: -32800, message: "cancelled" } });
  expect(status).toHaveTextContent(/^You stopped it before it started\. Nothing was run\.$/);
});

test("the list of tools says of one that waits that it does, and not that it runs", async () => {
  const app = await ready();
  await SCREENS["a run that waits for an agent's tool"]?.(app);
  await app.press(words("form.back"));
  await screen.findByRole("searchbox");
  expect(screen.queryByText(words("tools.running"))).toBeNull();
  expect(screen.getByText(words("tools.waiting"))).toBeInTheDocument();
  await app.says({ method: "job/begun", params: { id: app.runs()[0]?.id } });
  expect(screen.getByText(words("tools.running"))).toBeInTheDocument();
});

test("the keyboard keeps its place when a run starts, when it is stopped and when it ends", async () => {
  const app = await ready();
  await SCREENS["the question before a run"]?.(app);
  await app.user.tab();
  await app.user.keyboard("{Enter}");
  await waitFor(() => expect(screen.getByRole("button", { name: "Run" })).toHaveFocus());
  expect(screen.getByRole("status")).toHaveTextContent("Running.");
  await app.user.tab();
  await app.user.keyboard("{Enter}");
  expect(screen.getByRole("button", { name: "Stopping" })).toHaveFocus();
  expect(screen.getByRole("status")).toHaveTextContent("Stopping.");
  await app.says({ id: app.runs()[0]?.id, error: { code: -32800, message: "cancelled" } });
  expect(screen.getByRole("region", { name: "How it goes" })).toHaveFocus();
});

test("of a run that ends its result alone is said aloud", async () => {
  const app = await ready();
  await SCREENS["a run"]?.(app);
  await waitFor(() => expect(screen.getByRole("button", { name: "Run" })).toHaveFocus());
  await app.says({ id: app.runs()[0]?.id, result: { exit: 0, line: [], json: null } });
  expect(screen.getByRole("status")).toHaveTextContent("finished without an error");
  // Where React Aria puts what it says aloud by itself.
  const said = document.querySelectorAll("[data-live-announcer] [aria-live] > *");
  expect([...said].map((one) => one.outerHTML)).toEqual([]);
});

test("a run that ends takes the focus from nothing the person is at", async () => {
  const app = await ready();
  await SCREENS["a run"]?.(app);
  await app.user.click(screen.getByLabelText(/^paper/));
  await app.says({ id: app.runs()[0]?.id, result: { exit: 0, line: [], json: null } });
  expect(screen.getByLabelText(/^paper/)).toHaveFocus();
});

const answer = (code: number, data = {}) => ({ error: { code, message: "why: 論文", data } });

test.each([
  ["it succeeded", { result: { exit: 0, line: [], json: null } }, /finished without an error/],
  ["it did not", { result: { exit: 1, line: [], json: null } }, /exit status 1/],
  [
    "another job is there",
    answer(-32001, { id: 4, command: "build" }),
    /^It did not run, because build is under way, or waits its turn, in the same paper or folder\. Wait for it, or stop it first\.$/,
  ],
  [
    "one of another window is",
    answer(-32001, { id: null, command: "build" }),
    /^It did not run, because build is under way, or waits its turn, in the same paper or folder, in another window or program\. Try again once that has ended\.$/,
  ],
  [
    "one of another window is, and not known which",
    answer(-32001, { id: null, command: "" }),
    /^It did not run, because another window or program works, or waits its turn, in the same paper or folder\. Try again once that has ended\.$/,
  ],
  ["it took too long", answer(-32002), /time/],
  ["the engine refused", answer(-32602), /did not run it.*why: 論文/],
])("how a run ended is said: %s", async (_, end, said) => {
  const app = await ready();
  await SCREENS["a run"]?.(app);
  await app.says({ id: app.runs()[0]?.id, ...end });
  expect(screen.getByRole("status")).toHaveTextContent(said);
  expect(screen.getByRole("button", { name: "Run" })).toBeEnabled();
});

/** The engine writes a line of what is filled in, as its own does. */
const written = ({ command, values }: Call) => ({
  result: { line: [command, ...(values.json ? ["--json"] : []), "--", String(values.paper)] },
});

test("beside the form is the same command as it is typed at a terminal, before anything runs", async () => {
  const app = await ready();
  app.shell.line = written;
  await SCREENS["a form"]?.(app);
  expect(screen.getByText(/once nothing above is missing/)).toBeInTheDocument();
  await fillIn(app);
  expect(await screen.findByText("manuscript-guard check -- p.docx")).toBeInTheDocument();
  expect(screen.getByText(/^In PowerShell/)).toHaveTextContent(/in this folder: C:\/papers$/);
  await app.user.click(screen.getByLabelText(/^--json/));
  // Until the engine has written the new one, there is none: the old one is no longer the form's.
  expect(screen.queryByText("manuscript-guard check -- p.docx")).not.toBeInTheDocument();
  expect(await screen.findByText("manuscript-guard check --json -- p.docx")).toBeInTheDocument();
  await app.user.clear(screen.getByLabelText(/^paper/));
  expect(screen.queryByText(/^manuscript-guard check/)).not.toBeInTheDocument();
  expect(app.runs()).toEqual([]);
});

test("the line is the last one asked for, whichever answer comes last", async () => {
  const app = await ready();
  app.shell.line = () => undefined;
  await SCREENS["a form"]?.(app);
  await fillIn(app);
  const asked = () =>
    app.shell.latest.sent.map((one) => JSON.parse(one)).filter((one) => one.method === "line");
  await waitFor(() => expect(asked().at(-1)?.params.values.paper).toBe("p.docx"));
  // One on a computer that is away would keep the engine waiting at each pause in its name.
  expect(asked().at(-1)?.params).not.toHaveProperty("folder");
  await app.user.type(screen.getByLabelText(/^paper/), "x");
  await waitFor(() => expect(asked().at(-1)?.params.values.paper).toBe("p.docxx"));
  const [first, last] = asked().slice(-2);
  await app.says({ id: last.id, result: { line: ["last"] } });
  await app.says({ id: first.id, result: { line: ["first"] } });
  expect(screen.getByText("manuscript-guard last")).toBeInTheDocument();
  expect(screen.queryByText("manuscript-guard first")).not.toBeInTheDocument();
});

test("a line the engine does not write is said, with its reason", async () => {
  const app = await ready();
  await SCREENS["a form whose line the engine does not write"]?.(app);
  expect(screen.getByText(/The engine would not run this/)).toHaveTextContent("not a folder");
});

test("a line that Windows' own PowerShell would change says which one it needs", async () => {
  const app = await ready();
  app.shell.line = () => ({ result: { line: ["check", "--", 'the "final" one.docx'] } });
  await SCREENS["a form"]?.(app);
  await fillIn(app);
  expect(await screen.findByText(/^In PowerShell 7\.3 or later/)).toBeInTheDocument();
});

/** The form of the tool the engine says the effects of, with these flags on, and Run pressed. */
async function reviewed(...flags: RegExp[]) {
  const app = await ready();
  await app.press("All tools");
  await app.press(/^review/);
  await fillIn(app);
  for (const one of flags) await app.user.click(screen.getByLabelText(one));
  await app.press("Run");
  return app;
}
const sent = (app: Ready) => app.runs().map((one) => one.params.values);

test("a tool that does nothing beyond the folder runs at once", async () => {
  const app = await reviewed(/^--run/, /^--dry-run/);
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  expect(sent(app)).toEqual([{ paper: "p.docx", run: true, dry_run: true }]);
});

test("what a tool may do is asked in the engine's words, under the app's for each kind", async () => {
  const app = await reviewed(/^--run/);
  const question = await screen.findByRole("alertdialog", { name: "Run review?" });
  const items = within(question)
    .getAllByRole("listitem")
    .map((one) => one.textContent);
  expect(items).toEqual([
    "It may send something off this computer. Sends the paper to the readers. Asks the registries about its references.",
    "It may install or update something on this computer. Installs a reader.",
    "This is for a person to do, in their own name. Speaks for the author.",
    "It asks something at a terminal, which the app does not have, so it may refuse or leave that part undone. Asks at a terminal which reader.",
    "It runs code that is not the engine’s, such as the scripts of an analysis. Runs the analysis.",
  ]);
  expect(within(question).getByText("Speaks for the author.")).toHaveAttribute("lang", "en");
  expect(question).not.toHaveTextContent(/The engine does not say/);
  expect(app.runs()).toEqual([]);
});

test("the engine gets the person's yes only once they have said it", async () => {
  const app = await reviewed(/^--run/);
  expect(screen.queryByLabelText(/^--yes/)).not.toBeInTheDocument();
  expect(await screen.findByRole("alertdialog")).toHaveTextContent(
    /Sends the paper to the readers\./,
  );
  await app.press("Not now");
  expect(app.runs()).toEqual([]);
  await app.press("Run");
  await app.press("Run it");
  expect(sent(app)).toEqual([{ paper: "p.docx", run: true, yes: true }]);
});

test("what a tool asks as it runs is answered beside the question, and is no unless it is said", async () => {
  const app = await reviewed(/^--confirm/);
  const question = await screen.findByRole("alertdialog");
  expect(question).toHaveTextContent(
    /It asks something as it runs\. Asks whether to write it down\./,
  );
  expect(question).not.toHaveTextContent(/which the app does not have/);
  await app.press("Run it");
  expect(sent(app)).toEqual([{ paper: "p.docx", confirm: true }]);
  await app.says({ id: app.runs()[0]?.id, result: { exit: 0, line: [], json: null } });
  await app.press("Run");
  await app.user.click(await screen.findByRole("switch", { name: "Answer yes" }));
  await app.press("Run it");
  expect(sent(app).at(-1)).toEqual({ paper: "p.docx", confirm: true, yes: true });
  await app.says({ id: app.runs()[1]?.id, result: { exit: 0, line: [], json: null } });
  // The yes was to that run alone.
  await app.press("Run");
  expect(await screen.findByRole("switch", { name: "Answer yes" })).not.toBeChecked();
});

test("an effect of a kind the app does not know is asked about as one it does not know", async () => {
  const app = await reviewed(/^--odd/);
  expect(await screen.findByRole("alertdialog")).toHaveTextContent(
    /It may do something this version of the app has no words for\. Teleports the paper\./,
  );
  await app.press("Run it");
  expect(sent(app)).toEqual([{ paper: "p.docx", odd: true }]);
});

test("an argument the engine says nothing of is named, and asked about", async () => {
  await reviewed(/^--unsaid/);
  const question = await screen.findByRole("alertdialog");
  expect(question).toHaveTextContent(/The engine does not say what --unsaid may do/);
});

test("what a run found is shown as findings, and the tool that answers one opens from it", async () => {
  const route = { skill: "review-panel", command: ["audit"], who: "agent" };
  const app = await ready({ ...WITH_SERVE, codes: [{ code: "no-review", route }] });
  await SCREENS["a run that has found something"]?.(app);
  expect(screen.getByRole("list", { name: "What it found" })).toHaveTextContent(
    "nobody has read it",
  );
  // The engine ends a check that found something with 1. That is no fault of the run.
  expect(screen.getByText("It has finished. What it found is below.")).toHaveAttribute(
    "role",
    "status",
  );
  // What it printed is the same again for a program: it is there, and folded.
  expect(screen.getByText("What it printed").closest("details")).not.toHaveAttribute("open");
  await app.press("Open the tool audit");
  expect(await title("audit")).toHaveFocus();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("a run that could not finish says so, also where it gives findings", async () => {
  const app = await ready();
  await SCREENS["a run"]?.(app);
  await app.says({ id: app.runs()[0]?.id, result: { exit: 2, line: ["check"], json: FOUND } });
  expect(screen.getByText(/exit status 2/)).toBeInTheDocument();
});

test("the menu leads back to the list from a tool", async () => {
  const app = await ready();
  await SCREENS["a form"]?.(app);
  await app.press("All tools");
  expect(await title("All tools")).toBeInTheDocument();
});

test("the menu leaves the search as it was, from the list and from a tool", async () => {
  const app = await ready();
  await app.press("All tools");
  await app.user.type(screen.getByRole("searchbox"), "gate");
  await app.press("All tools");
  expect(screen.getByRole("searchbox")).toHaveValue("gate");
  await app.press(/^check/);
  await app.press("All tools");
  expect(screen.getByRole("searchbox")).toHaveValue("gate");
});

test("an engine that stops during a run is said, and the form is still filled in after", async () => {
  const app = await ready();
  await SCREENS["a run"]?.(app);
  act(() => app.shell.latest.say({ kind: "ended", status: 1, broken: null }));
  await title(/stopped/i);
  await app.press("Start the engine again");
  await app.press("All tools");
  await app.press(/^check/);
  expect(screen.getByRole("status")).toHaveTextContent("The engine stopped");
  expect(screen.getByLabelText(/^paper/)).toHaveValue("p.docx");
});

test.each(["the list of tools", "a form"])(
  "the engine started again from %s, the title says that the tools are back",
  async (screenBefore) => {
    const app = await ready();
    await SCREENS[screenBefore]?.(app);
    act(() => app.shell.latest.say({ kind: "ended", status: 1, broken: null }));
    await app.press("Start the engine again");
    expect(await title("All tools")).toHaveFocus();
  },
);

test("from the menu the tools take no focus, also after the engine was started again", async () => {
  const app = await ready();
  const menu = () => screen.getByRole("button", { name: "All tools" });
  await app.press("All tools");
  expect(menu()).toHaveFocus();
  act(() => app.shell.latest.say({ kind: "ended", status: 1, broken: null }));
  await app.press("Start the engine again");
  await title("All tools");
  await app.press("Start");
  await app.press("All tools");
  expect(menu()).toHaveFocus();
});

test("a path can be chosen, and choosing nothing leaves what was there", async () => {
  const app = await ready();
  await SCREENS["a form"]?.(app);
  await app.press("Choose a file: paper");
  expect(screen.getByLabelText(/^paper/)).toHaveValue("C:/papers/論文.docx");
  await app.press("Name a new file: paper");
  expect(screen.getByLabelText(/^paper/)).toHaveValue("C:/papers/report.pdf");
  app.choose.folder.mockResolvedValue(null);
  await app.press("Choose a folder: paper");
  expect(screen.getByLabelText(/^paper/)).toHaveValue("C:/papers/report.pdf");
});

test("a path is chosen in the window for what the engine says it is", async () => {
  const path = (option: string, ...roles: string[]) => ({
    type: "string" as const,
    "x-kind": "path",
    "x-path": roles,
    "x-argv": { option },
  });
  const properties = {
    read: path("--read", "read"),
    folder: path("--folder", "folder"),
    write: path("--write", "write"),
    either: path("--either", "write", "folder"),
    odd: path("--odd", "read", "hologram"),
  };
  const one = { ...PLAIN, name: "paths", arguments: { ...PLAIN.arguments, properties } };
  const features = [{ id: "checks", stage: "check", commands: ["paths"] }];
  const app = await ready({ ...DOCUMENT, commands: [one], features });
  await app.press("All tools");
  await app.press(/^paths/);
  const choices = (option: string) =>
    screen
      .getAllByRole("button", { name: new RegExp(`: ${option}$`) })
      .map((button) => button.textContent);
  expect(choices("--read")).toEqual(["Choose a file"]);
  expect(choices("--folder")).toEqual(["Choose a folder"]);
  expect(choices("--write")).toEqual(["Name a new file"]);
  expect(choices("--either")).toEqual(["Name a new file", "Choose a folder"]);
  // What the app cannot tell, the person picks.
  expect(choices("--odd")).toEqual(["Choose a file", "Choose a folder", "Name a new file"]);
});

test("a command that waits for another program is explained, and cannot be started", async () => {
  const app = await ready();
  await SCREENS["a command that another program waits for"]?.(app);
  expect(await title("serve")).toBeInTheDocument();
  expect(screen.getByText(/waits for another program/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Run" })).not.toBeInTheDocument();
});

test("a window for choosing that does not open is said, until one does", async () => {
  const app = await ready();
  await SCREENS["a form"]?.(app);
  app.choose.file.mockRejectedValueOnce(new Error("no window"));
  await app.press("Choose a file: paper");
  expect(await screen.findByText(/Type or paste the path/)).toBeInTheDocument();
  await app.press("Choose a file: paper");
  await waitFor(() => expect(screen.getByLabelText(/^paper/)).toHaveValue("C:/papers/論文.docx"));
  expect(screen.queryByText(/Type or paste the path/)).not.toBeInTheDocument();
});

test("a path typed as the app advised is no longer said to be wrong", async () => {
  const app = await ready();
  await SCREENS["a form"]?.(app);
  app.choose.file.mockRejectedValueOnce(new Error("no window"));
  await app.press("Choose a file: paper");
  await screen.findByText(/Type or paste the path/);
  await app.user.type(screen.getByLabelText(/^paper/), "p.docx");
  expect(screen.queryByText(/Type or paste the path/)).not.toBeInTheDocument();
  expect(screen.getByLabelText(/^paper/)).toBeValid();
});

/** A command with the kinds of field `check` does not have. */
const WIDE = {
  ...command("wide", "take anything"),
  arguments: {
    type: "object" as const,
    properties: {
      files: {
        type: "array" as const,
        items: { type: "string", "x-kind": "path" },
        description: "what to read",
        "x-argv": { position: 0 },
      },
      mark: {
        type: "array" as const,
        items: { type: "string", "x-kind": "text" },
        minItems: 2,
        maxItems: 2,
        "x-argv": { option: "--mark" },
      },
      limit: {
        type: "integer" as const,
        default: 10,
        minimum: 1,
        maximum: 1200,
        "x-argv": { option: "--limit" },
      },
      least: { type: "integer" as const, minimum: 1, "x-argv": { option: "--least" } },
      most: { type: "integer" as const, maximum: 9, "x-argv": { option: "--most" } },
      round: {
        type: "array" as const,
        items: { type: "integer", minimum: 1 },
        "x-argv": { option: "--round", each: true },
      },
      flagged: {
        type: "string" as const,
        "x-kind": "text",
        "x-const": "",
        "x-argv": { option: "--flagged" },
      },
      take: {
        type: "array" as const,
        items: { type: "string", "x-kind": "text" },
        "x-argv": { option: "--take" },
      },
      purpose: {
        type: "array" as const,
        items: { type: "string", enum: ["drafting", "analysis-code"] },
        "x-argv": { option: "--purpose", each: true },
      },
    },
    additionalProperties: false,
    "x-exclusive": [["flagged", "take"]],
  },
};

async function wide() {
  const app = await ready({
    ...DOCUMENT,
    commands: [WIDE],
    features: [{ id: "checks", stage: "check", commands: ["wide"] }],
  });
  await app.press(words("menu.tools"));
  await app.press(/^wide/);
  return app;
}

test("lists, numbers and options given bare are filled in, asked about and sent", async () => {
  const app = await wide();
  await app.user.type(screen.getByLabelText(/^Folder/), "C:/papers");
  await app.press("Choose a file: files");
  await app.press("Choose a folder: files");
  expect(screen.getByLabelText(/^files/)).toHaveValue("C:/papers/論文.docx\nC:/papers");
  await app.user.type(screen.getByLabelText(/^--mark/), "smith2020{Enter}raises the risk");
  await app.user.type(screen.getByLabelText(/^--limit/), "25");
  await app.user.click(screen.getByLabelText(/^--take/));
  expect(screen.getByLabelText("Value for --take")).toHaveValue("");
  await app.press("Run");
  const question = await screen.findByRole("alertdialog");
  expect(question).toHaveTextContent(/--take\s*given without a value/);
  await app.press("Run it");
  expect(app.runs()[0]?.params.values).toEqual({
    files: ["C:/papers/論文.docx", "C:/papers"],
    mark: ["smith2020", "raises the risk"],
    limit: 25,
    take: [],
  });
});

test("a number past its limits is refused before anything is asked, and the limits are said", async () => {
  const app = await wide();
  await app.user.type(screen.getByLabelText(/^Folder/), "C:/papers");
  await app.user.type(screen.getByLabelText(/^--limit/), "1201");
  await app.user.type(screen.getByLabelText(/^--least/), "0");
  await app.user.type(screen.getByLabelText(/^--most/), "10");
  await app.press("Run");
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  expect(screen.getByText("This takes a whole number from 1 to 1200.")).toBeInTheDocument();
  expect(screen.getByText("This takes a whole number, 1 or more.")).toBeInTheDocument();
  expect(screen.getByText("This takes a whole number, 9 or less.")).toBeInTheDocument();
});

test("a list that has its choices says them, and takes no other line", async () => {
  const app = await wide();
  await app.user.type(screen.getByLabelText(/^Folder/), "C:/papers");
  const purpose = screen.getByLabelText(/^--purpose/);
  expect(purpose).toHaveAccessibleDescription(
    /^One on each line\. ?Each is one of these: drafting, analysis-code$/,
  );
  await app.user.type(purpose, "drafting{Enter}Writing");
  await app.press("Run");
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  expect(
    screen.getByText("Each line has to be one of these: drafting, analysis-code."),
  ).toBeInTheDocument();
  await app.user.clear(purpose);
  await app.user.type(purpose, "drafting{Enter}drafting");
  await app.press("Run");
  await app.press("Run it");
  expect(app.runs()[0]?.params.values).toEqual({ purpose: ["drafting", "drafting"] });
});

test("a list of numbers takes a number on each line, and gives them as numbers", async () => {
  const app = await wide();
  await app.user.type(screen.getByLabelText(/^Folder/), "C:/papers");
  const round = screen.getByLabelText(/^--round/);
  await app.user.type(round, "1{Enter}two");
  await app.press("Run");
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  expect(screen.getByText("Each line has to be a whole number, 1 or more.")).toBeInTheDocument();
  await app.user.clear(round);
  await app.user.type(round, "1{Enter}2");
  await app.press("Run");
  await app.press("Run it");
  expect(app.runs()[0]?.params.values).toEqual({ round: [1, 2] });
});

test("what is wrong with a list, a number or two options together is said beside each", async () => {
  const app = await wide();
  await app.user.type(screen.getByLabelText(/^Folder/), "C:/papers");
  await app.user.type(screen.getByLabelText(/^--mark/), "smith2020");
  await app.user.type(screen.getByLabelText(/^--limit/), "ten");
  await app.user.click(screen.getByLabelText(/^--flagged/));
  await app.user.click(screen.getByLabelText(/^--take/));
  await app.press("Run");
  expect(screen.getByRole("alert")).toHaveTextContent("4 fields");
  expect(screen.getByText("This takes 2 lines, no more and no less.")).toBeInTheDocument();
  expect(screen.getByText("This takes a whole number.")).toBeInTheDocument();
  expect(screen.getByText("This cannot be given together with --take.")).toBeInTheDocument();
  expect(screen.getByText("This cannot be given together with --flagged.")).toBeInTheDocument();
  expect(screen.getByLabelText(/^--mark/)).toHaveFocus();
});
