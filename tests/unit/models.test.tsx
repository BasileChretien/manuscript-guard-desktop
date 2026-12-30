// Who reads the panel: the list in the paper's settings, as the page shows and changes it.

import "vscode-jsonrpc/node";
import { screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, describe, expect, test } from "vitest";
import type { Provider, Reader } from "../../src/engine/providers.ts";
import { i18n } from "../../src/i18n/index.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import { ELSEWHERE, MISTRAL, PROVIDERS, StandInKeys } from "../support/keys.ts";
import { FOLDER, LAB, opened, words } from "../support/panel-page.tsx";
import { SENDING } from "../support/sending.ts";

const LARGE: Reader = {
  reader: "mistral/large",
  provider: "mistral",
  model: "large",
  goes: "third-party",
  where: "a third party",
  terms: MISTRAL.terms,
};
/** What the engine says of a model that stays, and of one the paper adds on this computer. */
const STAYS = "this machine; nothing leaves it unless the server there passes it on";
const SMALL: Reader = {
  reader: "ollama/a:8b",
  provider: "ollama",
  model: "a:8b",
  goes: "this-machine",
  where: STAYS,
  terms: PROVIDERS.providers.at(-1)?.terms ?? null,
};
const CLOUD: Reader = {
  reader: "ollama/b:cloud",
  provider: "ollama",
  model: "b:cloud",
  goes: "passed-on",
  where: "leaves this machine through Ollama's servers",
  terms: ELSEWHERE,
};
const OF_THE_LAB: Reader = {
  reader: "lab/a-model",
  provider: "lab",
  model: "a-model",
  goes: "this-machine",
  where: STAYS,
  terms: null,
};
/** One that Ollama did not say the place of. */
const UNTOLD: Reader = {
  reader: "ollama/z:8b",
  provider: "ollama",
  model: "z:8b",
  goes: "not-known",
  where: "not known whether it stays on this machine: Ollama did not answer",
  terms: ELSEWHERE,
};
/** One the paper adds, on this computer, which can pass on what it is sent. */
const ADDED: Provider = {
  name: "lab",
  builtin: false,
  host: "llm.example.org",
  base_url: LAB.address,
  key: { variable: LAB.variable, state: "unset" },
  terms: null,
  terms_passed_on: null,
};
const ALL = [LARGE, SMALL, CLOUD, OF_THE_LAB, UNTOLD];
/** The folder the paper's is in, which can have a paper of its own. */
const ABOVE = "C:\\papers";

const withOllama = () => {
  const keys = new StandInKeys();
  keys.found = {
    version: "0.40.1",
    models: [
      { name: "a:8b", elsewhere: null },
      { name: "c:8b", elsewhere: null },
      // A copy a person made of a model of Ollama's servers, as Ollama names it.
      { name: "a-copy:latest", elsewhere: "https://ollama.com" },
    ],
  };
  return keys;
};

/** The page, with what a person does on it. */
async function page(keys = withOllama()) {
  const one = await opened(keys);
  const { user, press, answers, says, runs } = one;
  const lists = (models: Reader[], project: string | null = FOLDER) => {
    const providers = [...PROVIDERS.providers, ADDED];
    return answers({
      result: { exit: 0, line: [], json: { ...PROVIDERS, providers, project, models } },
    });
  };
  const wrote = (exit = 0) => answers({ result: { exit, line: [], json: null } });
  const fails = async (text: string) => {
    await says({ method: "job/output", params: { id: runs().at(-1).id, stream: "stderr", text } });
    await wrote(2);
  };
  const asks = async () => {
    await user.type(screen.getByLabelText(new RegExp(`^${words("panel.folder")}`)), FOLDER);
    await press(words("models.show"));
  };
  const shows = async (models: Reader[] = ALL) => {
    await asks();
    await lists(models);
  };
  const picks = async (label: string, option: string | RegExp) => {
    await user.click(screen.getByRole("button", { name: new RegExp(label) }));
    await user.click(await screen.findByRole("option", { name: option }));
  };
  const names = async (who: string, model: string) => {
    await picks(words("models.provider"), who);
    await user.type(screen.getByLabelText(new RegExp(`^${words("models.model")}`)), model);
  };
  return { ...one, lists, wrote, fails, asks, shows, picks, names };
}

type Page = Awaited<ReturnType<typeof page>>;
const items = () =>
  within(screen.getByRole("list", { name: words("models.title") })).getAllByRole("listitem");
const listed = () => items().map((one) => one.textContent);
const READS = { command: "review", values: { providers: true, json: true }, folder: FOLDER };
const ASKS = {
  command: "review",
  values: { run: true, dry_run: true, json: true },
  folder: FOLDER,
};
const writes = (...value: string[]) => ({
  command: "set",
  values: { key: "review.models", value },
  folder: FOLDER,
});

