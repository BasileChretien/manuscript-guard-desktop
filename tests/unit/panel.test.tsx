import "vscode-jsonrpc/node";
import { screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, describe, expect, test } from "vitest";
import type { Recipient, Sending } from "../../src/engine/sending.ts";
import { i18n } from "../../src/i18n/index.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import {
  FOLDER,
  LAB,
  MISTRAL,
  type Opened,
  opened,
  withKeys,
  words,
} from "../support/panel-page.tsx";
import { SENDING } from "../support/sending.ts";

/** What the engine says where the round waits for a person alone, with exit status 1. */
const NOTHING: Partial<Sending> = {
  size: { calls: 0, largest_tokens: 0, bytes: 0 },
  to: SENDING.to.map((one) => ({ ...one, calls: 0, bytes: 0 })),
  calls: [],
  as_text: null,
  fingerprint: null,
};
const [mistral, ollama, lab] = SENDING.to as [Recipient, Recipient, Recipient];
/** What the engine says where the Ollama of this computer is off. */
const OFF: Partial<Sending> = {
  to: [
    {
      ...ollama,
      goes: "not-known",
      where: "it is not known whether all 2 stay on this machine: Ollama did not answer (a:8b)",
    },
  ],
  models: ["ollama/a:8b"],
  calls: ["statistics", "adversarial"].map((reviewer) => ({
    reviewer,
    reader: "ollama/a:8b",
    goes: "not-known",
  })),
  size: { calls: 2, largest_tokens: 7534, bytes: 60_000 },
  stops: ["Ollama did not answer, so it is not known where a:8b runs. Start Ollama and ask again."],
};

/** And where it has one model of its servers besides, which the engine says by the name alone. It then
 * says of Ollama that it passes on what it is sent. */
const PARTLY: Partial<Sending> = {
  ...OFF,
  to: [{ ...ollama, where: "it is not known whether 1 stays (a:8b); 1 leaves (gpt-oss:cloud)" }],
  models: ["ollama/a:8b", "ollama/gpt-oss:cloud"],
  calls: [
    { reviewer: "statistics", reader: "ollama/a:8b", goes: "not-known" },
    { reviewer: "statistics", reader: "ollama/gpt-oss:cloud", goes: "passed-on" },
  ],
};

/** The engine says that what was asked last waits for an agent's tool. */
const waits = (page: Opened) =>
  page.says({ method: "job/waiting", params: { id: page.runs().at(-1).id, command: "bind" } });

const STATES: Record<string, (page: Opened) => Promise<void>> = {
  "the form": async () => {},
  "no folder": async ({ press }) => press(words("panel.look")),
  "what would be sent": ({ shows }) => shows(),
  "nothing that can be sent": ({ shows }) => shows({ stops: ["the custodian says no"] }),
  "Ollama that did not say where a model runs": ({ shows }) => shows(OFF),
  "Ollama that did not say it of one model": ({ shows }) => shows(PARTLY),
  "nothing left to send": ({ shows }) => shows(NOTHING, 1),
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
  "a paper that an agent works in": async (page) => {
    await page.shows();
    await page.press(words("panel.look"));
    await waits(page);
  },
  "a panel that waits for an agent's tool": async (page) => {
    await page.sends();
    await waits(page);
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
  expect(page.getByText("Round 2: 5 calls. Reviewers: 2. Models: 3.")).toBeInTheDocument();
  expect(page.getByText(/^The paper in this folder/)).toHaveTextContent(SENDING.project);
  // There may have been a round before it, with a panel of the author's.
  expect(page.getByText(/^This round has no panel of its own yet/)).toBeInTheDocument();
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
  const known = within(page.getByRole("region", { name: "Mistral" }));
  expect(known.getByText(/2 calls, about 61 kB, to/)).toHaveTextContent("api.mistral.ai");
  expect(known.getByText("mistral/large")).toBeInTheDocument();
  expect(known.getByText("May train on your text")).toBeInTheDocument();
  expect(known.getByText("what Mistral says of training")).toBeInTheDocument();
  // One the paper adds: whoever wrote the paper chose its address.
  const added = within(page.getByRole("region", { name: "lab" }));
  expect(added.getByText(/The engine does not know this provider/)).toHaveTextContent(LAB.address);
  expect(added.getByText(/Give it a key only if you know/)).toBeInTheDocument();
  expect(added.getByText("The app does not know its terms")).toBeInTheDocument();
});

