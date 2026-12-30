import "vscode-jsonrpc/node";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, test, vi } from "vitest";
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
import { noAssistant } from "../support/assistant.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import { StandInKeys } from "../support/keys.ts";
import {
  AI_USES,
  BUILDS,
  command,
  DOCUMENT,
  FILES,
  KEPT,
  noWriting,
  ROUNDS,
  StandInShell,
  WATCHER,
} from "../support/shell.ts";

const LOOKS_UP = "ask Crossref about each DOI of the reference list";
const paths = { type: "array", items: { type: "string", "x-kind": "path" } } as const;
const option = (name: string, sets = true) => ({ "x-argv": { option: name, sets } });
const AUDIT: Command = {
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
    },
    additionalProperties: false,
  },
};
const CHECK = DOCUMENT.commands[0] as Command;
const WITH_AUDIT = {
  ...DOCUMENT,
  commands: [CHECK, AUDIT],
  codes: [{ code: "sum-off", route: { skill: "paper-audit", command: ["check"], who: "agent" } }],
};
const FOUND = {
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
async function ready(document: unknown = WITH_AUDIT) {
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
      rounds={ROUNDS}
      writing={noWriting()}
      assistant={noAssistant()}
      recent={new Recent(KEPT)}
      drops={() => {}}
      choose={choose}
      providers={providers}
      panel={new Panel(session, providers)}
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
  return { view, user, press, runs, says, ends, files, choose, shell };
}

type Ready = Awaited<ReturnType<typeof ready>>;
const words = (key: string, given = {}) => i18n.t(key as "name", given);
const label = (key: string) => screen.getByLabelText(new RegExp(`^${words(key)}`));

/** The audit's page, as the menu leads to it. */
async function opened(document?: unknown) {
  const app = await ready(document);
  const menu = await screen.findByRole("navigation");
  await app.user.click(within(menu).getByRole("button", { name: words("menu.audit") }));
  return app;
}
const radio = (key: string) => screen.getByRole("radio", { name: new RegExp(`^${words(key)}`) });

/** The page once the person has said whose the paper is. */
async function auditing(document?: unknown, whose = "mine") {
  const app = await opened(document);
  await app.user.click(radio(`audit.whose.${whose}`));
  return app;
}

/** The page for a paper that a journal sent, with this one named. */
async function reviewing(paper = "C:/papers/theirs.pdf") {
  const app = await auditing(undefined, "theirs");
  await app.user.type(label("audit.paper"), paper);
  return app;
}
const run = async (app: Ready, count = 1) => {
  await app.press(words("audit.run"));
  await waitFor(() => expect(app.runs()).toHaveLength(count));
};

async function audited(paper = "C:/papers/論文.docx") {
  const app = await auditing();
  await app.user.type(label("audit.paper"), paper);
  await app.press(words("audit.run"));
  await waitFor(() => expect(app.runs()).toHaveLength(1));
  return app;
}

const WOULD_ASK = {
  ...{ gate: "G7", section: "References (G7)", code: "would-ask", severity: "info", key: "b" },
  message: "entry 1: would ask Crossref for doi:10.1000/invented.1",
};
const TOLD = { ok: true, findings: [WOULD_ASK] };

const SCREENS: Record<string, () => Promise<Ready>> = {
  "the page before the person says whose it is": () => opened(),
  "the page where they try to go on without": async () => {
    const app = await opened();
    await app.press(words("audit.run"));
    return app;
  },
  "the form for somebody else's paper": () => reviewing(),
  "somebody else's paper, with what a lookup would send": async () => {
    const app = await reviewing();
    await app.user.click(label("audit.lookup"));
    await app.user.click(label("audit.cited"));
    await run(app);
    await app.ends({ json: TOLD });
    return app;
  },
  "the question before the references of somebody else's paper": async () => {
    const app = await reviewing();
    await app.user.click(label("audit.lookup"));
    await run(app);
    await app.ends({ json: TOLD });
    await app.press(words("audit.look_up"));
    await screen.findByRole("alertdialog");
    return app;
  },
  "the form": () => auditing(),
  "the form with something missing": async () => {
    const app = await auditing();
    await app.press(words("audit.run"));
    return app;
  },
  "the question before a lookup": async () => {
    const app = await auditing();
    await app.user.type(label("audit.paper"), "C:/papers/p.docx");
    await app.user.click(label("audit.lookup"));
    await app.press(words("audit.run"));
    await screen.findByRole("alertdialog");
    return app;
  },
  "an audit": async () => {
    const app = await audited();
    const params = { id: app.runs()[0]?.id, step: "lookup", done: 2, total: 9 };
    await app.says({ method: "job/step", params });
    await screen.findByText(new RegExp(words("audit.steps.lookup")));
    return app;
  },
  "an audit that has ended": async () => {
    const app = await audited();
    await app.ends({ json: FOUND });
    return app;
  },
  "a file that could not be saved": async () => {
    const app = await audited();
    await app.ends({ json: FOUND });
    app.files.save.mockRejectedValueOnce({ code: "not-saved", quoted: "The disk is full." });
    await app.press(words("audit.save_report"));
    await screen.findByText("The disk is full.");
    return app;
  },
  "an audit without a folder for its files": async () => {
    const app = await auditing();
    app.files.make.mockRejectedValueOnce({ code: "no-folder", quoted: "Access is denied." });
    await app.user.type(label("audit.paper"), "C:/papers/p.docx");
    await app.press(words("audit.run"));
    await waitFor(() => expect(app.runs()).toHaveLength(1));
    await app.ends({ json: FOUND });
    return app;
  },
  "an audit that could not write its files": async () => {
    const app = await audited();
    await app.ends({ exit: 2, json: { ...FOUND, not_written: [NO_PDF, NO_COMMENTS, NO_CITED] } });
    return app;
  },
};

afterEach(() => i18n.changeLanguage("en"));

describe.each(Object.entries(SCREENS))("%s", (_, reach) => {
  test("is drawn, and a screen reader can use it", async () => {
    await reach();
    const { violations } = await axe.run(document.body, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(violations.map((one) => [one.id, one.nodes.map((node) => node.html)])).toEqual([]);
  });

  test("says nothing that is neither in the catalogue nor marked", async () => {
    i18n.addResourceBundle(INVENTED, "app", {}, true, false);
    await i18n.changeLanguage(INVENTED);
    await reach();
    expect(notTranslated(document.body)).toEqual([]);
  });
});

test("a paper is audited in its own folder, against its results, with the files to save", async () => {
  const { press, runs, choose } = await auditing();
  await press("Choose a file: The paper");
  await press("Choose a folder: The results of the analysis");
  expect(label("audit.paper")).toHaveValue("C:/papers/論文.docx");
  expect(screen.getByLabelText("The paper needed")).toBe(label("audit.paper"));
  await press("Audit the paper");
  await waitFor(() => expect(runs()).toHaveLength(1));
  expect(runs()[0].params).toEqual({
    command: "audit",
    folder: "C:/papers",
    values: {
      paper: ["C:/papers/論文.docx"],
      against: ["C:/papers/results"],
      json: true,
      pdf: "C:/temp/audit.pdf",
      commented: "C:/temp/audit.docx",
    },
  });
  expect(choose.newFile).not.toHaveBeenCalled();
  expect(screen.queryByRole("alertdialog")).toBeNull();
});

test("a path pasted as Windows copies it is the paper's", async () => {
  const { runs } = await audited('"C:\\papers\\my paper.docx"');
  expect(runs()[0].params).toMatchObject({
    folder: "C:\\papers",
    values: { paper: ["C:\\papers\\my paper.docx"] },
  });
});

test("a copy with comments is asked for of a Word file alone", async () => {
  const { runs, ends } = await audited("C:/papers/paper.pdf");
  expect(runs()[0].params.values).toMatchObject({ pdf: "C:/temp/audit.pdf" });
  expect(runs()[0].params.values).not.toHaveProperty("commented");
  await ends({ json: FOUND });
  expect(screen.getByRole("button", { name: "Save the report as a PDF" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /with comments/ })).toBeNull();
});

test.each([
  ["nothing", "", "This is needed."],
  ["a name alone", "paper.docx", /^This needs the whole path/],
])("with %s for a paper nothing runs, and the field says why", async (_, typed, why) => {
  const { user, press, runs } = await auditing();
  if (typed) await user.type(label("audit.paper"), typed);
  await press("Audit the paper");
  expect(screen.getByText(why)).toBeInTheDocument();
  expect(label("audit.paper")).toHaveFocus();
  expect(runs()).toEqual([]);
});

test("the engine's other options are folded away, and one that is wrong is shown", async () => {
  const { user, press, runs } = await auditing();
  const more = screen.getByText("More options").closest("details") as HTMLDetailsElement;
  expect(more.open).toBe(false);
  expect(more).toHaveTextContent("--minimum");
  // What the app asks for by itself is no option of the person's.
  for (const own of ["--json", "--pdf", "--commented"]) expect(more).not.toHaveTextContent(own);
  await user.type(label("audit.paper"), "C:/papers/p.docx");
  await user.type(screen.getByLabelText(/^--minimum/), "ten");
  await press("Audit the paper");
  expect(more.open).toBe(true);
  expect(screen.getByLabelText(/^--minimum/)).toHaveFocus();
  expect(runs()).toEqual([]);
});

describe("a lookup", () => {
  async function wanted(also?: RegExp) {
    const app = await auditing();
    await app.user.type(label("audit.paper"), "C:/papers/p.docx");
    expect(label("audit.lookup")).not.toBeChecked();
    await app.user.click(label("audit.lookup"));
    if (also) await app.user.click(screen.getByLabelText(also));
    await app.press("Audit the paper");
    return app;
  }

  test("is asked about, in the engine's words, and sends nothing on a no", async () => {
    const { press, runs } = await wanted();
    const question = await screen.findByRole("alertdialog");
    expect(question).toHaveTextContent(LOOKS_UP);
    await press("Not now");
    expect(runs()).toEqual([]);
  });

  test("runs on a yes", async () => {
    const { press, runs } = await wanted();
    await press("Run it");
    await waitFor(() => expect(runs()).toHaveLength(1));
    expect(runs()[0].params.values).toMatchObject({ lookup: true });
  });

  test("that only lists what it would send is not asked about", async () => {
    const { runs } = await wanted(/^--dry-run/);
    await waitFor(() => expect(runs()).toHaveLength(1));
    expect(runs()[0].params.values).toMatchObject({ lookup: true, dry_run: true });
  });
});

test("what is changed after the press is not in the audit that was agreed to", async () => {
  const { user, press, runs, files, ends } = await auditing();
  const { promise, resolve } = Promise.withResolvers<Awaited<ReturnType<typeof FILES.make>>>();
  files.make.mockReturnValueOnce(promise);
  await user.type(label("audit.paper"), "C:/papers/one.docx");
  await press("Audit the paper");
  // The shell has not answered yet, and the form can still be changed.
  await user.click(label("audit.lookup"));
  await user.clear(label("audit.paper"));
  await user.type(label("audit.paper"), "C:/others/two.md");
  resolve(await FILES.make());
  await waitFor(() => expect(runs()).toHaveLength(1));
  expect(runs()[0].params).toMatchObject({
    folder: "C:/papers",
    values: { paper: ["C:/papers/one.docx"], commented: "C:/temp/audit.docx" },
  });
  expect(runs()[0].params.values).not.toHaveProperty("lookup");
  await ends({ json: FOUND });
  await press("Save the report as a PDF");
  expect(files.save).toHaveBeenLastCalledWith("report", "one - audit");
});

test("while it runs it says the step in words, and a step it has no word for as it is", async () => {
  const { says, runs } = await audited();
  const id = runs()[0].id;
  await says({ method: "job/step", params: { id, step: "numbers", done: 0, total: 0 } });
  expect(screen.getByText("Checking the numbers")).toBeInTheDocument();
  await says({ method: "job/step", params: { id, step: "new-step", done: 0, total: 0 } });
  expect(screen.getByText("new-step")).toHaveAttribute("data-from", "engine");
});

test("what it found is shown, and its files are saved under the paper's name", async () => {
  const { ends, press, files, user } = await audited();
  await ends({ json: FOUND });
  expect(screen.getByRole("list", { name: "What it found" })).toHaveTextContent("add up to 119");
  // The name is that of the paper that was audited, whatever is filled in since.
  await user.clear(label("audit.paper"));
  await press("Save the report as a PDF");
  expect(files.save).toHaveBeenLastCalledWith("report", "論文 - audit");
  // Closed without a place, nothing was saved and nothing is said.
  expect(screen.queryByText("It is saved.")).toBeNull();
  files.save.mockResolvedValueOnce(true);
  await press("Save a copy of the paper with comments");
  expect(files.save).toHaveBeenLastCalledWith("commented", "論文 - with comments");
  expect(await screen.findByText("It is saved.")).toBeInTheDocument();
});

test("the tool that answers a finding opens among the tools", async () => {
  const { ends, press } = await audited();
  await ends({ json: FOUND });
  await press("Open the tool check");
  const title = await screen.findByRole("heading", { level: 1, name: "check" });
  expect(title).toHaveFocus();
  await press("All tools");
  expect(await screen.findByRole("heading", { level: 1, name: "All tools" })).toBeInTheDocument();
  // The audit is where it was left.
  await press("Audit a paper");
  expect(screen.getByText("the rows add up to 119")).toBeInTheDocument();
});

test("a tool opened from a finding does not come back once the engine was lost", async () => {
  const { ends, press, shell } = await audited();
  await ends({ json: FOUND });
  await press("Open the tool check");
  await press("Back to all tools");
  await act(async () => shell.latest.say({ kind: "ended", status: 1, broken: null }));
  await press("Start the engine again");
  expect(await screen.findByRole("heading", { level: 1, name: "All tools" })).toHaveFocus();
});

const NO_PDF = {
  ...{ option: "--pdf", path: "C:/temp/audit.pdf" },
  why: "--pdf C:/temp/audit.pdf could not be written: the disk is full",
};
const NO_COMMENTS = {
  ...{ option: "--commented", path: "C:/temp/audit.docx" },
  why: "--commented C:/temp/audit.docx could not be written: it is protected",
};
const NO_CITED = {
  ...{ option: "--cited", path: "C:/papers/cited.md" },
  why: "--cited C:/papers/cited.md: the file is there already",
};
const missing = () =>
  within(screen.getByRole("list", { name: "Files that were not written" }))
    .getAllByRole("listitem")
    .map((one) => one.textContent);

test("a report that could not be written is named, with what was found and the other file", async () => {
  const { ends, press, files } = await audited();
  await ends({ exit: 2, json: { ...FOUND, not_written: [NO_PDF] } });
  expect(screen.getByText(/^The audit has finished, but not every file/)).toBeInTheDocument();
  expect(missing()).toEqual([`The report as a PDF: ${NO_PDF.why}`]);
  expect(screen.getByText(NO_PDF.why)).toHaveAttribute("data-from", "engine");
  expect(screen.getByRole("list", { name: "What it found" })).toHaveTextContent("add up to 119");
  // Of what was not written there is nothing to save.
  expect(screen.queryByRole("button", { name: "Save the report as a PDF" })).toBeNull();
  await press("Save a copy of the paper with comments");
  expect(files.save).toHaveBeenLastCalledWith("commented", "論文 - with comments");
});

test("with neither file written there is nothing to save, and what was found is there", async () => {
  const { ends } = await audited();
  await ends({ exit: 2, json: { ...FOUND, not_written: [NO_PDF, NO_COMMENTS] } });
  expect(missing()).toEqual([
    `The report as a PDF: ${NO_PDF.why}`,
    `The copy of the paper with comments: ${NO_COMMENTS.why}`,
  ]);
  expect(screen.queryByRole("button", { name: /^Save/ })).toBeNull();
  expect(screen.getByRole("list", { name: "What it found" })).toBeInTheDocument();
});

test("a file the person asked for is named by the engine's words, and the app's own can be saved", async () => {
  const { ends } = await audited();
  await ends({ exit: 2, json: { ...FOUND, not_written: [NO_CITED] } });
  expect(missing()).toEqual([NO_CITED.why]);
  expect(screen.getAllByRole("button", { name: /^Save/ })).toHaveLength(2);
});

test.each<[string, object]>([
  ["nothing of it", FOUND],
  ["null", { ...FOUND, not_written: null }],
  ["an empty list", { ...FOUND, not_written: [] }],
])("an audit that says of no file that it is missing has them all: %s", async (_, json) => {
  const { ends } = await audited();
  await ends({ json });
  expect(screen.getByText(/^It has finished\. What it found is below/)).toBeInTheDocument();
  expect(screen.queryByRole("list", { name: "Files that were not written" })).toBeNull();
  expect(screen.getAllByRole("button", { name: /^Save/ })).toHaveLength(2);
});

test.each<[string, unknown]>([
  ["no list", { option: "--pdf" }],
  ["one with no reason", [{ option: "--pdf", path: "C:/temp/audit.pdf" }]],
  ["one with no option", [NO_PDF, { path: "C:/temp/audit.docx", why: "no" }]],
])("where the app cannot read which is missing it offers none: %s", async (_, not_written) => {
  const { ends } = await audited();
  await ends({ exit: 2, json: { ...FOUND, not_written } });
  expect(screen.queryByRole("button", { name: /^Save/ })).toBeNull();
  expect(screen.getByText(/^The app cannot read which files were written/)).toBeInTheDocument();
  expect(screen.getByRole("list", { name: "What it found" })).toBeInTheDocument();
});

test("an audit the engine refused is said with why, and with no file to save", async () => {
  const { ends } = await audited();
  await ends({
    exit: 2,
    json: { ok: false, error: "it can read none of these:", details: ["a.bin", "b.bin"] },
  });
  expect(screen.queryByRole("button", { name: /^Save/ })).toBeNull();
  const said = screen.getByText("it can read none of these: a.bin b.bin");
  expect(said).toHaveAttribute("data-from", "engine");
  expect(said.parentElement).toHaveTextContent(/^It was not done\. The engine says why:/);
});

test("why a command stopped is said, also where the engine gives a code beside it", async () => {
  const { ends } = await audited();
  const error = { code: "project", says: "paper.yaml cannot be read", instead: [] };
  await ends({ exit: 2, json: { ok: false, stage: null, findings: [], error } });
  const said = screen.getByText("paper.yaml cannot be read");
  expect(said.parentElement).toHaveTextContent(/^It was not done\. The engine says why:/);
  expect(said).toHaveAttribute("data-from", "engine");
});

test("without a folder for its files the paper is audited all the same", async () => {
  const app = await auditing();
  app.files.make.mockRejectedValueOnce({ code: "no-folder", quoted: "Access is denied." });
  await app.user.type(label("audit.paper"), "C:/papers/p.docx");
  await app.press("Audit the paper");
  await waitFor(() => expect(app.runs()).toHaveLength(1));
  expect(app.runs()[0].params.values).toEqual({ paper: ["C:/papers/p.docx"], json: true });
  await app.ends({ json: FOUND });
  expect(screen.getByText(/^Windows made no folder/)).toBeInTheDocument();
  expect(screen.getByText("Access is denied.")).toHaveAttribute("data-from", "outside");
});

test("without a folder for its files, one the person asked for can be missing as well", async () => {
  const app = await auditing();
  app.files.make.mockRejectedValueOnce({ code: "no-folder", quoted: "Access is denied." });
  await app.user.type(label("audit.paper"), "C:/papers/p.docx");
  await app.press("Audit the paper");
  await waitFor(() => expect(app.runs()).toHaveLength(1));
  await app.ends({ exit: 2, json: { ...FOUND, not_written: [NO_CITED] } });
  expect(screen.getByText(/^Windows made no folder/)).toBeInTheDocument();
  expect(missing()).toEqual([NO_CITED.why]);
  expect(screen.queryByRole("button", { name: /^Save/ })).toBeNull();
  expect(screen.getByRole("list", { name: "What it found" })).toBeInTheDocument();
});

test("the first screen leads to it, and the title takes the focus from the button", async () => {
  const { user } = await ready();
  const main = await screen.findByRole("main");
  await screen.findByRole("heading", { level: 1, name: "The engine is ready" });
  const button = main.querySelector(".main-button") as HTMLElement;
  expect(button).toHaveTextContent("Audit a paper");
  await user.click(button);
  expect(screen.getByRole("heading", { level: 1, name: "Audit a paper" })).toHaveFocus();
});

test("with an engine that has no audit, nothing leads to one", async () => {
  await ready({ ...WITH_AUDIT, commands: [CHECK] });
  await screen.findByRole("heading", { level: 1, name: "The engine is ready" });
  expect(screen.queryByRole("button", { name: "Audit a paper" })).toBeNull();
});

describe("whose paper it is", () => {
  test("is asked first, with no answer given for the person, and nothing runs without one", async () => {
    const { user, press, runs } = await opened();
    for (const one of ["mine", "theirs"]) expect(radio(`audit.whose.${one}`)).not.toBeChecked();
    await user.type(label("audit.paper"), "C:/papers/p.docx");
    await press("Audit the paper");
    expect(screen.getByText("Say whose paper it is.")).toBeInTheDocument();
    expect(radio("audit.whose.mine")).toHaveFocus();
    expect(runs()).toEqual([]);
  });

  test("is kept while the person looks at another page", async () => {
    const { press, user } = await reviewing();
    await user.click(label("audit.cited"));
    await press("All tools");
    await press("Audit a paper");
    expect(radio("audit.whose.theirs")).toBeChecked();
    expect(label("audit.cited")).toBeChecked();
    expect(label("audit.paper")).toHaveValue("C:/papers/theirs.pdf");
  });

  const NEXT = "C:/reviews/theirs.pdf";
  const naming: [string, (app: Ready) => Promise<void>][] = [
    ["typed", (app) => app.user.type(label("audit.paper"), NEXT)],
    [
      "chosen",
      async (app) => {
        app.choose.file.mockResolvedValueOnce(NEXT);
        await app.press("Choose a file: The paper");
      },
    ],
    [
      "pasted over the one before",
      async ({ user }) => {
        await user.tripleClick(label("audit.paper"));
        await user.paste(NEXT);
      },
    ],
  ];
  test.each(naming)("is asked again of another paper that is %s", async (how, name) => {
    const app = await auditing();
    await app.user.type(label("audit.paper"), "C:/papers/mine.docx");
    await app.user.click(label("audit.lookup"));
    expect(radio("audit.whose.mine")).toBeChecked();
    if (!how.startsWith("pasted")) await app.user.clear(label("audit.paper"));
    await name(app);
    expect(label("audit.paper")).toHaveValue(NEXT);
    for (const one of ["mine", "theirs"]) expect(radio(`audit.whose.${one}`)).not.toBeChecked();
    await app.press("Audit the paper");
    expect(screen.getByText("Say whose paper it is.")).toBeInTheDocument();
    expect(app.runs()).toEqual([]);
    await app.user.click(radio("audit.whose.theirs"));
    await run(app);
    expect(app.runs()[0].params.values).toMatchObject({ lookup: true, dry_run: true });
  });

  test("holds for the paper as it is typed, and for what is named after it", async () => {
    const app = await reviewing("C:/papers/theirs.pdf{Enter}C:/papers/supplement.pdf");
    expect(radio("audit.whose.theirs")).toBeChecked();
    await app.user.click(label("audit.cited"));
    await app.user.type(label("audit.paper"), "{Enter}C:/papers/figures.pdf");
    expect(radio("audit.whose.theirs")).toBeChecked();
    expect(label("audit.cited")).toBeChecked();
    // Written in capitals it is the same file.
    await app.user.clear(label("audit.paper"));
    await app.user.type(label("audit.paper"), "c:/PAPERS/theirs.pdf");
    expect(radio("audit.whose.theirs")).toBeChecked();
  });

  test("what is said of one paper is not said of the next, and stays with the same one", async () => {
    const app = await reviewing("C:/papers/one.pdf");
    await app.user.click(radio("audit.kind.trial"));
    await app.user.click(label("audit.cited"));
    await app.user.clear(label("audit.paper"));
    await app.user.type(label("audit.paper"), "C:/papers/two.pdf");
    await app.user.click(radio("audit.whose.theirs"));
    expect(radio("audit.kind.neither")).toBeChecked();
    expect(label("audit.cited")).not.toBeChecked();
    // Said again of the same paper, it stays.
    await app.user.click(radio("audit.kind.trial"));
    await app.user.click(radio("audit.whose.mine"));
    await app.user.click(radio("audit.whose.theirs"));
    expect(radio("audit.kind.trial")).toBeChecked();
  });

  test("the person's own paper is asked nothing that only a reviewer is", async () => {
    await auditing();
    expect(screen.queryByRole("radio", { name: new RegExp(words("audit.kind.trial")) })).toBeNull();
    expect(screen.queryByLabelText(new RegExp(`^${words("audit.cited")}`))).toBeNull();
    // The engine's own options for them are where they were.
    const more = screen.getByText("More options").closest("details") as HTMLElement;
    for (const own of ["--design", "--cited", "--dry-run"]) expect(more).toHaveTextContent(own);
  });
});

describe("somebody else's paper", () => {
  test("is said to stay here, and is asked its kind, its references and its citations", async () => {
    await reviewing();
    expect(screen.getByText(/^The paper stays on this computer\./)).toBeInTheDocument();
    // The kind of study first, and what can send something after it.
    const kind = screen.getByRole("radiogroup", { name: words("audit.kind.ask") });
    const after = kind.compareDocumentPosition(label("audit.lookup"));
    expect(after & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(radio("audit.kind.neither")).toBeChecked();
    for (const one of ["lookup", "cited"]) expect(label(`audit.${one}`)).not.toBeChecked();
    // Each is asked for once.
    const more = screen.getByText("More options").closest("details") as HTMLElement;
    for (const own of ["--design", "--cited", "--dry-run"]) expect(more).not.toHaveTextContent(own);
    expect(more).toHaveTextContent("--minimum");
  });

  test("is audited as any other where the person asks for no more", async () => {
    const app = await reviewing();
    await run(app);
    expect(app.runs()[0].params).toEqual({
      command: "audit",
      folder: "C:/papers",
      values: { paper: ["C:/papers/theirs.pdf"], json: true, pdf: "C:/temp/audit.pdf" },
    });
  });

  test.each(["trial", "observational"])("of the kind %s is audited as that", async (kind) => {
    const app = await reviewing();
    await app.user.click(radio(`audit.kind.${kind}`));
    await run(app);
    expect(app.runs()[0].params.values).toMatchObject({ design: kind });
    // The person takes it back.
    await app.ends({ json: FOUND });
    await app.user.click(radio("audit.kind.neither"));
    await run(app, 2);
    expect(app.runs()[1].params.values).not.toHaveProperty("design");
  });

  test("has its citations beside their sentences in a file, to save under the paper's name", async () => {
    const app = await reviewing();
    await app.user.click(label("audit.cited"));
    await run(app);
    expect(app.runs()[0].params.values).toMatchObject({ cited: "C:/temp/audit.html" });
    await app.ends({ json: FOUND });
    expect(screen.getByText(/^These files quote the paper\./)).toBeInTheDocument();
    await app.press("Save the citations");
    expect(app.files.save).toHaveBeenLastCalledWith("cited", "theirs - citations");
  });

  test("has no file of citations to save where it could not be written", async () => {
    const app = await reviewing();
    await app.user.click(label("audit.cited"));
    await run(app);
    const why = "--cited C:/temp/audit.html could not be written: the disk is full";
    const not_written = [{ option: "--cited", path: "C:/temp/audit.html", why }];
    await app.ends({ exit: 2, json: { ...FOUND, not_written } });
    expect(missing()).toEqual([`The citations beside their sentences: ${why}`]);
    expect(screen.queryByRole("button", { name: "Save the citations" })).toBeNull();
    expect(screen.getByRole("button", { name: "Save the report as a PDF" })).toBeInTheDocument();
  });

  test("is looked up only after the person has seen what would be sent, and said yes", async () => {
    const app = await reviewing();
    await app.user.click(label("audit.lookup"));
    await run(app);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(app.runs()[0].params.values).toMatchObject({ lookup: true, dry_run: true });
    await app.ends({ json: TOLD });
    expect(screen.getByText(/^Nothing was sent\./)).toBeInTheDocument();
    expect(screen.getByText(WOULD_ASK.message)).toBeInTheDocument();
    await app.press("Look the references up now");
    const question = await screen.findByRole("alertdialog");
    expect(question).toHaveTextContent(LOOKS_UP);
    expect(question).toHaveTextContent(/can point to it/);
    await app.press("Not now");
    expect(app.runs()).toHaveLength(1);
    // What is filled in since is not what the person has seen, and each place says which paper it is.
    await app.user.clear(label("audit.paper"));
    await app.user.type(label("audit.paper"), "C:/others/two.pdf");
    const told = screen.getByText(/^Nothing was sent\./).parentElement;
    expect(told).toHaveTextContent("C:/papers/theirs.pdf");
    await app.press("Look the references up now");
    const again = await screen.findByRole("alertdialog");
    expect(again).toHaveTextContent("C:/papers/theirs.pdf");
    expect(again).not.toHaveTextContent("two.pdf");
    await app.press("Run it");
    await waitFor(() => expect(app.runs()).toHaveLength(2));
    const { folder, values } = app.runs()[1].params;
    expect(folder).toBe("C:/papers");
    expect(values).toMatchObject({ lookup: true, paper: ["C:/papers/theirs.pdf"] });
    expect(values).not.toHaveProperty("dry_run");
    await app.ends({ json: FOUND });
    expect(screen.queryByText(/^Nothing was sent\./)).toBeNull();
    expect(screen.queryByRole("button", { name: "Look the references up now" })).toBeNull();
  });

  test("is looked up for no more than what was said, where its citations found no folder", async () => {
    const app = await reviewing();
    app.files.make.mockRejectedValueOnce({ code: "no-folder", quoted: "Access is denied." });
    await app.user.click(label("audit.lookup"));
    await app.user.click(label("audit.cited"));
    await run(app);
    expect(app.runs()[0].params.values).not.toHaveProperty("cited");
    await app.ends({ json: TOLD });
    await app.press("Look the references up now");
    await app.press("Run it");
    await waitFor(() => expect(app.runs()).toHaveLength(2));
    // With it, the engine would ask one registry more, for the abstracts.
    expect(app.runs()[1].params.values).not.toHaveProperty("cited");
  });

  test("has no skill of an AI agent for a finding, and one's own paper has", async () => {
    const skill = () => screen.queryByText(new RegExp(`^${words("findings.skill")}`));
    const app = await reviewing();
    await run(app);
    await app.ends({ json: FOUND });
    // The code has one, whether the finding brings its own or not.
    expect(screen.getByText("the rows add up to 119")).toBeInTheDocument();
    expect(skill()).toBeNull();
    const [finding] = FOUND.findings;
    const route = { skill: "paper-audit", command: null, who: "author" };
    await run(app, 2);
    await app.ends({ json: { ...FOUND, findings: [{ ...finding, route }] } });
    expect(screen.queryByText("paper-audit")).toBeNull();
    app.view.unmount();
    const own = await audited();
    await own.ends({ json: FOUND });
    expect(skill()).toBeInTheDocument();
  });

  test("said to be one's own by mistake has no skill of an AI agent once that is put right", async () => {
    const app = await audited("C:/reviews/theirs.pdf");
    await app.ends({ json: FOUND });
    expect(document.body).toHaveTextContent(words("findings.skill"));
    await app.user.click(radio("audit.whose.theirs"));
    expect(screen.getByText("the rows add up to 119")).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(words("findings.skill"));
    // What was audited as somebody else's stays so until it is audited again.
    await run(app, 2);
    await app.ends({ json: FOUND });
    await app.user.click(radio("audit.whose.mine"));
    expect(document.body).not.toHaveTextContent(words("findings.skill"));
  });

  test("that was not audited is not offered to be looked up", async () => {
    const app = await reviewing();
    await app.user.click(label("audit.lookup"));
    await run(app);
    await app.ends({ exit: 2, json: { ok: false, error: "it can read none of these:" } });
    expect(screen.queryByRole("button", { name: "Look the references up now" })).toBeNull();
  });

  test("takes nothing of what was named under the options for one's own", async () => {
    const app = await auditing();
    await app.user.type(label("audit.paper"), "C:/papers/p.docx");
    await app.user.type(screen.getByLabelText(/^--cited/), "cited.md");
    await app.user.click(screen.getByLabelText(/^--dry-run/));
    await app.user.click(radio("audit.whose.theirs"));
    await run(app);
    expect(app.runs()[0].params.values).not.toHaveProperty("cited");
    expect(app.runs()[0].params.values).not.toHaveProperty("dry_run");
  });
});

test("a file of citations the person named for their own paper is theirs, and not the app's to save", async () => {
  const app = await auditing();
  await app.user.type(label("audit.paper"), "C:/papers/p.pdf");
  await app.user.type(screen.getByLabelText(/^--cited/), "C:/papers/cited.md");
  await run(app);
  expect(app.runs()[0].params.values).toMatchObject({ cited: "C:/papers/cited.md" });
  await app.ends({ json: FOUND });
  expect(screen.queryByRole("button", { name: "Save the citations" })).toBeNull();
  expect(screen.queryByText(/^These files quote the paper\./)).toBeNull();
});