const STATES: Record<string, (one: Page) => Promise<void>> = {
  "the list asked for": ({ asks }) => asks(),
  "a list": ({ shows }) => shows(),
  "an empty list": ({ shows }) => shows([]),
  "no paper": async ({ asks, lists }) => {
    await asks();
    await lists([], null);
  },
  "a list the engine cannot read": async ({ asks, fails }) => {
    await asks();
    await fails("manuscript-guard: review.models: no provider called 'nobody'.\n");
  },
  "a list the engine cannot read again": async ({ shows, names, press, fails }) => {
    await shows();
    await names("Mistral", "small");
    await press(words("models.again"));
    await fails("manuscript-guard: paper.yaml: mapping values are not allowed here\n");
  },
  "the list of a paper above": async ({ asks, lists }) => {
    await asks();
    await lists(ALL, ABOVE);
  },
  "another paper than the one shown": async ({ shows, press, lists }) => {
    await shows([LARGE]);
    await press(words("models.remove_for", { model: LARGE.reader }));
    await lists(ALL, ABOVE);
  },
  "nothing filled in": async ({ shows, press }) => {
    await shows();
    await press(words("models.add"));
  },
  "a provider the paper adds": async ({ shows, picks }) => {
    await shows();
    await picks(words("models.provider"), "lab");
  },
  "a model of this computer": async ({ shows, picks }) => {
    await shows();
    await picks(words("models.provider"), "Ollama");
    await picks(words("models.model"), "c:8b");
  },
  "a model written": async ({ shows, names, press, lists, wrote }) => {
    await shows();
    await names("Mistral", "small");
    await press(words("models.add"));
    await lists(ALL);
    await wrote();
    await lists(ALL);
  },
  "no paper any more, with a model to add": async ({ shows, names, press, lists }) => {
    await shows();
    await names("Mistral", "small");
    await press(words("models.add"));
    await lists([], null);
  },
  "a model refused": async ({ shows, names, press, lists, fails }) => {
    await shows();
    await names("Mistral", "large");
    await press(words("models.add"));
    await lists(ALL);
    await fails("manuscript-guard: paper.yaml is as it was, since mistral/large is given twice\n");
  },
};

const NOT_KNOWN = "The app does not know whether it runs on this computer";
const ELSEWHERE_SAID = "does not run on this computer";

afterEach(() => i18n.changeLanguage("en"));

describe.each(Object.entries(STATES))("%s", (_, reach) => {
  test("can be used with a screen reader", async () => {
    await reach(await page());
    const { violations } = await axe.run(document.body, {
      rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
    });
    expect(violations.map((one) => [one.id, one.nodes.map((node) => node.html)])).toEqual([]);
  });

  test("says nothing that is not in the catalogue, but what the engine said", async () => {
    await i18n.changeLanguage(INVENTED);
    // Nobody has written the providers' names in this language, so they are found as they are.
    await reach(await page());
    expect(notTranslated(document.body)).toEqual([]);
  });
});

test("the list is the paper's, with what each model does with a text, and nothing is written", async () => {
  const { shows, runs, shell } = await page();
  await shows();
  expect(runs().map((one) => one.params)).toEqual([READS]);
  expect(shell.keyed).toEqual([]);
  const [large, small, cloud, lab, untold] = listed();
  expect(large).toContain("mistral/large");
  expect(large).toContain("May train on your text");
  expect(small).toContain("runs on this computer");
  expect(cloud).toContain("does not run on this computer");
  expect(cloud).toContain("leaves this machine through Ollama's servers");
  expect(cloud).toContain("Says it does not train on your text");
  expect(untold).toContain(NOT_KNOWN);
  expect(untold).toContain("Ollama did not answer");
  // What the servers it may go to say of a text would pass for what is done with this one.
  expect(untold).not.toContain("Says it does not train");
  // It has an address on this computer, and can pass a text on from there.
  expect(lab).toContain("The app does not know its terms");
  expect(lab).not.toContain("runs on this computer");
});

const HERE = "runs on this computer";
const failing = () => {
  const keys = new StandInKeys();
  keys.failures.ollama = { code: "no-look", quoted: "no socket" };
  return keys;
};
// The engine asks Ollama too, and what it was told is what a panel is made from.
test.each([
  ["does not stay", { ...SMALL, goes: "passed-on", terms: ELSEWHERE }, withOllama, ELSEWHERE_SAID],
  ["may not stay", { ...SMALL, goes: "not-known" }, withOllama, NOT_KNOWN],
  ["stays", SMALL, failing, HERE],
] as const)("where the engine says a model %s, the page does too", async (_, one, made, said) => {
  const keys = made();
  const { shows } = await page(keys);
  await shows([one]);
  // What the app has found of Ollama by itself changes nothing of it.
  await waitFor(() => expect(keys.asked).toContain("ollama"));
  expect(items()[0]?.querySelector(".chip")?.textContent).toBe(said);
});

test("a model that Ollama passes on to somebody else is not given the terms of Ollama's servers", async () => {
  const { shows } = await page();
  const where = "leaves this machine through models.example.org";
  await shows([{ ...CLOUD, where, terms: null }]);
  expect(listed()[0]).toContain("does not run on this computer");
  expect(listed()[0]).toContain("models.example.org");
  expect(listed()[0]).toContain("The app does not know its terms");
  expect(listed()[0]).not.toMatch(/does not train|Ollama’s/);
});

test("a model is added to the list as it is by then, not as it was shown", async () => {
  const { shows, names, press, runs, lists, wrote } = await page();
  await shows([LARGE]);
  await names("OpenRouter", " maker/a-model ");
  await press("Add this model");
  // Somebody has added one in another program meanwhile.
  await lists([LARGE, SMALL]);
  const added = "openrouter/maker/a-model";
  expect(runs()[2].params).toEqual(writes(LARGE.reader, SMALL.reader, added));
  await wrote();
  expect(runs()[3].params).toEqual(READS);
  await lists([LARGE, SMALL, { ...LARGE, reader: added, provider: "openrouter" }]);
  expect(listed()).toHaveLength(3);
  expect(screen.getByText(/^Added to the paper’s list/)).toHaveTextContent(added);
  expect(screen.getByLabelText(/^Model/)).toHaveValue("");
  expect(runs()).toHaveLength(4);
});

