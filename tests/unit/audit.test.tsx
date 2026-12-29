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
async function auditing(document?: unknown) {
  const app = await ready(document);
  const menu = await screen.findByRole("navigation");
  await app.user.click(within(menu).getByRole("button", { name: words("menu.audit") }));
  return app;
}

async function audited(paper = "C:/papers/論文.docx") {
  const app = await auditing();
  await app.user.type(label("audit.paper"), paper);
  await app.press(words("audit.run"));
  await waitFor(() => expect(app.runs()).toHaveLength(1));
  return app;
}

const SCREENS: Record<string, () => Promise<Ready>> = {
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
  resolve({ report: "C:/temp/audit.pdf", commented: "C:/temp/audit.docx" });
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