test("nothing is sent without a yes, and the question says to whom and on what terms", async () => {
  const { shows, press, runs } = await opened();
  await shows();
  await press("Send it to be read");
  const question = within(await screen.findByRole("alertdialog"));
  expect(question.getByRole("button", { name: "Not now" })).toHaveFocus();
  expect(question.getByRole("heading")).toHaveTextContent("Send your paper to these providers?");
  expect(question.getByText(/^The paper in this folder/)).toHaveTextContent(SENDING.project);
  expect(question.getByText("manuscript/main.md")).toBeInTheDocument();
  for (const host of ["api.mistral.ai", "localhost:11434", "llm.example.org ("]) {
    expect(question.getByText((said) => said.startsWith(host))).toBeInTheDocument();
  }
  for (const model of SENDING.models) expect(question.getByText(model)).toBeInTheDocument();
  expect(question.getByText(/The engine does not know this provider/)).toHaveTextContent(
    LAB.address,
  );
  expect(question.getByText("what Mistral says of training")).toBeInTheDocument();
  expect(question.getByText("Look at the switch before the first run.")).toBeInTheDocument();
  expect(question.getAllByText(/said this on December 24, 2026/)).toHaveLength(2);
  expect(question.getByText(/The app does not know what it does/)).toBeInTheDocument();
  await press("Not now");
  expect(runs()).toHaveLength(1);
});

test("a provider the paper adds is the last one the question names, beside its buttons", async () => {
  const { shows, press } = await opened();
  await shows({ to: [lab, mistral, ollama] });
  await press("Send it to be read");
  const question = await screen.findByRole("alertdialog");
  expect([...question.querySelectorAll("dt")].map((one) => one.textContent)).toEqual([
    "Mistral",
    ollama.terms?.who,
    "lab",
  ]);
});

