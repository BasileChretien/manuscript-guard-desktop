import "vscode-jsonrpc/node";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, test } from "vitest";
import { App } from "../../src/App.tsx";
import { Desk } from "../../src/commands/desk.ts";
import type { Sending } from "../../src/engine/sending.ts";
import { Session } from "../../src/engine/session.ts";
import { i18n } from "../../src/i18n/index.ts";
import { Panel } from "../../src/panel/panel.ts";
import { Providers } from "../../src/settings/providers.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import { StandInKeys } from "../support/keys.ts";
import { SENDING } from "../support/sending.ts";
import { StandInShell } from "../support/shell.ts";

const nothing = async () => null;
const NO_CHOICE = { file: nothing, folder: nothing, newFile: nothing };
const FOLDER = "C:/papers/論文";
const MISTRAL = { variable: "MISTRAL_API_KEY", address: "https://api.mistral.ai/v1" };
const LAB = { variable: "LAB_KEY", address: "https://llm.example.org/v1" };
const words = (key: string, given = {}) => i18n.t(key as "name", given);

const withKeys = (...places: { variable: string; address: string }[]) => {
  const keys = new StandInKeys();
  for (const { variable, address } of places) keys.kept.set(`${variable} ${address}`, "invented");
  return keys;
};

async function opened(keys = withKeys(MISTRAL, LAB)) {
  const shell = new StandInShell();
  const session = new Session(shell);
  const providers = new Providers(session, keys);
  const panel = new Panel(session, providers);
  const desk = new Desk(session);
  render(
    <App session={session} desk={desk} choose={NO_CHOICE} providers={providers} panel={panel} />,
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
  /** The person asks what would be sent, and the engine says it. */
  const shows = async (change: Partial<Sending> = {}) => {
    const field = screen.getByLabelText(new RegExp(`^${words("panel.folder")}`));
    await user.clear(field);
    await user.type(field, FOLDER);
    await press(words("panel.look"));
    await answers({ result: { exit: 0, line: [], json: { ...SENDING, ...change } } });
  };
  /** And says yes. */
  const sends = async (change: Partial<Sending> = {}) => {
    await shows(change);
    await press(words("panel.send"));
    await press(words("ask_panel.yes"));
  };
  return { shell, keys, user, press, sent, runs, says, answers, shows, sends };
}

type Opened = Awaited<ReturnType<typeof opened>>;

const STATES: Record<string, (page: Opened) => Promise<void>> = {
  "the form": async () => {},
  "no folder": async ({ press }) => press(words("panel.look")),
  "what would be sent": ({ shows }) => shows(),
  "nothing that can be sent": ({ shows }) => shows({ stops: ["the custodian says no"] }),
  "nothing left to send": ({ shows }) => shows({ size: { ...SENDING.size, calls: 0 }, to: [] }),
  "the question": async ({ shows, press }) => {
    await shows();
    await press(words("panel.send"));
    await screen.findByRole("alertdialog");
  },
  "a paper with no models": async (page) => {
    await page.shows();
    await page.press(words("panel.look"));
    const id = page.runs().at(-1).id;
    const text = "manuscript-guard: paper.yaml lists no models to read the panel.\n";
    await page.says({ method: "job/output", params: { id, stream: "stderr", text } });
    await page.answers({ result: { exit: 2, line: [], json: null } });
  },
  "a panel that reads": async (page) => {
    await page.sends();
    const id = page.runs().at(-1).id;
    const text = "statistics by mistral/large: 4 findings\n";
    await page.says({ method: "job/output", params: { id, stream: "stdout", text } });
    await page.says({ method: "job/step", params: { id, step: "calls", done: 1, total: 5 } });
  },
  "a panel that has read": async (page) => {
    await STATES["a panel that reads"]?.(page);
    await page.answers({ result: { exit: 0, line: [], json: null } });
  },
};

afterEach(() => i18n.changeLanguage("en"));

describe.each(Object.entries(STATES))("%s", (_, reach) => {
  test("can be used with a screen reader", async () => {
    await reach(await opened());
    const { violations } = await axe.run(document.body, {
      rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
    });
    expect(violations.map((one) => [one.id, one.nodes.map((node) => node.html)])).toEqual([]);
  });

  test("says nothing that is not in the catalogue, but what the engine said", async () => {
    await i18n.changeLanguage(INVENTED);
    await reach(await opened());
    expect(notTranslated(document.body)).toEqual([]);
  });
});

test("what would be sent is asked for with a run that sends nothing", async () => {
  const { shows, runs, shell } = await opened();
  await shows();
  expect(runs()).toHaveLength(1);
  expect(runs()[0].params).toEqual({
    command: "review",
    values: { run: true, dry_run: true, json: true },
    folder: FOLDER,
  });
  expect(shell.keyed).toEqual([]);
});

test("the page says what goes, to whom, on what terms and how much, and takes the focus", async () => {
  const { shows } = await opened();
  await shows();
  const page = within(screen.getByRole("region", { name: "What would be sent" }));
  expect(screen.getByRole("region", { name: "What would be sent" })).toHaveFocus();
  expect(page.getByText(/^Round 2: 5 calls, for 2 reviewers and 3 models/)).toBeInTheDocument();
  for (const said of [
    "manuscript/main.md",
    "authors.yaml",
    "the reviewer's own role, remit and reason",
    "C:\\papers\\論文\\build\\review\\round-2\\dry-run\\as-text.txt",
    "statistics: lab/a-model",
    "adversarial: A colleague",
    "No cap is set on a reply.",
  ]) {
    expect(page.getByText(said), said).toBeInTheDocument();
  }
  expect(page.getByText(/1 result has no value in the text yet/)).toBeInTheDocument();
  expect(page.getByText(/1 reading is there already/)).toBeInTheDocument();
  const mistral = within(page.getByRole("region", { name: "Mistral" }));
  expect(mistral.getByText(/2 calls, about 61 kB, to/)).toHaveTextContent("api.mistral.ai");
  expect(mistral.getByText("May train on your text")).toBeInTheDocument();
  expect(mistral.getByText("what Mistral says of training")).toBeInTheDocument();
  // One the paper adds: whoever wrote the paper chose its address.
  const lab = within(page.getByRole("region", { name: "lab" }));
  expect(lab.getByText(/The engine does not know this provider/)).toHaveTextContent(LAB.address);
  expect(lab.getByText("The app does not know its terms")).toBeInTheDocument();
});

test("nothing is sent without a yes, and the question says to whom and on what terms", async () => {
  const { shows, press, runs } = await opened();
  await shows();
  await press("Send it to be read");
  const question = within(await screen.findByRole("alertdialog"));
  expect(question.getByRole("button", { name: "Not now" })).toHaveFocus();
  expect(question.getByRole("heading")).toHaveTextContent("Send your paper to these providers?");
  expect(question.getByText("manuscript/main.md")).toBeInTheDocument();
  for (const host of ["api.mistral.ai", "localhost:11434", "llm.example.org"]) {
    expect(question.getByText(new RegExp(host))).toBeInTheDocument();
  }
  expect(question.getByText("what Mistral says of training")).toBeInTheDocument();
  expect(question.getByText("Look at the switch before the first run.")).toBeInTheDocument();
  expect(question.getAllByText(/said this on December 24, 2026/)).toHaveLength(2);
  expect(question.getByText(/The app does not know what it does/)).toBeInTheDocument();
  await press("Not now");
  expect(runs()).toHaveLength(1);
});

test("on a yes, what was shown is sent, with the keys of those it goes to and no other", async () => {
  const { sends, runs, shell } = await opened(
    withKeys(MISTRAL, LAB, { ...MISTRAL, address: "https://elsewhere.example.org" }),
  );
  await sends({ one_each: true });
  expect(shell.keyed).toHaveLength(1);
  expect(runs()[1].params).toEqual({
    command: "review",
    values: { run: true, yes: true, agreed: SENDING.fingerprint, round: 2, one_each: true },
    folder: FOLDER,
    keys: [MISTRAL, LAB],
  });
});

test("where a key is missing it is said and can be added there, and nothing is sent until then", async () => {
  const { shows, press, runs, user } = await opened(withKeys(MISTRAL));
  await shows();
  expect(screen.getByText(/Before this can be sent, add a key for/)).toHaveTextContent("lab");
  await press("Send it to be read");
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  const send = screen.getByRole("button", { name: "Send it to be read" });
  expect(send).toHaveAttribute("aria-disabled", "true");
  await press("Add a key for lab");
  await user.type(screen.getByLabelText("Your key for lab"), "invented{Enter}");
  await waitFor(() =>
    expect(screen.queryByText(/Before this can be sent/)).not.toBeInTheDocument(),
  );
  expect(send).toHaveAttribute("aria-disabled", "false");
  await press("Send it to be read");
  await press("Send it");
  expect(runs()[1].params.keys).toEqual([MISTRAL, LAB]);
});

test("a key the engine has already is enough, and the shell is asked for none of it", async () => {
  const { sends, runs, shell } = await opened(withKeys());
  const [mistral] = SENDING.to;
  if (!mistral) throw new Error("the example has a provider");
  await sends({ to: [{ ...mistral, key: { variable: "MISTRAL_API_KEY", state: "set" } }] });
  expect(runs()[1].params).not.toHaveProperty("keys");
  expect(shell.keyed).toEqual([]);
});

test("what the engine would not send is said, and cannot be asked for", async () => {
  const { shows, press } = await opened();
  await shows({ stops: ["The data custodian allows no provider."] });
  expect(screen.getByRole("alert")).toHaveTextContent("The data custodian allows no provider.");
  await press("Send it to be read");
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
});

test("where every reading is there, what a call would hold is not listed", async () => {
  const { shows } = await opened();
  await shows({ size: { ...SENDING.size, calls: 0 } });
  expect(screen.getByText(/^There is nothing to send/)).toBeInTheDocument();
  // Who else the round waits for still matters.
  expect(screen.getByText("adversarial: A colleague")).toBeInTheDocument();
  expect(screen.queryByText("manuscript/main.md")).not.toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "Mistral" })).not.toBeInTheDocument();
});

