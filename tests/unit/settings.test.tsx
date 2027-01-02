import "vscode-jsonrpc/node";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, test } from "vitest";
import { App } from "../../src/App.tsx";
import { Audit } from "../../src/audit/audit.ts";
import { Desk } from "../../src/commands/desk.ts";
import { Session } from "../../src/engine/session.ts";
import { i18n } from "../../src/i18n/index.ts";
import { Panel } from "../../src/panel/panel.ts";
import { Project } from "../../src/project/project.ts";
import { Recent } from "../../src/project/recent.ts";
import { Turns } from "../../src/project/turns.ts";
import { Providers } from "../../src/settings/providers.ts";
import { noAssistant } from "../support/assistant.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import { PROVIDERS, StandInKeys } from "../support/keys.ts";
import { panelParts } from "../support/panel-parts.ts";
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
} from "../support/shell.ts";

const nothing = async () => null;
const NO_CHOICE = { file: nothing, folder: nothing, newFile: nothing };
/** Invented, and of the shape of none. */
const KEY = "invented-key-of-a-person";
const MISTRAL = "MISTRAL_API_KEY https://api.mistral.ai/v1";
const OPENROUTER = "OPENROUTER_API_KEY https://openrouter.ai/api/v1";
const words = (key: string, given = {}) => i18n.t(key as "name", given);

/** Settings, as the person comes to it, before the engine has answered. */
async function opened(keys = new StandInKeys()) {
  const shell = new StandInShell();
  const session = new Session(shell);
  const providers = new Providers(session, keys);
  render(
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
      choose={NO_CHOICE}
      providers={providers}
      panel={new Panel(new Turns(session), providers, panelParts())}
    />,
  );
  const user = userEvent.setup();
  const press = async (name: string | RegExp) =>
    user.click(await screen.findByRole("button", { name }));
  await press(words("menu.settings"));
  const asked = () => shell.latest.sent.map((one) => JSON.parse(one)).at(-1);
  const answers = (answer: object) =>
    act(async () => {
      const text = JSON.stringify({ jsonrpc: "2.0", id: asked().id, ...answer });
      shell.latest.say({ kind: "message", text });
    });
  const lists = (document: object = PROVIDERS) =>
    answers({ result: { exit: 0, line: [], json: document } });
  /** What the page has on one provider. */
  const of = (who: string) => within(screen.getByRole("region", { name: who }));
  return { shell, keys, user, press, asked, answers, lists, of };
}

type Opened = Awaited<ReturnType<typeof opened>>;

const FOUND = {
  version: "0.40.1",
  models: [
    { name: "a:8b", elsewhere: null },
    { name: "b:cloud", elsewhere: "https://ollama.com" },
  ],
};
const HELD = () => {
  const keys = new StandInKeys();
  keys.kept.set(MISTRAL, KEY).set(OPENROUTER, KEY);
  keys.found = FOUND;
  return keys;
};

/** Each state of the page, reached as a person reaches it. */
const STATES: Record<string, { keys?: () => StandInKeys; reach: (page: Opened) => Promise<void> }> =
  {
    "the engine asked": { reach: async () => {} },
    "the engine not answering": {
      reach: ({ answers }) => answers({ error: { code: -32602, message: "json: unknown" } }),
    },
    "no key": { reach: ({ lists }) => lists() },
    "two keys and Ollama": { keys: HELD, reach: ({ lists }) => lists() },
    "a key being typed": {
      reach: async ({ lists, press }) => {
        await lists();
        await press(words("keys.add_for", { who: "Mistral" }));
      },
    },
    "a key that is refused": {
      keys: () => {
        const keys = new StandInKeys();
        keys.failures.keep = { code: "not-a-key", quoted: null };
        keys.failures.ollama = { code: "no-look", quoted: "no socket" };
        return keys;
      },
      reach: async (page) => {
        await STATES["a key being typed"]?.reach(page);
        await page.press(words("keys.keep"));
      },
    },
    "a key to remove": {
      keys: HELD,
      reach: async ({ lists, press }) => {
        await lists();
        await press(words("keys.remove_for", { who: "Mistral" }));
        await screen.findByRole("alertdialog");
      },
    },
    "Windows refusing its store": {
      keys: () => {
        const keys = new StandInKeys();
        keys.failures.held = { code: "no-store", quoted: "Access is denied." };
        return keys;
      },
      reach: ({ lists }) => lists(),
    },
    "a sign-in": {
      reach: async ({ lists, press }) => {
        await lists();
        await press(words("signin.start"));
      },
    },
  };