test("a model is taken off, and the focus is not lost with its button", async () => {
  const { shows, press, runs, lists, wrote } = await page();
  await shows([LARGE, SMALL]);
  await press("Remove mistral/large");
  await lists([LARGE, SMALL]);
  expect(runs()[2].params).toEqual(writes(SMALL.reader));
  await wrote();
  await lists([SMALL]);
  expect(listed()).toHaveLength(1);
  expect(screen.getByText(/^Taken off the paper’s list/)).toHaveTextContent("mistral/large");
  expect(screen.getByRole("heading", { name: "The models that read it" })).toHaveFocus();
  // The last one leaves an empty list, which the engine writes as one.
  await press("Remove ollama/a:8b");
  await lists([SMALL]);
  expect(runs()[5].params).toEqual(writes());
  await wrote();
  await lists([]);
  expect(screen.getByText(/^The paper lists no model/)).toBeInTheDocument();
});

test("one that is gone from the paper already is not written off it", async () => {
  const { shows, press, runs, lists } = await page();
  await shows([LARGE, SMALL]);
  await press("Remove mistral/large");
  await lists([SMALL]);
  expect(runs()).toHaveLength(2);
  expect(listed()).toHaveLength(1);
});

test("what the engine will not write is said in its words, and can be put right", async () => {
  const one = await page();
  await STATES["a model refused"]?.(one);
  expect(screen.getByRole("alert")).toHaveTextContent("since mistral/large is given twice");
  expect(screen.getByText(/is given twice/)).toHaveAttribute("lang", "en");
  expect(listed()).toHaveLength(ALL.length);
  expect(screen.getByLabelText(/^Model/)).toHaveValue("large");
  expect(one.runs()).toHaveLength(3);
});

test("nothing is written without a provider and a model", async () => {
  const { shows, press, picks, runs } = await page();
  await shows();
  await press("Add this model");
  expect(screen.getAllByText("This is needed.")).toHaveLength(2);
  await picks("Provider", "Mistral");
  await press("Add this model");
  expect(screen.getAllByText("This is needed.")).toHaveLength(1);
  expect(runs()).toHaveLength(1);
});

test("a provider is offered once, with what it does with a text, and the paper's own as such", async () => {
  const { shows, picks, user } = await page();
  await shows();
  await user.click(screen.getByRole("button", { name: /Provider/ }));
  const offered = (await screen.findAllByRole("option")).map((one) => one.textContent);
  expect(offered).toEqual(["Mistral", "Moonshot", "Kimi", "OpenRouter", "Ollama", "lab"]);
  await user.keyboard("{Escape}");
  const form = within(screen.getByRole("form", { name: "Add a model" }));
  await picks("Provider", "Moonshot");
  expect(form.getByText("Says it trains its models on your text")).toBeInTheDocument();
  expect(form.queryByText(/The engine does not know this provider/)).not.toBeInTheDocument();
  await picks("Provider", "lab");
  expect(form.getByText(/The engine does not know this provider/)).toHaveTextContent(LAB.address);
});

test("of Ollama, the models there are on this computer are offered", async () => {
  const { shows, picks, press, user, lists, runs } = await page();
  await shows();
  await picks("Provider", "Ollama");
  await user.click(screen.getByRole("button", { name: /^Model|Model$/ }));
  const offered = (await screen.findAllByRole("option")).map((one) => one.textContent);
  expect(offered).toEqual(["a:8b", "c:8b", "a-copy:latest does not run on this computer"]);
  await user.click(screen.getByRole("option", { name: "c:8b" }));
  await press("Add this model");
  await lists([]);
  expect(runs()[2].params).toEqual(writes("ollama/c:8b"));
});

test("where Ollama is not running, that is said, and a model can still be named", async () => {
  const { shows, names, press, lists, runs } = await page(new StandInKeys());
  await shows([]);
  await names("Ollama", "a:8b");
  // Not that a model of it runs here, since it can have some that do not.
  expect(screen.getByText(/^Ollama is not running on this computer/)).toHaveTextContent(
    "a free program that can run AI models here",
  );
  await press("Add this model");
  await lists([]);
  expect(runs()[2].params).toEqual(writes("ollama/a:8b"));
});

test("one that Ollama passes on is still marked once it is chosen", async () => {
  const { shows, picks } = await page();
  await shows();
  await picks("Provider", "Ollama");
  await picks("^Model|Model$", /^a-copy:latest/);
  const form = within(screen.getByRole("form", { name: "Add a model" }));
  expect(form.getByText("does not run on this computer")).toBeInTheDocument();
});

test("of a model of Ollama to add, nothing is promised before the engine has said where it runs", async () => {
  const { shows, picks } = await page();
  await shows([]);
  await picks("Provider", "Ollama");
  const form = within(screen.getByRole("form", { name: "Add a model" }));
  for (const model of ["c:8b", /^a-copy:latest/]) {
    expect(form.getByText(/^A model of Ollama runs on this computer, or/)).toBeInTheDocument();
    expect(form.queryByText(/does not train on your text/)).not.toBeInTheDocument();
    await picks("^Model|Model$", model);
  }
  await picks("Provider", "Mistral");
  expect(form.queryByText(/^A model of Ollama runs/)).not.toBeInTheDocument();
  expect(form.getByText("May train on your text")).toBeInTheDocument();
});

test("a name that is no longer on the page is not written", async () => {
  const keys = withOllama();
  const { shows, picks, press, runs, lists } = await page(keys);
  await shows([]);
  await picks("Provider", "Ollama");
  await picks("^Model|Model$", "c:8b");
  // Ollama has it no more.
  keys.found = { version: "0.40.1", models: [{ name: "a:8b", elsewhere: null }] };
  await press("Read the list again");
  await lists([]);
  await press("Add this model");
  expect(runs()).toHaveLength(2);
  expect(screen.getByText("This is needed.")).toBeInTheDocument();
});

