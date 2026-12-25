import "vscode-jsonrpc/node";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, expect, test, vi } from "vitest";
import { App } from "../../src/App.tsx";
import { Audit } from "../../src/audit/audit.ts";
import { Builds } from "../../src/build/build.ts";
import { Desk } from "../../src/commands/desk.ts";
import { Session } from "../../src/engine/session.ts";
import { i18n } from "../../src/i18n/index.ts";
import { Panel } from "../../src/panel/panel.ts";
import { Project } from "../../src/project/project.ts";
import { Recent } from "../../src/project/recent.ts";
import { Turns } from "../../src/project/turns.ts";
import { Providers } from "../../src/settings/providers.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import { StandInKeys } from "../support/keys.ts";
import { command, DOCUMENT, FILES, KEPT, StandInShell, WATCHER } from "../support/shell.ts";

const ROOT = "C:\\papers\\論文";
const WORD = `${ROOT}\\build\\manuscript.docx`;
const DRAFT = `${ROOT}\\build\\manuscript.UNCHECKED.docx`;
const CAPABLE = {
  ...DOCUMENT,
  commands: [
    ...DOCUMENT.commands,
    command("next", "say what to do now"),
    command("build", "produce the .docx"),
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
const REFUSED = "\n1 failing; not building. Use --skip-checks to override.\n";
const FOUND = { ok: true, stage: "design", findings: [] };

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
      audit={new Audit(new Desk(turns), FILES)}
      project={project}
      builds={new Builds(new Desk(turns), documents, project)}
      recent={new Recent(KEPT)}
      drops={() => {}}
      choose={{ file: async () => null, folder: async () => ROOT, newFile: async () => null }}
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
  const last = () => (runs().at(-1) as { id: number }).id;
  const prints = (text: string) =>
    says({ method: "job/output", params: { id: last(), stream: "stdout", text } });
  const ends = async (name: string, json: unknown, exit = 0, printed = "") => {
    await waitFor(() => expect(runs().at(-1)?.params.command).toBe(name));
    if (printed !== "") await prints(printed);
    await says({ id: last(), result: { exit, line: [name], json } });
  };
  const fails = (code: number, message: string) => says({ id: last(), error: { code, message } });
  await press("Open a project");
  await user.type(screen.getByLabelText(/^The project’s folder/), ROOT);
  await press("Open the project");
  await ends("next", next());
  await ends("check", FOUND);
  return { view, user, press, runs, prints, ends, fails, documents };
}

/** The same, with the page that builds open. */
async function building() {
  const app = await ready();
  await app.press("Build the paper");
  return app;
}

const heading = () => screen.getByRole("heading", { level: 1 });
const built = (path: string) => `built ${path} (offline)\n`;

afterEach(() => i18n.changeLanguage("en"));

test("a paper is built with its citations as plain text, and what was built can be opened", async () => {
  const app = await building();
  expect(heading()).toHaveTextContent("Build the paper");
  expect(heading()).toHaveFocus();
  expect(screen.getByText(ROOT)).toHaveAttribute("data-from", "person");
  await app.press("Build it");
  expect(app.runs().at(-1)?.params).toEqual({
    ...{ command: "build", folder: ROOT, values: { offline: true } },
  });
  await app.ends("build", null, 0, built(WORD));
  // Whether it can be sent is the engine's to say, and not the page's.
  expect(screen.getByText(/^The paper is built\. Before you send it/)).toBeInTheDocument();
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

test("a paper whose checks fail is not built, and a draft of it can be", async () => {
  const app = await building();
  await app.press("Build it");
  await app.ends("build", null, 1, `a number is bound to nothing\n${REFUSED}`);
  expect(screen.getByText(/^The paper was not built/)).toBeInTheDocument();
  expect(screen.getByText(/a number is bound to nothing/)).toHaveAttribute("data-from", "engine");
  await app.press("Build a draft all the same");
  expect(screen.getByRole("button", { name: "Build it" })).toHaveFocus();
  expect(app.runs().at(-1)?.params.values).toEqual({ offline: true, skip_checks: true });
  await app.ends("build", null, 0, `${built(DRAFT)}1 check(s) were failing\n`);
  expect(screen.getByText(/^The draft is built/)).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Open manuscript.UNCHECKED.docx" }),
  ).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Build a draft all the same" })).toBeNull();
});

test("a document the engine says not to send is shown with that", async () => {
  const app = await building();
  await app.press("Build it");
  await app.ends("build", null, 1, `${built(WORD)}The document names an author: do not send it.\n`);
  expect(screen.getByText(/^A document is built, and the engine found/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Open manuscript.docx" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Build a draft all the same" })).toBeNull();
});

test("a build that could not run is no reason for a draft", async () => {
  const app = await building();
  await app.press("Build it");
  await app.ends("build", null, 2, "it is probably open in Word or another program\n");
  expect(screen.getByText(/^The paper was not built/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Build a draft all the same" })).toBeNull();
});

test("live citations are built once the person has said yes, and the draft keeps them", async () => {
  const app = await building();
  await app.user.click(
    screen.getByRole("switch", { name: /^Keep the citations linked to Zotero/ }),
  );
  await app.press("Build it");
  const question = await screen.findByRole("alertdialog");
  expect(question).toHaveTextContent(/GitHub/);
  const before = app.runs().length;
  await app.press("Not now");
  expect(app.runs()).toHaveLength(before);
  await app.press("Build it");
  await app.press("Yes, build it");
  await waitFor(() => expect(app.runs()).toHaveLength(before + 1));
  expect(app.runs().at(-1)?.params).toMatchObject({ command: "build", values: {} });
  expect(app.runs().at(-1)?.params.values).not.toHaveProperty("offline");
  await app.ends("build", null, 1, REFUSED);
  await app.press("Build a draft all the same");
  await app.press("Yes, build it");
  await waitFor(() => expect(app.runs()).toHaveLength(before + 2));
  expect(app.runs().at(-1)?.params.values).toEqual({ skip_checks: true });
});

test("a draft is built as the paper that was refused, though the page was left meanwhile", async () => {
  const app = await building();
  await app.user.click(
    screen.getByRole("switch", { name: /^Keep the citations linked to Zotero/ }),
  );
  await app.press("Build it");
  await app.press("Yes, build it");
  await app.ends("build", null, 1, REFUSED);
  // The checks are read on the project's page.
  await app.press("Back to the project");
  await app.press("Build the paper");
  const before = app.runs().length;
  await app.press("Build a draft all the same");
  await app.press("Yes, build it");
  await waitFor(() => expect(app.runs()).toHaveLength(before + 1));
  expect(app.runs().at(-1)?.params.values).toEqual({ skip_checks: true });
});

test.each([
  ["stopped, with a document it named", -32800, /^You stopped it/, built(WORD)],
  // It writes one before it names it.
  ["stopped, with none named yet", -32800, /^You stopped it/, "a warning of its own\n"],
  ["ended at its limit, with one it named", -32002, /^It ran past its time/, built(WORD)],
  ["ended at its limit, with none yet", -32002, /^It ran past its time/, "a warning of its own\n"],
])("what a build that did not finish wrote is not offered, %s", async (_, code, said, printed) => {
  const app = await building();
  await app.press("Build it");
  await app.prints(printed);
  await app.fails(code, "it was ended");
  expect(await screen.findByText(said)).toBeInTheDocument();
  expect(screen.getByText(/^The build did not finish/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Open manuscript.docx" })).toBeNull();
});

test("a build that never began is not said to have replaced anything", async () => {
  const app = await building();
  await app.press("Build it");
  await app.fails(-32602, "the folder is not a folder");
  expect(await screen.findByText(/^The engine did not run it/)).toBeInTheDocument();
  expect(screen.queryByText(/^The build did not finish/)).toBeNull();
});

test("the page says what a build replaces, before it is made and after", async () => {
  const app = await building();
  expect(
    screen.getByText(/^Each build replaces the documents of the one before, or removes them/),
  ).toBeVisible();
  await app.press("Build it");
  await app.ends("build", null, 0, built(WORD));
  expect(
    screen.getByText(/^The next build replaces what is listed here, or removes it/),
  ).toBeVisible();
});

test("a document that cannot be opened is said, with what Windows said", async () => {
  const app = await building();
  await app.press("Build it");
  await app.ends("build", null, 0, built(WORD));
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
  await app.ends("build", null, 0, built(WORD));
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
  await app.ends("build", null, 0, built(WORD));
  const { violations } = await axe.run(app.view.container);
  expect(violations).toEqual([]);
  await act(() => i18n.changeLanguage(INVENTED));
  expect(notTranslated(app.view.container)).toEqual([]);
});