afterEach(() => i18n.changeLanguage("en"));

describe.each(Object.entries(STATES))("%s", (_, { keys, reach }) => {
  test("can be used with a screen reader", async () => {
    await reach(await opened(keys?.()));
    const { violations } = await axe.run(document.body, {
      rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
    });
    expect(violations.map((one) => [one.id, one.nodes.map((node) => node.html)])).toEqual([]);
  });

  test("says nothing that is not in the catalogue, but what the engine said", async () => {
    await i18n.changeLanguage(INVENTED);
    await reach(await opened(keys?.()));
    expect(notTranslated(document.body)).toEqual([]);
  });
});

test("each service the engine knows is there once, with what it says it does", async () => {
  const { asked, lists, of } = await opened();
  expect(asked()).toMatchObject({
    method: "run",
    params: { command: "review", values: { providers: true, json: true } },
  });
  expect(asked().params).not.toHaveProperty("folder");
  await lists();
  const named = screen.getAllByRole("heading", { level: 3 }).map((one) => one.textContent);
  expect(named).toEqual(["Mistral", "Moonshot", "Kimi", "OpenRouter", "Ollama"]);
  expect(of("Mistral").getByText("May train on your text")).toBeInTheDocument();
  expect(of("Moonshot").getByText("Says it trains its models on your text")).toBeInTheDocument();
  const mistral = of("Mistral");
  expect(mistral.getByText("what Mistral says of training")).toHaveAttribute("lang", "en");
  expect(mistral.getByText("Look at the switch before the first run.")).toBeInTheDocument();
  // The day it was read, in whatever part of the world the person is.
  expect(mistral.getByText(/December 24, 2026/)).toBeInTheDocument();
  const link = mistral.getByRole("link", { name: "Terms of Mistral", hidden: true });
  expect(link).toHaveAttribute("href", "https://mistral.example.org/terms");
  expect(link).toHaveAttribute("target", "_blank");
  // One that has no pages is not said to be read there.
  expect(of("Ollama").getAllByText(/^From its own pages/)).toHaveLength(1);
  // Whom Ollama passes a request on to has terms of its own.
  expect(of("Ollama").getByText("what Elsewhere says of training")).toBeInTheDocument();
});

test("a key is kept for its own address, and the window does not have it after", async () => {
  const { keys, user, press, lists, of } = await opened();
  await lists();
  expect(of("Mistral").getByText("The app has no key.")).toBeInTheDocument();
  await press("Add a key for Mistral");
  const field = screen.getByLabelText("Your key for Mistral");
  expect(field).toHaveFocus();
  expect(field).toHaveAttribute("type", "password");
  expect(of("Mistral").getByText("https://api.mistral.ai/v1")).toBeInTheDocument();
  await user.type(field, KEY);
  await press("Keep this key");
  expect([...keys.kept]).toEqual([[MISTRAL, KEY]]);
  expect(await screen.findByRole("button", { name: "Replace the key for Mistral" })).toHaveFocus();
  expect(of("Mistral").getByText("Windows keeps your key.")).toBeInTheDocument();
  expect(document.body.innerHTML).not.toContain(KEY);
  // Nor is it there when the field is opened again.
  await press("Replace the key for Mistral");
  expect(screen.getByLabelText("Your key for Mistral")).toHaveValue("");
  await press("Cancel");
  expect(keys.kept.get(MISTRAL)).toBe(KEY);
});

test("the two services that share a variable have a key each", async () => {
  const { keys, user, press, lists, of } = await opened();
  await lists();
  await press("Add a key for Kimi");
  await user.type(screen.getByLabelText("Your key for Kimi"), `${KEY}{Enter}`);
  await waitFor(() => expect(of("Kimi").getByText("Windows keeps your key.")).toBeInTheDocument());
  expect(of("Moonshot").getByText("The app has no key.")).toBeInTheDocument();
  expect([...keys.kept.keys()]).toEqual(["MOONSHOT_API_KEY https://api.moonshot.cn/v1"]);
});

test("a key that is refused says why at the field, and what was typed stays to be put right", async () => {
  const { keys, user, press, lists } = await opened();
  keys.failures.keep = { code: "not-a-key", quoted: null };
  await lists();
  await press("Add a key for Mistral");
  const field = screen.getByLabelText("Your key for Mistral");
  await user.type(field, "two words");
  await press("Keep this key");
  await waitFor(() => expect(field).toBeInvalid());
  expect(field).toHaveAccessibleDescription(/This is not a key the app can keep/);
  expect(field).toHaveValue("two words");
  await press("Cancel");
  await press("Add a key for Mistral");
  expect(screen.getByLabelText("Your key for Mistral")).toBeValid();
});