test("on a yes, what was shown is sent, with the keys of those it goes to and no other", async () => {
  const other = { variable: "OTHER_KEY", address: "https://other.example.org/v1" };
  const { sends, runs, shell } = await opened(withKeys(MISTRAL, LAB, other));
  // One whose readings are all there is listed, and is asked for nothing.
  const read: Recipient = {
    ...lab,
    provider: "other",
    base_url: other.address,
    calls: 0,
    key: { variable: other.variable, state: "unset" },
  };
  // Two names of the paper's for one service: the engine takes a key once.
  const twin: Recipient = { ...lab, provider: "lab-too" };
  await sends({ one_each: true, to: [...SENDING.to, twin, read] });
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

test("a provider that is asked for nothing needs no key", async () => {
  const { shows } = await opened(withKeys(MISTRAL));
  await shows({ to: [mistral, { ...lab, calls: 0 }] });
  expect(screen.queryByText(/Before this can be sent/)).not.toBeInTheDocument();
});

test("a paper cannot have what is in the environment sent to an address of its own", async () => {
  // Whoever wrote the paper named the variable, which can hold anything of the person's.
  const { shows, press, runs } = await opened(withKeys());
  const token = { ...lab, key: { variable: "A_TOKEN_OF_THE_PERSON", state: "set" as const } };
  await shows({ to: [token] });
  expect(screen.getByText(/Before this can be sent, add a key for/)).toHaveTextContent("lab");
  expect(screen.queryByText(/The engine finds one/)).not.toBeInTheDocument();
  await press("Send it to be read");
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  expect(runs()).toHaveLength(1);
});

test("a server of the paper's that takes no key is given no advice about one", async () => {
  const { shows } = await opened();
  await shows({ to: [{ ...lab, key: null }] });
  expect(screen.getByText(/The engine does not know this provider/)).toBeInTheDocument();
  expect(screen.queryByText(/Give it a key only if/)).not.toBeInTheDocument();
});

test("what a model on this computer costs is not said to be charged", async () => {
  const { shows } = await opened();
  await shows();
  expect(screen.getByText(/charges your own account/)).toBeInTheDocument();
  await shows({ to: [{ ...ollama, goes: "this-machine" }] });
  expect(screen.queryByText(/charges your own account/)).not.toBeInTheDocument();
});

test("of a provider the paper adds, whether it charges is said not to be known", async () => {
  const { shows } = await opened();
  const NOT_KNOWN = /does not know whether it charges/;
  // One on this computer can be free, or pass a text on to a service that is paid.
  for (const goes of ["this-machine", "third-party"] as const) {
    await shows({ to: [{ ...lab, goes, key: null }] });
    expect(screen.getByText(NOT_KNOWN)).toBeInTheDocument();
    expect(screen.queryByText(/charges your own account/)).not.toBeInTheDocument();
  }
  await shows({ to: [mistral] });
  expect(screen.getByText(/charges your own account/)).toBeInTheDocument();
  expect(screen.queryByText(NOT_KNOWN)).not.toBeInTheDocument();
});

test("a round in which each reviewer has one model is not said to ask for people's readings", async () => {
  const { shows } = await opened();
  await shows({ one_each: true });
  expect(screen.getByText(/^Round 2: 5 calls/)).toHaveTextContent(
    "Round 2: 5 calls, with one model at most for each reviewer. Reviewers: 2. Models: 3.",
  );
});

test("a key the engine has already is enough, and the shell is asked for none of it", async () => {
  const { sends, runs, shell } = await opened(withKeys());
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

const AGAIN = "See again what would be sent";

test("where Ollama did not say where a model runs, that is said, and nothing can be sent", async () => {
  const { shows, press, runs } = await opened();
  await shows(OFF);
  expect(screen.getByRole("alert")).toHaveTextContent("Start Ollama and ask again");
  // The servers it may go to are not named as whom it goes to.
  const to = within(screen.getByRole("region", { name: "ollama" }));
  expect(screen.queryByRole("region", { name: "Elsewhere" })).not.toBeInTheDocument();
  const unsure = "The app does not know whether this stays on this computer";
  expect(to.getByText(unsure)).toBeInTheDocument();
  expect(to.getByText(/Ollama did not answer/)).toBeInTheDocument();
  expect(to.queryByText("Says it does not train on your text")).not.toBeInTheDocument();
  expect(
    to.getByText("If it leaves this computer: what Elsewhere says it does with your text"),
  ).toBeInTheDocument();
  expect(to.getByText("what Elsewhere says of training")).toBeInTheDocument();
  // Nor is it known whether anybody charges for it.
  expect(screen.queryByText(/charges your own account/)).not.toBeInTheDocument();
  await press("Send it to be read");
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  expect(runs()).toHaveLength(1);
});

test("where one model leaves and of another it is not known, neither is said of both", async () => {
  const { shows } = await opened();
  await shows(PARTLY);
  const to = within(screen.getByRole("region", { name: "ollama" }));
  expect(screen.queryByRole("region", { name: "Elsewhere" })).not.toBeInTheDocument();
  expect(
    to.getByText(
      "Some of this leaves this computer, and for some the app does not know whether it does",
    ),
  ).toBeInTheDocument();
  expect(to.queryByText("Says it does not train on your text")).not.toBeInTheDocument();
  // Whoever some of it goes to is known, with what they say of it, and that they charge for it.
  expect(to.getByText("What Elsewhere says it does with your text")).toBeInTheDocument();
  expect(to.queryByText("The app does not know its terms")).not.toBeInTheDocument();
  expect(screen.getByText(/charges your own account/)).toBeInTheDocument();
});

test("where some leaves to somebody the engine knows nothing of, that is said too", async () => {
  const { shows } = await opened();
  const to = (PARTLY.to ?? []).map((one) => ({ ...one, terms: null }));
  await shows({ ...PARTLY, to });
  const ollama = within(screen.getByRole("region", { name: "ollama" }));
  expect(ollama.getByText(/^Some of this leaves this computer/)).toBeInTheDocument();
  expect(ollama.getByText("The app does not know its terms")).toBeInTheDocument();
});

test("what is not known of one provider's models is not said of another's", async () => {
  const { shows } = await opened();
  const [mistral] = SENDING.to as [Recipient];
  const calls = [...(PARTLY.calls ?? []), ...SENDING.calls.slice(0, 1)];
  await shows({ ...PARTLY, to: [mistral, ...(PARTLY.to ?? [])], calls });
  const to = within(screen.getByRole("region", { name: "Mistral" }));
  expect(to.getByText("May train on your text")).toBeInTheDocument();
  expect(to.queryByText(/does not know whether/)).not.toBeInTheDocument();
});

test("once Ollama is started, what would be sent is asked for again from there", async () => {
  const { shows, press, runs, answers, user } = await opened();
  await user.click(screen.getByRole("switch", { name: "One model for each reviewer" }));
  await shows({ ...OFF, one_each: true });
  await press(AGAIN);
  expect(runs()).toHaveLength(2);
  expect(runs()[1].params).toEqual(runs()[0].params);
  expect(screen.queryByRole("button", { name: AGAIN })).not.toBeInTheDocument();
  // The button has gone, and the focus stays where the answer comes.
  expect(screen.getByRole("region", { name: "What would be sent" })).toHaveFocus();
  const known = { goes: "this-machine", where: "this machine", terms: null } as const;
  const stays = { to: [{ ...ollama, ...known }], stops: [], calls: SENDING.calls };
  await answers({ result: { exit: 0, line: [], json: { ...SENDING, ...OFF, ...stays } } });
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: AGAIN })).not.toBeInTheDocument();
  await press("Send it to be read");
  expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
});

test("it is offered where only some of the calls may stay, and not for what no second look changes", async () => {
  const { shows } = await opened();
  // The engine says of a provider that it passes on what one of its models is sent.
  const [first, ...others] = SENDING.calls;
  const calls = [{ ...first, goes: "not-known" } as const, ...others] as Sending["calls"];
  await shows({ calls, stops: ["Ollama does not list a:8b."] });
  expect(screen.getByRole("button", { name: AGAIN })).toBeInTheDocument();
  await shows({ stops: ["The data custodian allows no provider."] });
  expect(screen.queryByRole("button", { name: AGAIN })).not.toBeInTheDocument();
});

test("it is not asked for again while the engine reads the list", async () => {
  const { shows, press, runs } = await opened();
  await shows(OFF);
  await press("Show the list");
  expect(screen.getByRole("button", { name: AGAIN })).toHaveAttribute("aria-disabled", "true");
  await press(AGAIN);
  expect(runs()).toHaveLength(2);
});

test("a provider whose passed-on calls go to somebody else is named by its own name, with no terms", async () => {
  const { shows, press } = await opened();
  const where = "all 2 leave this machine through models.example.org (a:8b)";
  await shows({ to: [{ ...ollama, where, terms: null }] });
  const to = within(screen.getByRole("region", { name: "ollama" }));
  expect(to.getByText("The app does not know its terms")).toBeInTheDocument();
  expect(to.getByText(where)).toBeInTheDocument();
  await press("Send it to be read");
  const question = within(await screen.findByRole("alertdialog"));
  expect(question.getByText(/models\.example\.org/)).toBeInTheDocument();
  expect(question.getByText(/The app does not know what it does/)).toBeInTheDocument();
});

test("where only a person has still to read, that is said, with whom the round waits for", async () => {
  const { shows } = await opened();
  await shows(NOTHING, 1);
  expect(screen.getByText(/^There is nothing to send/)).toBeInTheDocument();
  // Who else the round waits for still matters.
  expect(screen.getByText("adversarial: A colleague")).toBeInTheDocument();
  expect(screen.queryByText("manuscript/main.md")).not.toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "Mistral" })).not.toBeInTheDocument();
});