test("another choice or another paper takes away what was shown", async () => {
  const { shows, press, user, runs, answers } = await opened();
  await shows();
  await user.click(screen.getByRole("switch", { name: "One model for each reviewer" }));
  expect(screen.queryByText("manuscript/main.md")).not.toBeInTheDocument();
  await press("See what would be sent");
  expect(runs()[1].params.values).toMatchObject({ dry_run: true, one_each: true });
  await answers({ result: { exit: 0, line: [], json: SENDING } });
  expect(screen.getByText("manuscript/main.md")).toBeInTheDocument();
  await user.type(screen.getByLabelText(/^Folder of the paper/), "-2");
  expect(screen.queryByText("manuscript/main.md")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Send it to be read" })).not.toBeInTheDocument();
});

test("the analysis plan is asked about by its name", async () => {
  const { shows, press, user, runs } = await opened();
  await user.click(screen.getByRole("switch", { name: /^Have the analysis plan read/ }));
  await shows({ design: true });
  expect(runs()[0].params.values).toMatchObject({ design: true });
  await press("Send it to be read");
  expect(
    await screen.findByText("Send your analysis plan to these providers?"),
  ).toBeInTheDocument();
  await press("Send it");
  expect(runs()[1].params.values).toMatchObject({ design: true, yes: true });
});

test("the engine's reason is shown where it cannot say what it would send", async () => {
  const page = await opened();
  await STATES["a paper with no models"]?.(page);
  expect(screen.getByRole("alert")).toHaveTextContent("did not say what it would send");
  expect(screen.getByText(/lists no models/)).toHaveAttribute("lang", "en");
});

test("a run is stopped by the engine, and what that means for what was sent is said", async () => {
  const page = await opened();
  await page.sends();
  expect(screen.getByRole("button", { name: "See what would be sent" })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await page.press("Stop");
  expect(page.sent().at(-1)).toMatchObject({ method: "$/cancelRequest" });
  await page.answers({ error: { code: -32800, message: "cancelled" } });
  expect(screen.getByText(/What had been sent cannot be called back/)).toBeInTheDocument();
});

test("what was agreed to is agreed to once", async () => {
  const page = await opened();
  await page.sends();
  await page.answers({ result: { exit: 0, line: [], json: null } });
  expect(screen.getByText(/It has finished\./)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Send it to be read" })).not.toBeInTheDocument();
  await page.press("See what would be sent");
  expect(page.runs()).toHaveLength(3);
});

test("a run the shell had no key for says what is missing, and that nothing went", async () => {
  const { sends, shell } = await opened();
  shell.keyless = { code: "no-key", quoted: "MISTRAL_API_KEY" };
  await sends();
  expect(await screen.findByText(/There is no key for this provider/)).toBeInTheDocument();
});

test.each([
  ["busy", { code: -32001, message: "busy", data: { command: "build" } }, /build still runs/],
  ["refused", { code: -32602, message: "agreed: unknown" }, /agreed: unknown/],
])("a run that is %s says why", async (_, error, said) => {
  const page = await opened();
  await page.sends();
  await page.answers({ error });
  expect(screen.getByText(said)).toBeInTheDocument();
});

test("the panel goes on while the person is on another page, and is there when they come back", async () => {
  const page = await opened();
  await STATES["a panel that reads"]?.(page);
  await page.press("Settings");
  await page.press("Review panel");
  expect(screen.getByText(/statistics by mistral\/large: 4 findings/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Stop" })).toBeInTheDocument();
});