test("a key that was refused is not said to be the one Windows has, to who comes back", async () => {
  const keys = HELD();
  keys.failures.keep = { code: "not-a-key", quoted: null };
  const { user, press, lists, of } = await opened(keys);
  await lists();
  await press(words("keys.replace_for", { who: "Mistral" }));
  await user.keyboard("two words");
  await press(words("keys.keep"));
  await of("Mistral").findByText(words("keys.faults.not-a-key"));
  await press(words("menu.tools"));
  await press(words("menu.settings"));
  await lists();
  expect(of("Mistral").getByRole("status").textContent).toBe(words("keys.held"));
  expect(of("Mistral").queryByRole("alert")).toBeNull();
});

test("a key is removed only on a yes", async () => {
  const { keys, press, lists, of } = await opened(HELD());
  await lists();
  await press("Remove the key for Mistral");
  expect(await screen.findByRole("button", { name: "Leave it" })).toHaveFocus();
  await press("Leave it");
  expect(keys.kept.has(MISTRAL)).toBe(true);
  await press("Remove the key for Mistral");
  await press("Remove the key");
  await waitFor(() => expect(of("Mistral").getByText("The app has no key.")).toBeInTheDocument());
  expect([...keys.kept.keys()]).toEqual([OPENROUTER]);
  expect(await screen.findByRole("button", { name: "Add a key for Mistral" })).toHaveFocus();
});

test("that keys stay when the app is removed is said while they can still be removed here", async () => {
  await opened();
  expect(screen.getByText(/^If you remove the app, your keys stay in Windows/)).toBeInTheDocument();
});

test("a change Windows undid is said, and Windows is asked again what it has", async () => {
  const { keys, press, lists, of } = await opened(HELD());
  await lists();
  keys.failures.forget = { code: "not-changed", quoted: null };
  await press("Remove the key for Mistral");
  await press("Remove the key");
  expect(await of("Mistral").findByRole("alert")).toHaveTextContent("Windows did not keep");
  expect(keys.asked.slice(-2)).toEqual(["forget", "held"]);
});