test("a list that waits for an agent's tool is said to, while it is read and while it is changed", async () => {
  const { shows, press, says, runs, answers } = await page();
  await shows([LARGE, SMALL]);
  const said = words("run.waiting", { command: "bind" });
  const waits = () =>
    says({ method: "job/waiting", params: { id: runs().at(-1).id, command: "bind" } });
  await press("Remove mistral/large");
  await waits();
  expect(screen.getByText(said)).toBeInTheDocument();
  await answers({ error: { code: -32603, message: "it broke" } });
  // What was waited for is not said of what comes after it.
  await press("Remove mistral/large");
  expect(screen.getByText(words("models.writing"))).toBeInTheDocument();
  await waits();
  await says({ method: "job/begun", params: { id: runs().at(-1).id } });
  expect(screen.queryByText(said)).toBeNull();
  expect(screen.getByText(words("models.writing"))).toBeInTheDocument();
});

test("a list that is written is not said not to have started, where the reading after it waits", async () => {
  const { shows, lists, wrote, press, says, runs } = await page();
  await shows([LARGE, SMALL]);
  const waits = () =>
    says({ method: "job/waiting", params: { id: runs().at(-1).id, command: "bind" } });
  await press("Remove mistral/large");
  await lists([LARGE, SMALL]);
  await waits();
  // It is not written yet.
  expect(screen.getByText(words("run.waiting", { command: "bind" }))).toBeInTheDocument();
  await wrote();
  await waits();
  expect(screen.queryByText(words("run.waiting", { command: "bind" }))).toBeNull();
  expect(screen.getByText(words("run.waiting_after", { command: "bind" }))).toBeInTheDocument();
});

test("a change that could not begin is said not to be made, and the list stays", async () => {
  const { shows, press, answers, runs } = await page();
  await shows([LARGE, SMALL]);
  await press("Remove mistral/large");
  await answers({ error: { code: -32001, message: "busy", data: { command: "build" } } });
  expect(screen.getByRole("alert")).toHaveTextContent("The paper’s list was not changed.");
  expect(screen.getByRole("alert")).toHaveTextContent("build is under way");
  expect(listed()).toHaveLength(2);
  expect(document.body).not.toHaveFocus();
  expect(runs()).toHaveLength(2);
});

test("a change that was made is said to be, where the list cannot be read after it", async () => {
  const { shows, press, lists, wrote, answers } = await page();
  await shows([LARGE, SMALL]);
  await press("Remove mistral/large");
  await lists([LARGE, SMALL]);
  await wrote();
  await answers({ error: { code: -32001, message: "busy", data: { command: "build" } } });
  expect(screen.getByText(/^Taken off the paper’s list/)).toHaveTextContent("mistral/large");
  expect(screen.getByRole("alert")).toHaveTextContent("could not read the paper’s list");
  expect(document.body).not.toHaveFocus();
});

test("what is being typed stays, as the list is read again and as another is written", async () => {
  const { shows, names, press, lists, wrote, user } = await page();
  await shows();
  await names("Mistral", "small");
  await press("Read the list again");
  await lists(ALL);
  expect(screen.getByLabelText(/^Model/)).toHaveValue("small");
  await press("Add this model");
  await user.type(screen.getByLabelText(/^Model/), "-next");
  await lists(ALL);
  await wrote();
  await lists(ALL);
  expect(screen.getByText(/^Added to the paper’s list/)).toHaveTextContent("mistral/small");
  expect(screen.getByLabelText(/^Model/)).toHaveValue("small-next");
});

const NEAREST = /nearest folder that has a paper.yaml/;

test.each([FOLDER, "c:\\Papers\\論文"])(
  "the paper the list is of is named: %s",
  async (project) => {
    const { asks, lists } = await page();
    await asks();
    await lists([LARGE], project);
    expect(screen.getByText(project).parentElement).toHaveTextContent(/^The paper in this folder:/);
    expect(screen.queryByText(NEAREST)).not.toBeInTheDocument();
  },
);

test("a list of a paper in another folder than the one given says how that comes", async () => {
  const { asks, lists } = await page();
  await asks();
  await lists([LARGE], ABOVE);
  expect(screen.getByText(ABOVE)).toBeInTheDocument();
  expect(screen.getByText(NEAREST)).toBeInTheDocument();
});

test("a change is not made to another paper than the one that was shown", async () => {
  const { shows, names, press, lists, runs } = await page();
  await shows([LARGE]);
  await names("Mistral", "small");
  await press("Add this model");
  // The folder's own paper.yaml has gone in the meantime.
  await lists([SMALL], ABOVE);
  expect(runs().map((one) => one.params.command)).toEqual(["review", "review"]);
  expect(screen.getByRole("alert")).toHaveTextContent("Nothing was changed.");
  expect(screen.getByText(ABOVE)).toBeInTheDocument();
  expect(listed()).toHaveLength(1);
  expect(listed()[0]).toContain("ollama/a:8b");
  expect(screen.getByLabelText(/^Model/)).toHaveValue("small");
  // Asked again, with that list on the page, it is made.
  await press("Add this model");
  await lists([SMALL], ABOVE);
  expect(runs().at(-1).params).toEqual(writes("ollama/a:8b", "mistral/small"));
});