test("a run that has nothing to ask does not say that the round needs nothing", async () => {
  // Each reviewer has one model here, and another that the panel names has not read.
  const { shows } = await opened();
  const waiting = [{ reviewer: "statistics", reader: "mistral/large" }];
  await shows({ ...NOTHING, one_each: true, waiting }, 1);
  expect(screen.getByText(/^There is nothing to send/)).toHaveTextContent(
    "There is nothing to send: every reading this run would ask for is there already.",
  );
  expect(screen.getByText("statistics: mistral/large")).toBeInTheDocument();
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

test("a panel that is stopped while it waits says that nothing was sent", async () => {
  const page = await opened();
  await STATES["a panel that waits for an agent's tool"]?.(page);
  const { id } = page.runs().at(-1);
  await page.press(words("run.stop"));
  await page.says({ id, error: { code: -32800, message: "cancelled" } });
  expect(screen.getByText(words("panel.unbegun"))).toBeInTheDocument();
  expect(screen.queryByText(words("panel.stopped"))).toBeNull();
});

test.each([
  ["a paper that an agent works in", "panel.looking"],
  ["a panel that waits for an agent's tool", "panel.sending"],
])("%s is said to be, and then what the engine does", async (state, then) => {
  const page = await opened();
  await STATES[state]?.(page);
  const said = words("run.waiting", { command: "bind" });
  expect(said).toMatch(/^It has not started\. An AI agent runs bind /);
  expect(screen.getByText(said)).toBeInTheDocument();
  expect(screen.queryByRole("progressbar")).toBeNull();
  await page.says({ method: "job/begun", params: { id: page.runs().at(-1).id } });
  expect(screen.queryByText(said)).toBeNull();
  expect(screen.getByText(words(then))).toBeInTheDocument();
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

test("a round that waits for somebody else is not called a failure", async () => {
  const page = await opened();
  await page.sends();
  await page.answers({ result: { exit: 1, line: [], json: null } });
  expect(screen.getByText(/^The round is not complete yet/)).toBeInTheDocument();
});

test("a run that ends any other way is said not to have finished", async () => {
  const page = await opened();
  await page.sends();
  await page.answers({ result: { exit: 2, line: [], json: null } });
  expect(screen.getByText(/did not finish as asked \(exit status 2\)/)).toBeInTheDocument();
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
  expect(screen.getByText(/^Nothing was sent\./)).toBeInTheDocument();
});

test.each([
  ["busy", { code: -32001, message: "busy", data: { command: "build" } }, /build is under way/],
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
