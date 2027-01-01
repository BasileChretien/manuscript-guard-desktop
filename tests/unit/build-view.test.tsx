import "vscode-jsonrpc/node";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, expect, test, vi } from "vitest";
import { App } from "../../src/App.tsx";
import { AiUses } from "../../src/ai-use/ai-use.ts";
import { Audit } from "../../src/audit/audit.ts";
import { Builds } from "../../src/build/build.ts";
import { Desk } from "../../src/commands/desk.ts";
import { Session } from "../../src/engine/session.ts";
import { i18n } from "../../src/i18n/index.ts";
import { Panel } from "../../src/panel/panel.ts";
import { Project } from "../../src/project/project.ts";
import { Recent } from "../../src/project/recent.ts";
import { Turns } from "../../src/project/turns.ts";
import { Assents } from "../../src/send/assents.ts";
import { Packs } from "../../src/send/there.ts";
import { Providers } from "../../src/settings/providers.ts";
import { noAssistant } from "../support/assistant.ts";
import {
  FINDING,
  file,
  held,
  kept,
  NO_ZOTERO,
  PERHAPS_ZOTERO,
  REFUSED,
  said,
  stopped,
} from "../support/build.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import { StandInKeys } from "../support/keys.ts";
import { panelParts } from "../support/panel-parts.ts";
import {
  CO_AUTHORS,
  command,
  DOCUMENT,
  FILES,
  KEPT,
  noWriting,
  ROUNDS,
  StandInShell,
  THEIR_FOLDER,
  WATCHER,
} from "../support/shell.ts";

const ROOT = "C:\\papers\\論文";
const WORD = `${ROOT}\\build\\manuscript.docx`;
const DRAFT = `${ROOT}\\build\\manuscript.UNCHECKED.docx`;
const sends = (says: string, unless: readonly { argument: string }[] = []) => ({
  ...{ kind: "sends", says, when: [], unless, yes: null, keys: false },
});
const flag = (option: string) =>
  ({ type: "boolean", default: false, "x-argv": { option, sets: true } }) as const;
const path_ = { type: "string", "x-kind": "path", "x-argv": { position: 0 } } as const;
const takes = (properties: object, required: string[] = []) => ({
  arguments: { type: "object", properties, additionalProperties: false, required },
  undeclared: [],
});
const CAPABLE = {
  ...DOCUMENT,
  commands: [
    ...DOCUMENT.commands,
    command("next", "say what to do now"),
    {
      ...command("build", "produce the .docx"),
      ...takes({
        offline: flag("--offline"),
        skip_checks: flag("--skip-checks"),
        json: flag("--json"),
      }),
      effects: [
        sends("It downloads a filter from GitHub.", [{ argument: "offline" }]),
        sends("It fetches an image that is named by a web address."),
      ],
    },
    {
      ...command("import", "bring a co-author's Word edits back"),
      ...takes({ document: path_, apply: flag("--apply"), force: flag("--force") }, ["document"]),
      effects: [],
    },
  ],
};
const next = (root = ROOT) => ({
  schema: "manuscript-guard/next/2",
  root,
  project: { kind: "project", error: null },
  stage: { current: "design", description: "writing the analysis plan" },
  notes: [],
  actions: [],
});
const FOUND = { ok: true, stage: "design", findings: [] };

const hasBuilt = (json: unknown) => ((json as { built?: unknown[] }).built ?? []).length > 0;