test("the list of one paper is not shown for another, and no folder is no paper", async () => {
  const { shows, press, user, runs, lists } = await page();
  await press("Show the list");
  expect(screen.getByText("This is needed.")).toBeInTheDocument();
  expect(runs()).toHaveLength(0);
  await shows();
  await user.type(screen.getByLabelText(/^Folder of the paper/), "-2");
  expect(screen.queryByText("mistral/large")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Show the list" })).toBeInTheDocument();
  await user.type(screen.getByLabelText(/^Folder of the paper/), "{Backspace>2}");
  await press("Read the list again");
  await lists([], null);
  expect(screen.getByRole("alert")).toHaveTextContent("There is no paper.yaml in this folder");
});

test("Enter in the folder's field still asks what would be sent", async () => {
  const { user, runs } = await page();
  await user.type(screen.getByLabelText(/^Folder of the paper/), `${FOLDER}{Enter}`);
  expect(runs().map((one) => one.params.values)).toEqual([
    { run: true, dry_run: true, json: true },
  ]);
});

/** What the engine says it would send to one model of Ollama's, by where that runs. */
const sendingTo = ({ reader, goes, where, terms }: Reader) => ({
  ...SENDING,
  models: [reader],
  to: SENDING.to
    .filter((to) => to.provider === "ollama")
    .map((to) => ({ ...to, goes, where, terms })),
  calls: [{ reviewer: "statistics", reader, goes }],
  stops: goes === "not-known" ? [`Ollama did not say where ${reader} runs.`] : [],
});
const answered = (json: object) => ({ result: { exit: 0, line: [], json } });
const NOT_LISTED = "not known whether it stays on this machine: Ollama does not list it";
const SOMEBODY_ELSE = "leaves this machine through models.example.org";
/** With the name before it, since what is not known has the same words in it. */
const RUNS_HERE = "z:8b runs on this computer";
/** The list as it was read, and what the engine has been told of the same model by then. */
const SINCE: Record<string, [Reader, Reader, string]> = {
  "not known any more": [SMALL, { ...SMALL, goes: "not-known", where: UNTOLD.where }, NOT_KNOWN],
  "known by then": [UNTOLD, { ...UNTOLD, goes: "this-machine", where: STAYS }, RUNS_HERE],
  "not known for another reason": [UNTOLD, { ...UNTOLD, where: NOT_LISTED }, NOT_LISTED],
  // Under the same name, made anew.
  "with somebody else": [CLOUD, { ...CLOUD, where: SOMEBODY_ELSE, terms: null }, SOMEBODY_ELSE],
};
test.each(Object.entries(SINCE))(
  "where a model runs is %s, and the list says so with what would be sent",
  async (_, [was, now, said]) => {
    const { shows, press, answers, lists, runs } = await page();
    await shows([was]);
    expect(listed()[0]).not.toContain(said);
    await press("See what would be sent");
    await answers(answered(sendingTo(now)));
    expect(runs().map((one) => one.params)).toEqual([READS, ASKS, READS]);
    // Neither is shown without the other, and nothing else is asked of the engine meanwhile.
    expect(screen.queryByText("manuscript/main.md")).not.toBeInTheDocument();
    await lists([now]);
    expect(listed()[0]).toContain(said);
    expect(screen.getByText("manuscript/main.md")).toBeInTheDocument();
    expect(runs()).toHaveLength(3);
  },
);

test("the list is not read again where it says the same, or is not on the page", async () => {
  const { shows, press, answers, runs, user } = await page();
  await shows([LARGE, SMALL]);
  await press("See what would be sent");
  await answers(answered(sendingTo(SMALL)));
  expect(screen.getByText("manuscript/main.md")).toBeInTheDocument();
  expect(runs()).toHaveLength(2);
  await user.type(screen.getByLabelText(/^Folder of the paper/), "-2");
  await press("See what would be sent");
  await answers(answered(sendingTo(UNTOLD)));
  expect(screen.getByText("manuscript/main.md")).toBeInTheDocument();
  expect(runs()).toHaveLength(3);
});

test("what would be sent is shown all the same where the list cannot be read again", async () => {
  const { shows, press, answers } = await page();
  await shows([SMALL]);
  await press("See what would be sent");
  await answers(answered(sendingTo({ ...SMALL, goes: "not-known" })));
  await answers({ error: { code: -32001, message: "busy", data: { command: "build" } } });
  expect(screen.getByText(/could not read the paper’s list/)).toBeInTheDocument();
  expect(screen.queryByText("runs on this computer")).not.toBeInTheDocument();
  expect(screen.getByText("manuscript/main.md")).toBeInTheDocument();
});

test("where Ollama is looked for again, the list is read again with it", async () => {
  const keys = new StandInKeys();
  const { shows, picks, press, lists, runs } = await page(keys);
  await shows([UNTOLD]);
  await picks("Provider", "Ollama");
  keys.found = withOllama().found;
  await press("Look again");
  expect(runs().map((one) => one.params)).toEqual([READS, READS]);
  await lists([{ ...UNTOLD, goes: "this-machine", where: STAYS }]);
  expect(listed()[0]).toContain(RUNS_HERE);
  expect(await screen.findByRole("button", { name: /^Model|Model$/ })).toBeInTheDocument();
});

const BUSY = { error: { code: -32001, message: "busy", data: { command: "build" } } };
/** What has the list read again, once a model is being named in the form. */
const READ_AGAIN: Record<string, (one: Page) => Promise<void>> = {
  "Look again": ({ press }) => press("Look again"),
  "Read the list again": ({ press }) => press("Read the list again"),
  "See what would be sent": async ({ press, answers }) => {
    await press("See what would be sent");
    await answers(answered(sendingTo({ ...SMALL, goes: "not-known" })));
  },
};
test.each(Object.entries(READ_AGAIN))(
  "%s: a list that cannot be read again leaves the form, and what is typed in it",
  async (_, again) => {
    const one = await page(new StandInKeys());
    const { shows, names, press, answers, lists, runs } = one;
    await shows([SMALL]);
    await names("Ollama", "b:8b");
    await again(one);
    const pressed = document.activeElement;
    await answers(BUSY);
    expect(screen.getByText(/could not read the paper’s list/)).toBeInTheDocument();
    // What was said of each model is of the last time, and may not hold.
    expect(screen.queryByRole("list", { name: "The models that read it" })).not.toBeInTheDocument();
    expect(screen.getByText(FOLDER)).toBeInTheDocument();
    const form = within(screen.getByRole("form", { name: "Add a model" }));
    expect(form.getByRole("button", { name: /Provider/ })).toHaveTextContent("Ollama");
    expect(form.getByLabelText(/^Model/)).toHaveValue("b:8b");
    expect(document.body).not.toHaveFocus();
    if (_ !== "See what would be sent") expect(pressed).toHaveFocus();
    // And it can be added from there, to what the list holds by then.
    const before = runs().length;
    await press("Add this model");
    await lists([SMALL]);
    expect(
      runs()
        .slice(before)
        .map((run) => run.params),
    ).toEqual([READS, writes("ollama/a:8b", "ollama/b:8b")]);
  },
);

const STARTED: typeof READ_AGAIN = {
  ...READ_AGAIN,
  "See what would be sent": async ({ press, answers }) => {
    await press("See what would be sent");
    await answers(answered(sendingTo(UNTOLD)));
  },
};
test.each(Object.entries(STARTED))(
  "%s: a name that is typed stays, with what Ollama has once it is started",
  async (_, again) => {
    const keys = new StandInKeys();
    const one = await page(keys);
    const { shows, names, press, lists, runs, user } = one;
    await shows([UNTOLD]);
    await names("Ollama", "mine");
    keys.found = withOllama().found;
    await again(one);
    const form = within(screen.getByRole("form", { name: "Add a model" }));
    expect(await form.findByText(/is running on this computer, with these/)).toBeInTheDocument();
    expect(form.getByText("c:8b")).toBeInTheDocument();
    // Nor does more of it go that is typed before the engine has answered.
    await user.type(form.getByLabelText(/^Model/), "-too");
    await lists([UNTOLD]);
    expect(form.getByLabelText(/^Model/)).toHaveValue("mine-too");
    await press("Add this model");
    await lists([]);
    expect(runs().at(-1).params).toEqual(writes("ollama/mine-too"));
  },
);

test("the field that stayed is there for the next name, and gives way with another provider", async () => {
  const keys = new StandInKeys();
  const { shows, names, picks, press, lists, wrote, user } = await page(keys);
  await shows([]);
  await names("Ollama", "mine");
  keys.found = withOllama().found;
  await press("Look again");
  await lists([]);
  await user.type(screen.getByLabelText(/^Model/), "{Enter}");
  await lists([]);
  await wrote();
  await lists([]);
  expect(screen.getByText(/^Added to the paper’s list/)).toBeInTheDocument();
  expect(screen.getByLabelText(/^Model/)).toHaveValue("");
  expect(screen.getByLabelText(/^Model/)).toHaveFocus();
  await picks("Provider", "Mistral");
  await picks("Provider", "Ollama");
  await picks("^Model|Model$", "c:8b");
});

test("a list that could not be read is read again once what would be sent is known", async () => {
  const keys = new StandInKeys();
  const { shows, picks, press, answers, lists, runs } = await page(keys);
  await shows([UNTOLD]);
  await picks("Provider", "Ollama");
  await press("Read the list again");
  await answers(BUSY);
  expect(screen.getByText(/build is under way/)).toBeInTheDocument();
  keys.found = withOllama().found;
  await press("See what would be sent");
  const stays = { ...UNTOLD, goes: "this-machine", where: STAYS } as const;
  await answers(answered(sendingTo(stays)));
  expect(runs().at(-1).params).toEqual(READS);
  await lists([stays]);
  expect(screen.queryByText(/build is under way/)).not.toBeInTheDocument();
  expect(listed()[0]).toContain(RUNS_HERE);
  await waitFor(() => expect(screen.queryByText(/^Ollama is not running/)).not.toBeInTheDocument());
});

test("the form that stayed adds nothing to another paper", async () => {
  const { shows, names, press, answers, lists, runs } = await page();
  await shows([LARGE]);
  await names("Mistral", "small");
  await press("Read the list again");
  await answers(BUSY);
  await press("Add this model");
  await lists([SMALL], ABOVE);
  expect(screen.getByRole("alert")).toHaveTextContent("Nothing was changed.");
  expect(runs().map((one) => one.params.command)).toEqual(["review", "review", "review"]);
});

test("a list that cannot be read twice leaves the form too, and of another folder there is none", async () => {
  const { shows, names, press, answers, user } = await page();
  await shows([LARGE]);
  await names("Mistral", "small");
  for (const _ of [1, 2]) {
    await press("Read the list again");
    await answers(BUSY);
    expect(screen.getByLabelText(/^Model/)).toHaveValue("small");
  }
  await user.type(screen.getByLabelText(/^Folder of the paper/), "-2");
  await press("Show the list");
  await answers(BUSY);
  expect(screen.getByText(/could not read the paper’s list/)).toBeInTheDocument();
  expect(screen.queryByRole("form", { name: "Add a model" })).not.toBeInTheDocument();
});

test("where a list cannot be read twice, the last reason is given, and not the one before", async () => {
  const { shows, names, press, fails, answers } = await page();
  await shows([LARGE]);
  await names("Mistral", "small");
  await press("Read the list again");
  await fails("manuscript-guard: paper.yaml: mapping values are not allowed here\n");
  await press("Add this model");
  await answers(BUSY);
  expect(screen.queryByText(/mapping values/)).not.toBeInTheDocument();
  const [list, change, ...others] = screen.getAllByRole("alert");
  expect(list).toHaveTextContent(/could not read the paper’s list.*build is under way/);
  expect(change).toHaveTextContent(/list was not changed.*build is under way/);
  expect(others).toEqual([]);
});

test("the paper of a list that cannot be read again is said to be from the last time it was", async () => {
  const { shows, press, answers, lists } = await page();
  const of = () => screen.getByText(FOLDER).parentElement;
  await shows([LARGE]);
  expect(of()).toHaveTextContent(/^The paper in this folder:/);
  await press("Read the list again");
  await answers(BUSY);
  expect(of()).toHaveTextContent(/^The paper in this folder when its list was last read:/);
  await press("Read the list again");
  await lists([LARGE]);
  expect(of()).toHaveTextContent(/^The paper in this folder:/);
});

test("where the folder is in no paper any more, what is typed stays, and nothing is written", async () => {
  const { shows, names, press, lists, runs } = await page();
  await shows([LARGE]);
  await names("Mistral", "small");
  await press("Read the list again");
  await lists([], null);
  expect(screen.getByRole("alert")).toHaveTextContent("There is no paper.yaml in this folder");
  expect(screen.getByLabelText(/^Model/)).toHaveValue("small");
  expect(screen.getByText(FOLDER).parentElement).toHaveTextContent(/was last read:/);
  await press("Add this model");
  await lists([], null);
  const form = within(screen.getByRole("form", { name: "Add a model" }));
  expect(form.getByRole("alert")).toHaveTextContent("The paper’s list was not changed.");
  expect(runs().map((one) => one.params)).toEqual([READS, READS, READS]);
  // Its paper.yaml is there again.
  await press("Add this model");
  await lists([LARGE]);
  expect(runs().at(-1).params).toEqual(writes("mistral/large", "mistral/small"));
});

test("a model that cannot be taken off, since there is no paper any more, is said to be", async () => {
  const { shows, press, lists, runs } = await page();
  await shows([LARGE]);
  await press("Remove mistral/large");
  await lists([], null);
  const said = screen.getAllByRole("alert").map((one) => one.textContent);
  expect(said).toEqual([
    expect.stringContaining("There is no paper.yaml in this folder"),
    "The paper’s list was not changed.",
  ]);
  expect(document.body).not.toHaveFocus();
  expect(runs()).toHaveLength(2);
});

test("where there is no paper any more, a change is not said to be made to one above", async () => {
  const { asks, press, lists } = await page();
  await asks();
  await lists([LARGE], ABOVE);
  expect(screen.getByText(NEAREST)).toBeInTheDocument();
  await press("Read the list again");
  await lists([], null);
  expect(screen.getByText(ABOVE)).toBeInTheDocument();
  expect(screen.queryByText(NEAREST)).not.toBeInTheDocument();
});

test("a folder that was never in a paper has no form", async () => {
  const { asks, lists } = await page();
  await asks();
  await lists([], null);
  expect(screen.queryByRole("form", { name: "Add a model" })).not.toBeInTheDocument();
});

/** What has the list read again for something else that the person asked. */
const FOLLOWS = ["Look again", "See what would be sent"] as const;
/** What is said of a model that was not added, and what ends it: the list as it is read by then. */
const TWICE = /given twice/;
test.each(FOLLOWS)("%s: what was said of a change that was not made stays", async (what) => {
  const one = await page(new StandInKeys());
  const { shows, names, press, lists, fails } = one;
  await shows([SMALL]);
  await names("Ollama", "a:8b");
  await press("Add this model");
  await lists([SMALL]);
  await fails("manuscript-guard: paper.yaml is as it was, since ollama/a:8b is given twice\n");
  await READ_AGAIN[what]?.(one);
  // It is not taken away and said again.
  expect(screen.getByText(TWICE)).toBeInTheDocument();
  await lists([SMALL]);
  expect(screen.getByText(TWICE)).toBeInTheDocument();
  // It goes once the person asks for the list, or changes it.
  await press("Read the list again");
  expect(screen.queryByText(TWICE)).not.toBeInTheDocument();
});

const UNCHANGED = /^The paper’s list was not changed\./;
const LATE = { error: { code: -32002, message: "late" } };
/** What stood in the way of a change, other than what the engine says of the list it would write. */
const IN_THE_WAY: Record<string, (one: Page) => Promise<void>> = {
  "another command": ({ answers }) => answers(BUSY),
  "a mistake in paper.yaml": ({ fails }) => fails("manuscript-guard: paper.yaml: a mistake\n"),
  "the time limit": async ({ lists, answers }) => {
    await lists([SMALL]);
    await answers(LATE);
    await lists([SMALL]);
  },
};
test.each(FOLLOWS.flatMap((what) => Object.keys(IN_THE_WAY).map((way) => [what, way] as const)))(
  "%s: that %s was in the way is said until the list is read",
  async (what, way) => {
    const one = await page(new StandInKeys());
    const { shows, names, press, lists, answers } = one;
    await shows([SMALL]);
    await names("Ollama", "b:8b");
    await press("Add this model");
    await IN_THE_WAY[way]?.(one);
    expect(screen.getByText(UNCHANGED)).toBeInTheDocument();
    await READ_AGAIN[what]?.(one);
    await answers(BUSY);
    expect(screen.getByText(UNCHANGED)).toBeInTheDocument();
    await press("Look again");
    await lists([SMALL]);
    expect(screen.queryByText(UNCHANGED)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/^Model/)).toHaveValue("b:8b");
  },
);

