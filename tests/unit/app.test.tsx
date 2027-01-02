import "vscode-jsonrpc/node";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, test, vi } from "vitest";
import { App } from "../../src/App.tsx";
import { Audit } from "../../src/audit/audit.ts";
import { Desk } from "../../src/commands/desk.ts";
import { Session, SLOW } from "../../src/engine/session.ts";
import { i18n } from "../../src/i18n/index.ts";
import { Panel } from "../../src/panel/panel.ts";
import { Project } from "../../src/project/project.ts";
import { Recent } from "../../src/project/recent.ts";
import { Turns } from "../../src/project/turns.ts";
import { Providers } from "../../src/settings/providers.ts";
import { noAssistant } from "../support/assistant.ts";
import { foreign, INVENTED, notTranslated } from "../support/invented-language.ts";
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

const nothing = async () => null;
const NO_CHOICE = { file: nothing, folder: nothing, newFile: nothing };

/** Each state the first screen can be in, and a heading to wait for. */
const STATES = {
  starting: { heading: /starting/i, shell: { document: undefined } },
  ready: { heading: /ready/i, shell: {} },
  refused: { heading: /cannot use/i, shell: { document: { ...DOCUMENT, version: 2 } } },
  "refused, with no name": { heading: /cannot use/i, shell: { document: {} } },
  "not started": {
    heading: /could not start/i,
    shell: { failure: { code: "not-started", quoted: "python.exe: not found" } },
  },
  "not started, for a reason with no words": {
    heading: /could not start/i,
    shell: { failure: "not allowed" },
  },
  "an answer of another shape": {
    heading: /stopped/i,
    shell: { document: { ...DOCUMENT, gates: 5 } },
  },
  "an engine that asks no model": {
    heading: /ready/i,
    shell: { document: { ...DOCUMENT, commands: [command("check", "run every gate")] } },
  },
  "ended by itself": { heading: /stopped/i, shell: { document: undefined }, end: true },
};

async function drawn(name: keyof typeof STATES) {
  const state: { heading: RegExp; shell: Partial<StandInShell>; end?: boolean } = STATES[name];
  const shell = Object.assign(new StandInShell(), state.shell);
  const session = new Session(shell);
  const providers = new Providers(session, new StandInKeys());
  const view = render(
    <App
      session={session}
      desk={new Desk(session)}
      providers={providers}
      panel={new Panel(new Turns(session), providers, panelParts())}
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
      choose={NO_CHOICE}
    />,
  );
  await waitFor(() => shell.latest);
  if (state.end) {
    act(() => {
      shell.latest.say({ kind: "log", line: "ModuleNotFoundError: pygls" });
      shell.latest.say({ kind: "ended", status: 3, broken: null });
    });
  }
  const level = { level: 1 };
  await screen.findByRole(
    "heading",
    i18n.language === "en" ? { ...level, name: state.heading } : level,
  );
  return { shell, view };
}

afterEach(() => i18n.changeLanguage("en"));

describe.each(Object.keys(STATES) as (keyof typeof STATES)[])("%s", (name) => {
  test("is drawn, and a screen reader can use it", async () => {
    const { view } = await drawn(name);
    const { violations } = await axe.run(view.container, {
      // jsdom draws nothing, so no colour can be measured in it; the app's own test does.
      rules: { "color-contrast": { enabled: false } },
    });
    expect(violations).toEqual([]);
  });

  test("says nothing that is not in the catalogue, but what the engine said", async () => {
    await i18n.changeLanguage(INVENTED);
    const { view } = await drawn(name);
    expect(notTranslated(view.container)).toEqual([]);
  });
});

test("the test of the catalogue finds a word written in a screen", () => {
  document.body.innerHTML = `<p>${foreign("Hello")}</p><p data-from="engine">ok</p>
    <p>Hello</p><button aria-label="Close">${foreign("x")}</button>`;
  expect(notTranslated(document.body)).toEqual(["Hello", "Close"]);
  document.body.innerHTML = "";
});

test("ready, it says which engine runs and what it can do", async () => {
  await drawn("ready");
  expect(screen.getByText(/9\.9\.9/)).toBeInTheDocument();
  expect(screen.getByText(/4 commands/)).toBeInTheDocument();
});

test("an engine that asks no model has no page for a panel, nor for the services that run one", async () => {
  const { view } = await drawn("ready");
  const names = [i18n.t("menu.panel"), i18n.t("menu.settings")];
  for (const name of names) expect(screen.getByRole("button", { name })).toBeInTheDocument();
  view.unmount();
  await drawn("an engine that asks no model");
  expect(screen.getByRole("button", { name: i18n.t("menu.tools") })).toBeInTheDocument();
  for (const name of names) expect(screen.queryByRole("button", { name })).toBeNull();
});

test("refused, it says both numbers and shows nothing of the document", async () => {
  await drawn("refused");
  expect(screen.getByText(/9\.9\.9/)).toBeInTheDocument();
  expect(screen.queryByText(/commands/)).not.toBeInTheDocument();
});

test("not started, it says why in words of its own, and quotes Windows", async () => {
  await drawn("not started");
  expect(screen.getByText(/Windows could not start/)).toBeInTheDocument();
  expect(screen.getByText("python.exe: not found")).toHaveAttribute("data-from", "outside");
});

test("slow to start, it shows the log and starts the engine again when asked", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    const { shell } = await drawn("starting");
    act(() => shell.latest.say({ kind: "log", line: "loading" }));
    await act(() => vi.advanceTimersByTimeAsync(SLOW));
    expect(screen.getByRole("heading", { level: 1, name: /starting/i })).toBeInTheDocument();
    const log = screen.getByText("loading");
    expect(log).toHaveAttribute("data-from", "engine");
    // It grows, and a screen reader would read all of it again at each line.
    expect(log.closest("[aria-live]")).toHaveAttribute("aria-live", "off");
    // It scrolls, which the keyboard can do only where it can go.
    expect(screen.getByRole("region", { name: /wrote last/i })).toHaveAttribute("tabindex", "0");
    shell.document = DOCUMENT;
    screen.getByRole("button", { name: /start the engine again/i }).click();
    expect(await screen.findByRole("heading", { level: 1, name: /ready/i })).toBeInTheDocument();
  } finally {
    vi.useRealTimers();
  }
});

test("stopped, it shows the log and starts the engine again when asked", async () => {
  const { shell } = await drawn("ended by itself");
  expect(screen.getByText("ModuleNotFoundError: pygls")).toBeInTheDocument();
  expect(screen.getByText(/exit status was 3/)).toBeInTheDocument();
  shell.document = DOCUMENT;
  await userEvent.click(screen.getByRole("button", { name: /start the engine again/i }));
  expect(await screen.findByRole("heading", { level: 1, name: /ready/i })).toBeInTheDocument();
  expect(shell.starts).toHaveLength(2);
});