/** The app at the page that builds the paper of a project that was opened. */
async function ready(document: unknown = CAPABLE) {
  const shell = new StandInShell();
  shell.document = document;
  const session = new Session(shell);
  const turns = new Turns(session);
  const project = new Project(turns, WATCHER);
  const documents = {
    open: vi.fn(async (_: string) => {}),
    show: vi.fn(async (_: string) => {}),
  };
  const providers = new Providers(session, new StandInKeys());
  const view = render(
    <App
      session={session}
      desk={new Desk(turns)}
      audit={new Audit(new Desk(turns), FILES, THEIR_FOLDER)}
      project={project}
      builds={new Builds(new Desk(turns), documents, project)}
      aiUses={new AiUses(turns)}
      coAuthors={CO_AUTHORS}
      assents={new Assents(turns)}
      packs={new Packs(turns)}
      rounds={ROUNDS}
      writing={noWriting()}
      assistant={noAssistant()}
      recent={new Recent(KEPT)}
      drops={() => {}}
      choose={{ file: async () => null, folder: async () => ROOT, newFile: async () => null }}
      providers={providers}
      panel={new Panel(turns, providers, panelParts())}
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
  const last = () => (runs().at(-1) as { id: number }).id;
  const prints = (text: string) =>
    says({ method: "job/output", params: { id: last(), stream: "stdout", text } });
  const ends = async (name: string, json: unknown, exit = 0, printed = "") => {
    await waitFor(() => expect(runs().at(-1)?.params.command).toBe(name));
    if (name === "build") await reaches(hasBuilt(json) ? "look-over" : "check");
    if (printed !== "") await prints(printed);
    await says({ id: last(), result: { exit, line: [name], json } });
  };
  const fails = (code: number, message: string) => says({ id: last(), error: { code, message } });
  const reaches = (step: string) =>
    says({ method: "job/step", params: { id: last(), step, done: 0, total: 0 } });
  const cancelled = () =>
    shell.latest.sent
      .map((one) => JSON.parse(one))
      .filter(({ method }) => method === "$/cancelRequest")
      .map(({ params }) => params.id);
  await press("Open a project");
  await user.type(screen.getByLabelText(/^The project’s folder/), ROOT);
  await press("Open the project");
  await ends("next", next());
  await ends("check", FOUND);
  return {
    ...{ view, user, press, runs, prints, ends, fails, documents },
    reaches,
    cancelled,
    last,
  };
}

/** The same, with the page that builds open. */
async function building() {
  const app = await ready();
  await app.press("Build the paper");
  return app;
}

const heading = () => screen.getByRole("heading", { level: 1 });
const listed = (name: string) =>
  within(screen.getByRole("list", { name }))
    .getAllByRole("listitem")
    .map((one) => one.textContent);

afterEach(() => i18n.changeLanguage("en"));

test("a paper is built with its citations as plain text, and what was built can be opened", async () => {
  const app = await building();
  expect(heading()).toHaveTextContent("Build the paper");
  expect(heading()).toHaveFocus();
  expect(screen.getByText(ROOT)).toHaveAttribute("data-from", "person");
  await app.press("Build it");
  expect(app.runs().at(-1)?.params).toEqual({
    ...{ command: "build", folder: ROOT, values: { json: true, offline: true } },
  });
  await app.ends("build", said(WORD));
  expect(screen.getByText(/^The paper is built, and the engine has nothing against/)).toBeVisible();
  expect(screen.getByText(/^The engine found nothing that must be fixed now/)).toBeVisible();
  // At which stage that is, since one that is only planned has little to be held to.
  expect(screen.getByText("drafting")).toHaveAttribute("data-from", "engine");
  expect(screen.queryByRole("list", { name: "Why it is not to be sent" })).toBeNull();
  await app.press("Open manuscript.docx");
  expect(app.documents.open).toHaveBeenCalledExactlyOnceWith(WORD);
  await app.press("Show manuscript.docx in its folder");
  expect(app.documents.show).toHaveBeenCalledExactlyOnceWith(WORD);
  // What the check says of a document is no longer so.
  await app.ends("check", FOUND);
  await app.ends("next", next());
  await app.press("Back to the project");
  expect(heading()).toHaveTextContent("Your project");
  expect(heading()).toHaveFocus();
});

test("each file that was built is listed by what it is, and opened where Windows can", async () => {
  const app = await building();
  await app.press("Build it");
  const page = `${ROOT}\\build\\code-links.html`;
  const source = `${ROOT}\\build\\latex\\submission`;
  const built = [
    { ...file(source, "latex-source"), format: "folder" },
    file(page, "code-links"),
    file(`${ROOT}\\build\\supplementary.docx`, "supplement"),
    file(WORD),
  ];
  await app.ends("build", said(WORD, { built }));
  expect(listed("What was built")).toEqual([
    expect.stringMatching(/^The paper: build\\manuscript\.docx/),
    expect.stringMatching(/^The supplementary material: build\\supplementary\.docx/),
    expect.stringMatching(/^The LaTeX source: build\\latex\\submission/),
    expect.stringMatching(/^A page that links .*: build\\code-links\.html/),
  ]);
  // The app opens no page in a browser, and shows where it is.
  expect(screen.queryByRole("button", { name: "Open code-links.html" })).toBeNull();
  await app.press("Show code-links.html in its folder");
  expect(app.documents.show).toHaveBeenCalledExactlyOnceWith(page);
  expect(screen.queryByRole("button", { name: /submission/ })).toBeNull();
});

test("a paper whose checks fail is not built, and a draft of it can be", async () => {
  const app = await building();
  await app.press("Build it");
  await app.ends("build", REFUSED, 1, "1 failing; not building.\n");
  expect(screen.getByText(/^There is no paper from this build/)).toBeVisible();
  expect(listed("Why there is none")).toEqual(["1 failing; not building."]);
  // What the checks found is here, and what was printed for a program to read is put away.
  expect(screen.getByText(FINDING.message)).toHaveAttribute("data-from", "engine");
  expect(screen.getByText(/^The engine found something that must be fixed now/)).toBeVisible();
  expect(screen.getByText("What it printed").closest("details")).not.toHaveAttribute("open");
  await app.press("Build a draft all the same");
  expect(screen.getByRole("button", { name: "Build it" })).toHaveFocus();
  expect(app.runs().at(-1)?.params.values).toEqual({
    ...{ json: true, offline: true, skip_checks: true },
  });
  const says = "1 check(s) were failing, so this is named UNCHECKED.";
  const built = [
    file(DRAFT, "manuscript", false),
    file(`${ROOT}\\build\\supplementary.docx`, "supplement", false),
  ];
  await app.ends("build", held(DRAFT, "unchecked", says, { ok: true, built, findings: [FINDING] }));
  expect(screen.getByText(/^The paper is built, and the engine says not to send it/)).toBeVisible();
  expect(listed("Why it is not to be sent")).toEqual([says]);
  // Its name does not say it of what goes with the paper.
  expect(listed("What was built")).toEqual([
    expect.stringContaining("(made though checks were failing)"),
    expect.stringContaining("(made though checks were failing)"),
  ]);
  expect(screen.getByRole("button", { name: "Open manuscript.UNCHECKED.docx" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Build a draft all the same" })).toBeNull();
});

test("a document the engine says not to send is shown with that", async () => {
  const app = await building();
  await app.press("Build it");
  const says = "The document names an author, and the journal's review is blind: do not send it.";
  await app.ends("build", held(WORD, "names-author", says), 1);
  expect(screen.getByText(/^The paper is built, and the engine says not to send it/)).toBeVisible();
  expect(listed("Why it is not to be sent")).toEqual([says]);
  expect(
    within(screen.getByRole("list", { name: "Why it is not to be sent" })).getByText(says),
  ).toHaveAttribute("data-from", "engine");
  expect(screen.getByRole("button", { name: "Open manuscript.docx" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Build a draft all the same" })).toBeNull();
});

test("a build that could not run is no reason for a draft, nor said to have found anything", async () => {
  const app = await building();
  await app.press("Build it");
  await app.ends("build", stopped("held-open", "it is probably open in Word"), 2);
  expect(screen.getByText(/^There is no paper from this build/)).toBeVisible();
  expect(listed("Why there is none")).toEqual(["it is probably open in Word"]);
  expect(screen.queryByRole("button", { name: "Build a draft all the same" })).toBeNull();
  expect(screen.queryByText(/^The engine found something that must be fixed now/)).toBeNull();
});

test("a project that cannot be read is said so, and nothing is said of its checks", async () => {
  const app = await building();
  await app.press("Build it");
  const json = { ...stopped("project", "paper.yaml cannot be read"), stage: null };
  await app.ends("build", json, 2, "manuscript-guard: paper.yaml cannot be read\n");
  expect(listed("Why there is none")).toEqual(["paper.yaml cannot be read"]);
  expect(screen.queryByRole("heading", { name: "What it found" })).toBeNull();
  expect(screen.getByText("What it printed").closest("details")).not.toHaveAttribute("open");
});

test("what the app cannot read is said, with what was printed in view", async () => {
  const app = await building();
  await app.press("Build it");
  await app.ends("build", { ok: true }, 0, "built something\n");
  expect(screen.getByText(/^The build ended, and the app cannot read/)).toBeVisible();
  expect(screen.getByText(/built something/)).toBeVisible();
  expect(screen.queryByText(/^The paper is built/)).toBeNull();
});

test.each([
  ["held", held(WORD, "names-author", "do not send", { kept: null, findings: [FINDING] }), 1],
  ["stopped", { ...stopped("latex", "LaTeX stopped"), kept: null, findings: [FINDING] }, 2],
])("of one that was %s and cannot be read whole, no part is shown", async (_, json, exit) => {
  const app = await building();
  await app.press("Build it");
  await app.ends("build", json, exit, "the engine's own words\n");
  expect(screen.getByText(/^The build ended, and the app cannot read/)).toBeVisible();
  expect(screen.queryByRole("heading", { name: "What it found" })).toBeNull();
  expect(screen.queryByText(FINDING.message)).toBeNull();
  // It is what says how the build went.
  expect(screen.getByText(/the engine's own words/).closest("details")).toBeNull();
});

test.each([
  ["that LaTeX stopped", stopped("latex", "! Undefined control sequence."), 1],
  ["read otherwise than the checks did", stopped("misread", "pandoc reads it otherwise"), 1],
  ["not to be sent", held(WORD, "names-author", "The document names an author."), 1],
])("a paper %s is not said to need nothing", async (_, json, exit) => {
  const app = await building();
  await app.press("Build it");
  await app.ends("build", json, exit);
  expect(screen.queryByText(/^The engine found nothing that must be fixed now/)).toBeNull();
  expect(screen.getByText(/^Nothing listed below must be fixed now\. Why/)).toBeVisible();
});

test("the page says what a build may fetch from the web, and asks before one with live citations", async () => {
  const app = await building();
  expect(screen.getByText("It fetches an image that is named by a web address.")).toHaveAttribute(
    ...["data-from", "engine"],
  );
  expect(screen.queryByText("It downloads a filter from GitHub.")).toBeNull();
  await app.user.click(
    screen.getByRole("switch", { name: /^Keep the citations linked to Zotero/ }),
  );
  await app.press("Build it");
  const question = await screen.findByRole("alertdialog");
  expect(question).toHaveTextContent(/It downloads a filter from GitHub\./);
  expect(question).toHaveTextContent(/It fetches an image/);
  const before = app.runs().length;
  await app.press("Not now");
  expect(app.runs()).toHaveLength(before);
  await app.press("Build it");
  await app.press("Yes, build it");
  await waitFor(() => expect(app.runs()).toHaveLength(before + 1));
  expect(app.runs().at(-1)?.params).toMatchObject({ command: "build" });
  expect(app.runs().at(-1)?.params.values).toEqual({ json: true });
  await app.ends("build", REFUSED, 1);
  // The draft keeps them.
  await app.press("Build a draft all the same");
  await app.press("Yes, build it");
  await waitFor(() => expect(app.runs()).toHaveLength(before + 2));
  expect(app.runs().at(-1)?.params.values).toEqual({ json: true, skip_checks: true });
});

test("without Zotero the paper can be built with its citations as plain text", async () => {
  const app = await building();
  await app.user.click(
    screen.getByRole("switch", { name: /^Keep the citations linked to Zotero/ }),
  );
  await app.press("Build it");
  await app.press("Yes, build it");
  await app.ends("build", NO_ZOTERO, 2);
  expect(listed("Why there is none")).toEqual(["Zotero is not running."]);
  await app.press("Build it with the citations as plain text");
  // That sends nothing for Zotero, so nothing more is asked.
  expect(app.runs().at(-1)?.params.values).toEqual({ json: true, offline: true });
});

test("what would work in one case alone is said with that case, in the engine's words", async () => {
  const app = await building();
  await app.press("Build it");
  await app.ends("build", PERHAPS_ZOTERO, 2);
  expect(screen.getByText(/^If Zotero is not running, `--offline`/)).toHaveAttribute(
    ...["data-from", "engine"],
  );
  expect(screen.queryByText(/can make the paper/)).toBeNull();
  expect(
    screen.getByRole("button", { name: "Build it with the citations as plain text" }),
  ).toBeVisible();
});

test("nothing is said of the citations of a paper that was not made, nor of sending it", async () => {
  const app = await building();
  await app.press("Build it");
  const why = "a PDF holds no Zotero fields: LaTeX prints its citations as text";
  const before_sending = [{ code: "repository-public", says: "Make the repository public." }];
  const json = { ...stopped("held-open", "it is probably open"), mode_why: why, before_sending };
  await app.ends("build", json, 2);
  expect(screen.queryByText(/^The citations are plain text/)).toBeNull();
  expect(screen.queryByRole("list", { name: "Before you send it" })).toBeNull();
});

test("why the citations are plain text though links were asked for is said, and what to do first", async () => {
  const app = await building();
  await app.press("Build it");
  const why = "A work is cited by its DOI, which Zotero does not know.";
  const before_sending = [{ code: "refresh-in-word", says: "Refresh them in Word." }];
  await app.ends("build", said(WORD, { mode_why: why, before_sending }));
  expect(screen.getByText(why)).toHaveAttribute("data-from", "engine");
  expect(listed("Before you send it")).toEqual(["Refresh them in Word."]);
});

test("a Word file that was changed is copied, and its edits can be brought into the project", async () => {
  const app = await building();
  expect(screen.getByText(/first copies a Word file that was changed/)).toBeVisible();
  // No warning is left that what was changed is lost.
  expect(screen.queryByText(/is lost/)).toBeNull();
  await app.press("Build it");
  const folder = `${ROOT}\\build`;
  const one = kept(folder, { force: true });
  const other = kept(folder, {
    ...{ copy: `${folder}\\a box.edited-2026-12-26.docx`, importable: false },
    says: "kept a box: carry over by hand what was changed in it",
  });
  await app.ends("build", said(WORD, { kept: [one, other] }));
  const copies = screen.getByRole("list", { name: "Copies of what was changed" });
  expect(within(copies).getByText(one.says)).toHaveAttribute("data-from", "engine");
  expect(within(copies).getByText(other.says)).toBeVisible();
  await app.press("Open manuscript.edited-2026-12-26.docx");
  expect(app.documents.open).toHaveBeenCalledExactlyOnceWith(one.copy);
  await app.press("Show a box.edited-2026-12-26.docx in its folder");
  expect(app.documents.show).toHaveBeenCalledExactlyOnceWith(other.copy);
  // The tool reads the first alone. It shows the edits, and writes none before the person says so.
  await app.press("Open the tool import");
  expect(heading()).toHaveTextContent("import");
  expect(screen.getByLabelText(/^document/)).toHaveValue(one.copy);
  expect(screen.getByRole("switch", { name: /--force/ })).toBeChecked();
  expect(screen.getByRole("switch", { name: /--apply/ })).not.toBeChecked();
});

test("a draft is built as the paper that was refused, though the page was left meanwhile", async () => {
  const app = await building();
  await app.user.click(
    screen.getByRole("switch", { name: /^Keep the citations linked to Zotero/ }),
  );
  await app.press("Build it");
  await app.press("Yes, build it");
  await app.ends("build", REFUSED, 1);
  await app.press("Back to the project");
  await app.press("Build the paper");
  const before = app.runs().length;
  await app.press("Build a draft all the same");
  await app.press("Yes, build it");
  await waitFor(() => expect(app.runs()).toHaveLength(before + 1));
  expect(app.runs().at(-1)?.params.values).toEqual({ json: true, skip_checks: true });
});

test("the step a build is at is said in words", async () => {
  const app = await building();
  await app.press("Build it");
  for (const [step, words] of [
    ["check", "Checking the project"],
    ["write", "Writing the paper"],
    ["supplement", "Writing the supplementary material"],
    ["look-over", "Looking over what was made"],
  ] as const) {
    await app.reaches(step);
    expect(screen.getByText(words)).toBeVisible();
  }
  await app.reaches("a step of a later engine");
  expect(screen.getByText("a step of a later engine")).toHaveAttribute("data-from", "engine");
});

test("a build that is stopped as it writes may have left a document half made", async () => {
  const app = await building();
  await app.press("Build it");
  await app.reaches("write");
  await app.prints("kept build/manuscript.edited-2026-12-26.docx\n");
  await app.press("Stop");
  expect(app.cancelled()).toEqual([app.last()]);
  await app.fails(-32800, "it was ended");
  expect(await screen.findByText(/^You stopped it/)).toBeVisible();
  expect(screen.getByText(/^The build did not finish/)).toBeVisible();
  // A copy it had made is named there alone.
  expect(screen.getByText(/^kept build/)).toBeVisible();
  expect(screen.queryByRole("list", { name: "What was built" })).toBeNull();
});

test.each([
  ["stopped as it checks", "check", -32800, /^You stopped it/, false],
  ["ended at its limit as it writes", "write", -32002, /^It ran past its time/, true],
  ["never begun", null, -32602, /^The engine did not run it/, false],
])("a build that is %s is said so", async (_, step, code, words, unfinished) => {
  const app = await building();
  await app.press("Build it");
  if (step) await app.reaches(step);
  await app.fails(code, "it was ended");
  expect(await screen.findByText(words)).toBeInTheDocument();
  expect(screen.queryAllByText(/^The build did not finish/)).toHaveLength(unfinished ? 1 : 0);
});

test("a document that cannot be opened is said, with what Windows said", async () => {
  const app = await building();
  await app.press("Build it");
  await app.ends("build", said(WORD));
  app.documents.open.mockRejectedValueOnce({ code: "not-opened", quoted: "no program opens it" });
  await app.press("Open manuscript.docx");
  expect(await screen.findByText(/^Windows could not open it/)).toBeInTheDocument();
  expect(screen.getByText("no program opens it")).toHaveAttribute("data-from", "outside");
  await app.press("Open manuscript.docx");
  expect(screen.queryByText("no program opens it")).toBeNull();
});

test("the page left and come back to shows the same build, and another project shows none of it", async () => {
  const app = await building();
  await app.press("Build it");
  await app.press("Back to the project");
  await app.press("Build the paper");
  expect(screen.getByRole("button", { name: "Stop" })).toBeInTheDocument();
  await app.press("Your project");
  await app.press("Open another project");
  const field = screen.getByLabelText(/^The project’s folder/);
  await app.user.clear(field);
  await app.user.type(field, "C:\\papers\\two");
  await app.press("Open the project");
  // Until the engine is free the other project is not read, and there is nothing of it to build.
  expect(heading()).toHaveTextContent("Your project");
  expect(screen.queryByRole("button", { name: "Build the paper" })).toBeNull();
  await app.ends("build", said(WORD));
  await app.ends("next", next("C:\\papers\\two"));
  await app.ends("check", FOUND);
  await app.press("Build the paper");
  expect(screen.queryByText(/^The paper is built/)).toBeNull();
  expect(screen.queryByRole("button", { name: "Open manuscript.docx" })).toBeNull();
});

test("an engine that cannot build has no page for it", async () => {
  await ready({ ...CAPABLE, commands: CAPABLE.commands.filter(({ name }) => name !== "build") });
  expect(screen.queryByRole("button", { name: "Build the paper" })).toBeNull();
});

test("the page can be read by everyone, and every word of it is translated", async () => {
  const app = await building();
  await app.press("Build it");
  const all = {
    built: [
      ...["manuscript", "supplement", "box", "annotated", "marked-up", "latex-source"],
      ...["code-links", "checker-page"],
    ].map((kind) => file(`${ROOT}\\build\\${kind}.docx`, kind, false)),
    kept: [kept(`${ROOT}\\build`)],
    before_sending: [{ code: "refresh-in-word", says: "Refresh them in Word." }],
    mode_why: "A work is cited by its DOI.",
  };
  await app.ends("build", held(WORD, "unchecked", "1 check(s) were failing", all));
  const { violations } = await axe.run(app.view.container);
  expect(violations).toEqual([]);
  await act(() => i18n.changeLanguage(INVENTED));
  expect(notTranslated(app.view.container)).toEqual([]);
});