test("a change that was made is said to be, where the engine answers too late", async () => {
  const { shows, names, press, lists, answers } = await page();
  await shows([LARGE, SMALL]);
  await press("Remove mistral/large");
  await lists([LARGE, SMALL]);
  await answers(LATE);
  await lists([SMALL]);
  expect(screen.getByText(/^Taken off the paper’s list/)).toHaveTextContent("mistral/large");
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  await names("Mistral", "large");
  await press("Add this model");
  await lists([SMALL]);
  await answers(LATE);
  await lists([SMALL, LARGE]);
  expect(screen.getByText(/^Added to the paper’s list/)).toHaveTextContent("mistral/large");
  expect(screen.getByLabelText(/^Model/)).toHaveValue("");
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("what another paper lists does not say that a change was made", async () => {
  const { shows, press, lists, answers } = await page();
  await shows([LARGE, SMALL]);
  await press("Remove mistral/large");
  await lists([LARGE, SMALL]);
  await answers(LATE);
  await lists([SMALL], ABOVE);
  expect(screen.queryByText(/^Taken off/)).not.toBeInTheDocument();
  expect(screen.getByText(UNCHANGED)).toBeInTheDocument();
});

test.each(FOLLOWS)("%s: that a model was added is not said again", async (what) => {
  const one = await page(new StandInKeys());
  const { shows, names, press, lists, wrote } = one;
  await shows([]);
  await names("Ollama", "a:8b");
  await press("Add this model");
  await lists([]);
  await wrote();
  await lists([UNTOLD]);
  expect(screen.getByText(/^Added to the paper’s list/)).toBeInTheDocument();
  await READ_AGAIN[what]?.(one);
  await lists([UNTOLD]);
  expect(screen.queryByText(/^Added to the paper’s list/)).not.toBeInTheDocument();
});

test.each<[string, (one: Page) => Promise<void>, string, number]>([
  ["stays with its list", ({ lists }) => lists([UNTOLD], ABOVE), ABOVE, 1],
  ["stays where that cannot be read", ({ answers }) => answers(BUSY), ABOVE, 1],
  ["goes with it", ({ lists }) => lists([UNTOLD]), FOLDER, 0],
  ["goes where there is none", ({ lists }) => lists([], null), ABOVE, 0],
])("that the engine found another paper %s", async (_, then, project, times) => {
  const one = await page(new StandInKeys());
  const { shows, names, press, lists } = one;
  await shows([SMALL]);
  await names("Ollama", "b:8b");
  await press("Add this model");
  await lists([SMALL], ABOVE);
  await READ_AGAIN["See what would be sent"]?.(one);
  await then(one);
  expect(screen.queryAllByText(/^Nothing was changed\./)).toHaveLength(times);
  expect(screen.getByText(project)).toBeInTheDocument();
});

test.each([
  ["stays while there is none", null, 1],
  ["goes once there is one", FOLDER, 0],
] as const)("that there was no paper to change %s", async (_, project, times) => {
  const one = await page(new StandInKeys());
  const { shows, names, press, lists } = one;
  await shows([SMALL]);
  await names("Ollama", "b:8b");
  await press("Add this model");
  await lists([], null);
  await press("Look again");
  await lists(project ? [SMALL] : [], project);
  expect(screen.queryAllByText("The paper’s list was not changed.")).toHaveLength(times);
  expect(screen.getByLabelText(/^Model/)).toHaveValue("b:8b");
});

test("where the list is read again for what would be sent, so is what the form says of Ollama", async () => {
  const keys = new StandInKeys();
  const { shows, picks, press, answers, lists } = await page(keys);
  await shows([UNTOLD]);
  await picks("Provider", "Ollama");
  await press("See what would be sent");
  await answers(answered(sendingTo(UNTOLD)));
  await lists([UNTOLD]);
  expect(screen.getByText(/^Ollama is not running/)).toBeInTheDocument();
  keys.found = withOllama().found;
  await press("See again what would be sent");
  const stays = { ...UNTOLD, goes: "this-machine", where: STAYS } as const;
  await answers(answered(sendingTo(stays)));
  await lists([stays]);
  expect(listed()[0]).toContain(RUNS_HERE);
  await waitFor(() => expect(screen.queryByText(/^Ollama is not running/)).not.toBeInTheDocument());
});

test("Ollama can be looked for while the engine is at work, which is asked nothing then", async () => {
  const keys = new StandInKeys();
  const { shows, picks, press, runs } = await page(keys);
  await shows([UNTOLD]);
  await picks("Provider", "Ollama");
  keys.found = withOllama().found;
  await press("See what would be sent");
  await press("Look again");
  expect(await screen.findByRole("button", { name: /^Model|Model$/ })).toBeInTheDocument();
  expect(runs()).toHaveLength(2);
});

test("a changed list takes away what would have been sent to the last one", async () => {
  const one = await page();
  const cloud = { ...CLOUD, reader: "ollama/gpt-oss:cloud", model: "gpt-oss:cloud" };
  const list: Reader[] = [LARGE, cloud, { ...OF_THE_LAB, goes: "third-party" }];
  await one.shows(list);
  await one.press("See what would be sent");
  await one.answers({ result: { exit: 0, line: [], json: SENDING } });
  // Ollama passes one of them on, and whom to is asked again.
  await one.lists(list);
  expect(screen.getByText("manuscript/main.md")).toBeInTheDocument();
  await one.press("Remove mistral/large");
  expect(screen.queryByText("manuscript/main.md")).not.toBeInTheDocument();
  // Nor is it made anew until the list is written.
  expect(screen.getByRole("button", { name: "See what would be sent" })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await one.press("See what would be sent");
  expect(one.runs()).toHaveLength(4);
});

test("while the panel reads, the list stays as it is", async () => {
  const one = await opened();
  await one.sends();
  await one.press("Show the list");
  expect(screen.getByRole("button", { name: "Show the list" })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  expect(one.runs()).toHaveLength(2);
});

const LOST: Record<string, [object, RegExp]> = {
  busy: [{ code: -32001, message: "busy", data: { command: "build" } }, /build is under way/],
  refused: [{ code: -32602, message: "folder: unknown" }, /folder: unknown/],
};
test.each(Object.entries(LOST))("a list that is %s says why", async (_, [error, said]) => {
  const { asks, answers } = await page();
  await asks();
  await answers({ error });
  expect(screen.getByRole("alert")).toHaveTextContent(said);
});