test("OpenRouter's sign-in is waited for, can be stopped, and ends with a key", async () => {
  const { keys, press, lists, of } = await opened();
  await lists();
  await press("Sign in with OpenRouter");
  expect(keys.signIns).toHaveLength(1);
  expect(keys.signIns[0]?.page.done).toMatch(/close this page/);
  await press("Stop waiting");
  expect(await of("OpenRouter").findByText("The app has no key.")).toBeInTheDocument();
  expect(of("OpenRouter").queryByRole("alert")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Add a key for OpenRouter" })).toHaveFocus();
  await press("Sign in with OpenRouter");
  await act(async () => keys.signIns[1]?.failed({ code: "no-key-made", quoted: "403" }));
  expect(of("OpenRouter").getByRole("alert")).toHaveTextContent(/made no key.*403/);
  await press("Sign in with OpenRouter");
  await act(async () => keys.signIns[2]?.made());
  expect(of("OpenRouter").getByText("Windows keeps your key.")).toBeInTheDocument();
  expect(of("Mistral").queryByText("Sign in with OpenRouter")).not.toBeInTheDocument();
});

test("why a sign-in failed is still there for who comes back to the page", async () => {
  const { keys, press, lists, of } = await opened();
  await lists();
  await press("Sign in with OpenRouter");
  await press("All tools");
  await act(async () => keys.signIns[0]?.failed({ code: "no-key-made", quoted: "403" }));
  await press("Settings");
  await lists();
  expect(await of("OpenRouter").findByText("The app has no key.")).toBeInTheDocument();
  expect(of("OpenRouter").getByRole("alert")).toHaveTextContent("403");
});

test("a sign-in that ends does not take the person from what they type", async () => {
  const { keys, user, press, lists } = await opened();
  await lists();
  await press("Sign in with OpenRouter");
  await press("Add a key for Mistral");
  await user.type(screen.getByLabelText("Your key for Mistral"), "inven");
  await act(async () => keys.signIns[0]?.made());
  expect(
    await screen.findByRole("button", { name: "Replace the key for OpenRouter" }),
  ).toBeInTheDocument();
  expect(screen.getByLabelText("Your key for Mistral")).toHaveFocus();
});

test("Ollama's models are named, with those that run elsewhere, and it can be looked for again", async () => {
  const { keys, press, lists, of } = await opened();
  await lists();
  expect(of("Ollama").getByRole("status")).toHaveTextContent(/is not running on this computer/);
  keys.found = FOUND;
  await press("Look again");
  expect(await of("Ollama").findByText(/^Ollama 0\.40\.1 is running/)).toBeInTheDocument();
  const models = of("Ollama").getAllByRole("listitem").slice(0, 2);
  expect(models.map((one) => one.textContent?.trim())).toEqual([
    "a:8b",
    "b:cloud does not run on this computer",
  ]);
  keys.found = { version: "0.40.1", models: [] };
  await press("Look again");
  expect(await of("Ollama").findByText(/It has no model yet/)).toBeInTheDocument();
  keys.found = { version: "0.40.1", models: null };
  await press("Look again");
  expect(await of("Ollama").findByText(/did not say which models it has/)).toBeInTheDocument();
});

test("a look for Ollama that ends late does not undo what a newer one found", async () => {
  const { keys, press, lists, of } = await opened();
  await lists();
  const slow = Promise.withResolvers<void>();
  keys.holds.ollama = slow.promise;
  await press("Look again");
  delete keys.holds.ollama;
  keys.found = FOUND;
  await press("Look again");
  expect(await of("Ollama").findByText(/^Ollama 0\.40\.1 is running/)).toBeInTheDocument();
  await act(async () => slow.resolve());
  expect(of("Ollama").getByText(/^Ollama 0\.40\.1 is running/)).toBeInTheDocument();
});

test("the engine is asked again at once, however long the look for Ollama takes", async () => {
  const keys = new StandInKeys();
  keys.holds.ollama = new Promise(() => {});
  const { answers, press, lists } = await opened(keys);
  await answers({ error: { code: -32602, message: "json: unknown argument" } });
  await press("Ask again");
  await lists();
  expect(screen.getByRole("region", { name: "Mistral" })).toBeInTheDocument();
});

test("what was wrong is no longer said once Windows has answered", async () => {
  const { keys, press, lists, of } = await opened(HELD());
  keys.failures.held = { code: "no-store", quoted: "Access is denied." };
  await lists();
  expect(of("Mistral").getByRole("alert")).toHaveTextContent("Access is denied.");
  delete keys.failures.held;
  await press("Settings");
  await lists();
  expect(await of("Mistral").findByText("Windows keeps your key.")).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("a key that Windows is being given can no longer be cancelled", async () => {
  const { keys, user, press, lists } = await opened();
  await lists();
  const slow = Promise.withResolvers<void>();
  keys.holds.keep = slow.promise;
  await press("Add a key for Mistral");
  await user.type(screen.getByLabelText("Your key for Mistral"), KEY);
  await press("Keep this key");
  await press("Cancel");
  expect(screen.getByLabelText("Your key for Mistral")).toHaveValue(KEY);
  await act(async () => slow.resolve());
  expect(await screen.findByRole("button", { name: "Replace the key for Mistral" })).toHaveFocus();
});

test("a key the engine has already is said to be the one it uses", async () => {
  const { lists, of } = await opened();
  const [first, ...others] = PROVIDERS.providers;
  const set = { ...first, key: { variable: "MISTRAL_API_KEY", state: "set" } };
  await lists({ ...PROVIDERS, providers: [set, ...others] });
  expect(of("Mistral").getByText("MISTRAL_API_KEY")).toBeInTheDocument();
  expect(of("Kimi").queryByText("MOONSHOT_API_KEY")).not.toBeInTheDocument();
});

test("an engine that gives no list is quoted, and asked again", async () => {
  const { answers, press, lists } = await opened();
  await answers({ error: { code: -32602, message: "json: unknown argument" } });
  expect(screen.getByRole("alert")).toHaveTextContent("json: unknown argument");
  await press("Ask again");
  await lists();
  expect(screen.getByRole("region", { name: "Mistral" })).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("a provider of a paper's own is not in Settings", async () => {
  const { lists } = await opened();
  const added = { ...PROVIDERS.providers[0], name: "lab", builtin: false, terms: null };
  await lists({ ...PROVIDERS, providers: [...PROVIDERS.providers, added] });
  expect(screen.queryByRole("region", { name: "lab" })).not.toBeInTheDocument();
});

test("another document than the one asked for is not read as a list", async () => {
  const { lists } = await opened();
  await lists({ ...PROVIDERS, schema: "manuscript-guard/review-providers/3" });
  expect(screen.getByRole("alert")).toHaveTextContent("did not say which providers");
});
