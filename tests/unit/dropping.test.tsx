import "vscode-jsonrpc/node";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, assert, expect, test, vi } from "vitest";
import { App } from "../../src/App.tsx";
import { Audit } from "../../src/audit/audit.ts";
import { CoAuthors } from "../../src/co-authors/co-authors.ts";
import { Desk } from "../../src/commands/desk.ts";
import type { Drag } from "../../src/dropped/landing.ts";
import { Session } from "../../src/engine/session.ts";
import { i18n } from "../../src/i18n/index.ts";
import { Panel } from "../../src/panel/panel.ts";
import { Project } from "../../src/project/project.ts";
import { Recent } from "../../src/project/recent.ts";
import { Turns } from "../../src/project/turns.ts";
import { Providers } from "../../src/settings/providers.ts";
import { noAssistant } from "../support/assistant.ts";
import { COMPARE } from "../support/audit-page.tsx";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import { StandInKeys } from "../support/keys.ts";
import { StandInStore } from "../support/letters.ts";
import { panelOf } from "../support/panel-answers.ts";
import {
  AI_USES,
  BUILDS,
  CO_AUTHORS,
  command,
  DOCUMENT,
  FILES,
  noWriting,
  ROUNDS,
  StandInShell,
  WATCHER,
} from "../support/shell.ts";

const list = (name: string) => ({
  type: "array",
  items: { type: "string", "x-kind": "path" },
  "x-kind": "path",
  "x-argv": { option: `--${name}` },
});
const AUDIT = {
  ...command("audit", "read a paper"),
  arguments: {
    type: "object",
    properties: {
      paper: { ...list("paper"), "x-argv": { position: 0 } },
      against: list("against"),
      lookup: { type: "boolean", default: false, "x-argv": { option: "--lookup", sets: true } },
      design: { type: "string", enum: ["trial"], "x-argv": { option: "--design" } },
      cited: { type: "string", "x-kind": "path", "x-argv": { option: "--cited" } },
    },
    additionalProperties: false,
    required: [],
  },
};
const CAPABLE = {
  ...DOCUMENT,
  commands: [command("check", "run every gate"), AUDIT, command("next", "say what to do")],
};
const COMPARES = { ...CAPABLE, commands: [...CAPABLE.commands, COMPARE] };
const next = (root: string, kind = "project") => ({
  schema: "manuscript-guard/next/2",
  root,
  project: { kind, error: null },
  stage: { current: "design", description: null },
  notes: [],
  actions: [],
});
const words = (key: string) => i18n.t(key as "name");

/** The app with its engine ready, projects opened before, and a window things are dropped on. */
async function ready({
  projects = [] as string[],
  document = CAPABLE as unknown,
  coAuthors = CO_AUTHORS,
} = {}) {
  const shell = new StandInShell();
  shell.document = document;
  const session = new Session(shell);
  const turns = new Turns(session);
  let tell: (drag: Drag) => void = () => {};
  const disk = { projects: projects as readonly string[] };
  const kept = {
    read: async () => [...disk.projects],
    write: vi.fn(async (now: readonly string[]) => {
      disk.projects = now;
    }),
  };
  const nothing = async () => null;
  const providers = new Providers(session, new StandInKeys());
  const view = render(
    <App
      session={session}
      desk={new Desk(turns)}
      audit={new Audit(new Desk(turns), FILES)}
      project={new Project(turns, WATCHER)}
      builds={BUILDS}
      aiUses={AI_USES}
      coAuthors={coAuthors}
      rounds={ROUNDS}
      writing={noWriting()}
      assistant={noAssistant()}
      recent={new Recent(kept)}
      drops={(on) => {
        tell = on;
      }}
      choose={{ file: nothing, folder: nothing, newFile: nothing }}
      providers={providers}
      panel={new Panel(turns, providers, new StandInStore())}
    />,
  );
  await screen.findByRole("heading", { name: words("ready.title") });
  const user = userEvent.setup();
  const press = async (name: string | RegExp) =>
    user.click(await screen.findByRole("button", { name }));
  const goTo = async (name: string) =>
    user.click(within(screen.getByRole("navigation")).getByRole("button", { name }));
  const runs = () =>
    shell.latest.sent.map((one) => JSON.parse(one)).filter(({ method }) => method === "run");
  const ends = async (name: string, json: unknown) => {
    await waitFor(() => expect(runs().at(-1)?.params.command).toBe(name));
    const result = { exit: 0, line: [name], json };
    const text = JSON.stringify({ jsonrpc: "2.0", id: runs().at(-1)?.id, result });
    await act(async () => shell.latest.say({ kind: "message", text }));
  };
  const drags = (drag: Drag) => act(async () => tell(drag));
  const drops = (...paths: string[]) =>
    drags({
      kind: "dropped",
      things: paths.map((path) => ({ path, folder: !/\.\w+$/.test(path) })),
    });
  return { view, user, press, goTo, runs, ends, drags, drops, kept };
}

const paper = () => screen.getByLabelText(new RegExp(`^${words("audit.paper")}`));
const outputs = () => screen.getByLabelText(new RegExp(`^${words("audit.against")}`));
const whose = (one: "mine" | "theirs") =>
  screen.getByRole("radio", { name: new RegExp(`^${words(`audit.whose.${one}`)}`) });
const title = () => screen.getByRole("heading", { level: 1 });

afterEach(() => i18n.changeLanguage("en"));

test("a project opened before is opened again from the first page, and can be taken off", async () => {
  const app = await ready({ projects: ["C:\\papers\\論文", "D:\\two"] });
  const recent = screen.getByRole("list", { name: "Projects you opened" });
  expect(within(recent).getAllByRole("listitem")).toHaveLength(2);
  expect(within(recent).getByText("C:\\papers\\論文")).toHaveAttribute("data-from", "person");
  await app.press(/^two/);
  expect(title()).toHaveTextContent("Your project");
  expect(title()).toHaveFocus();
  await waitFor(() => expect(app.runs()).toHaveLength(1));
  expect(app.runs()[0].params).toMatchObject({ command: "next", folder: "D:\\two" });
  await app.ends("next", next("D:\\two"));
  await app.ends("check", { ok: true, findings: [] });
  expect(app.kept.write).toHaveBeenLastCalledWith(["D:\\two", "C:\\papers\\論文"]);
  // It is on the page where a project is opened as well.
  await app.press("Open another project");
  await app.press("Take off the list: D:\\two");
  expect(app.kept.write).toHaveBeenLastCalledWith(["C:\\papers\\論文"]);
  expect(screen.queryByRole("button", { name: /^two/ })).toBeNull();
  expect(title()).toHaveFocus();
});

test("with no project opened before there is no list, and what went wrong with it is said", async () => {
  const app = await ready();
  expect(screen.queryByText("Projects you opened")).toBeNull();
  app.kept.write.mockRejectedValue({ code: "not-kept", quoted: "the disk is full" });
  await app.drops("C:\\papers\\one");
  await app.ends("next", next("C:\\papers\\one"));
  await app.goTo("Start");
  expect(screen.getByText("the disk is full")).toHaveAttribute("data-from", "outside");
  expect(screen.getByRole("list", { name: "Projects you opened" })).toBeInTheDocument();
});

test("an engine that has no page for a project offers none that was opened", async () => {
  await ready({ projects: ["C:\\one"], document: DOCUMENT });
  expect(screen.queryByText("Projects you opened")).toBeNull();
});

test("a folder dropped on the window is opened, in the place of the project that was", async () => {
  const app = await ready();
  await app.drops("C:\\papers\\one");
  expect(title()).toHaveTextContent("Your project");
  await app.ends("next", next("C:\\papers\\one"));
  await app.ends("check", { ok: true, findings: [] });
  await app.drops("C:\\papers\\two");
  await waitFor(() => expect(app.runs().at(-1)?.params.folder).toBe("C:\\papers\\two"));
  expect(screen.queryByText("C:\\papers\\one")).toBeNull();
});

test("a paper dropped on the window is put in the form of an audit, which waits for the person", async () => {
  const app = await ready();
  await app.drops("C:\\papers\\論文.docx", "C:\\papers\\results");
  expect(title()).toHaveTextContent("Audit a paper");
  expect(title()).toHaveFocus();
  expect(paper()).toHaveValue("C:\\papers\\論文.docx");
  expect(outputs()).toHaveValue("C:\\papers\\results");
  expect(app.runs()).toHaveLength(0);
});

test("on the audit's page what is no paper is added to the results, once", async () => {
  const app = await ready();
  await app.goTo("Audit a paper");
  await app.drops("C:\\papers\\t.csv");
  await app.drops("C:\\papers\\results", "c:\\papers\\T.csv");
  expect(outputs()).toHaveValue("C:\\papers\\t.csv\nC:\\papers\\results");
  // The paper comes after its results. Another paper has others.
  await app.drops("C:\\papers\\one.docx");
  expect(outputs()).toHaveValue("C:\\papers\\t.csv\nC:\\papers\\results");
  await app.drops("C:\\papers\\two.docx");
  expect(paper()).toHaveValue("C:\\papers\\two.docx");
  expect(outputs()).toHaveValue("");
});

test("whose paper it is, is asked again of another paper, and not of what goes with it", async () => {
  const app = await ready();
  await app.goTo("Audit a paper");
  await app.user.click(whose("theirs"));
  await app.drops("C:\\papers\\one.docx");
  await app.user.click(screen.getByLabelText(new RegExp(`^${words("audit.cited")}`)));
  await app.user.click(
    screen.getByRole("radio", { name: new RegExp(`^${words("audit.kind.trial")}`) }),
  );
  await app.drops("C:\\papers\\t.csv");
  expect(whose("theirs")).toBeChecked();
  await app.drops("C:\\papers\\two.docx");
  for (const one of ["mine", "theirs"] as const) expect(whose(one)).not.toBeChecked();
  await app.user.click(whose("theirs"));
  // Nor is what was said of the paper before said of this one.
  expect(screen.getByLabelText(new RegExp(`^${words("audit.cited")}`))).not.toBeChecked();
  expect(
    screen.getByRole("radio", { name: new RegExp(`^${words("audit.kind.neither")}`) }),
  ).toBeChecked();
});

test("so it is where the field was emptied before the other one was dropped", async () => {
  const app = await ready();
  await app.drops("C:\\papers\\mine.docx");
  await app.user.click(whose("mine"));
  await app.user.clear(paper());
  await app.drops("C:\\reviews\\theirs.docx");
  expect(paper()).toHaveValue("C:\\reviews\\theirs.docx");
  for (const one of ["mine", "theirs"] as const) expect(whose(one)).not.toBeChecked();
  // Said before any paper is named, it is of the one that is dropped first.
  await app.user.clear(paper());
  await app.user.click(whose("mine"));
  await app.drops("C:\\papers\\first.docx");
  expect(whose("mine")).toBeChecked();
  await app.drops("C:\\papers\\second.docx");
  expect(whose("mine")).not.toBeChecked();
});

test("on the form of a revised version a paper is that version, and nothing else is guessed", async () => {
  const app = await ready({ document: COMPARES });
  await app.goTo("Audit a paper");
  await app.user.click(whose("theirs"));
  const again = () =>
    screen.getByRole("radio", { name: new RegExp(`^${words("audit.version.again")}`) });
  await app.user.click(again());
  const revised = () => screen.getByLabelText(new RegExp(`^${words("audit.again.new")}`));
  await app.drags({ kind: "over" });
  expect(screen.getByText(words("drop.again_says"))).toBeInTheDocument();
  await app.drops("C:\\reviews\\v2.md");
  expect(revised()).toHaveValue("C:\\reviews\\v2.md");
  await app.drops("C:\\reviews\\v3.docx");
  expect(revised()).toHaveValue("C:\\reviews\\v3.docx");
  expect(again()).toBeChecked();
  // Which of two is the letter is the person's to say, and a comparison takes no results.
  for (const those of [["C:\\v4.docx", "C:\\letter.docx"], ["C:\\t.csv"], ["C:\\results"]]) {
    await app.drops(...those);
    expect(screen.getByRole("alert")).toHaveTextContent(words("drop.again_nothing"));
    expect(revised()).toHaveValue("C:\\reviews\\v3.docx");
  }
  // Dropped anywhere else, a paper is one to audit: whose it is, is asked. So it is of the same one,
  // or the results beside it would go where nobody sees them.
  await app.goTo("Start");
  await app.drops("C:\\reviews\\v3.docx", "C:\\reviews\\results");
  expect(outputs()).toHaveValue("C:\\reviews\\results");
  for (const one of ["mine", "theirs"] as const) expect(whose(one)).not.toBeChecked();
  await app.user.click(whose("theirs"));
  await app.user.click(again());
  await app.goTo("Start");
  await app.drops("C:\\papers\\mine.docx");
  expect(paper()).toHaveValue("C:\\papers\\mine.docx");
  for (const one of ["mine", "theirs"] as const) expect(whose(one)).not.toBeChecked();
});

test("so it is where no version was named on that form", async () => {
  const app = await ready({ document: COMPARES });
  await app.goTo("Audit a paper");
  await app.user.click(whose("theirs"));
  await app.user.click(
    screen.getByRole("radio", { name: new RegExp(`^${words("audit.version.again")}`) }),
  );
  await app.goTo("Start");
  await app.drops("C:\\papers\\mine.docx");
  expect(paper()).toHaveValue("C:\\papers\\mine.docx");
  for (const one of ["mine", "theirs"] as const) expect(whose(one)).not.toBeChecked();
});

/** A comparison filled in for paper A, with the authors' letter and the person's comments. */
async function comparing() {
  const app = await ready({ document: COMPARES });
  const field = (name: string) =>
    screen.getByLabelText(new RegExp(`^${words(`audit.again.${name}`)}`));
  const again = async () => {
    await app.user.click(whose("theirs"));
    await app.user.click(
      screen.getByRole("radio", { name: new RegExp(`^${words("audit.version.again")}`) }),
    );
  };
  await app.goTo("Audit a paper");
  await app.user.click(whose("theirs"));
  await app.user.click(
    screen.getByRole("radio", { name: new RegExp(`^${words("audit.kind.trial")}`) }),
  );
  await again();
  for (const [name, path] of Object.entries({
    ...{ new: "C:/reviews/A-v2.docx", old: "C:/reviews/A-v1.docx" },
    ...{ response: "C:/reviews/A-letter.docx", comments: "C:/reviews/A-mine.docx" },
  })) {
    await app.user.click(field(name));
    await app.user.paste(path);
  }
  return { ...app, field, again };
}
const OF_A = ["old", "response", "comments"] as const;

test("the version before, the letter and the comments of one paper do not go with another", async () => {
  const app = await comparing();
  await app.goTo("Start");
  await app.drops("C:\\reviews\\B.docx");
  await app.user.click(whose("theirs"));
  // Nor does the kind of study that was said of the first.
  expect(
    screen.getByRole("radio", { name: new RegExp(`^${words("audit.kind.neither")}`) }),
  ).toBeChecked();
  await app.again();
  expect(app.field("new")).toHaveValue("C:\\reviews\\B.docx");
  for (const name of OF_A) expect(app.field(name), name).toHaveValue("");
});

test("nor do they where the other one is typed in the form of an audit", async () => {
  const app = await comparing();
  await app.user.click(
    screen.getByRole("radio", { name: new RegExp(`^${words("audit.version.first")}`) }),
  );
  await app.user.clear(paper());
  await app.user.click(paper());
  await app.user.paste("C:/reviews/B.docx");
  await app.again();
  expect(app.field("new")).toHaveValue("C:/reviews/B.docx");
  for (const name of OF_A) expect(app.field(name), name).toHaveValue("");
});

test("they stay with their own paper, whichever form it is dropped or looked at in", async () => {
  const app = await comparing();
  await app.goTo("Start");
  await app.drops("C:\\reviews\\A-v2.docx");
  await app.again();
  for (const name of OF_A) expect(app.field(name), name).not.toHaveValue("");
  await app.user.click(
    screen.getByRole("radio", { name: new RegExp(`^${words("audit.version.first")}`) }),
  );
  await app.again();
  for (const name of OF_A) expect(app.field(name), name).not.toHaveValue("");
});

test("a Markdown file beside a paper is where its numbers come from, and nothing is lost", async () => {
  const app = await ready();
  await app.goTo("Audit a paper");
  await app.drops("C:\\papers\\paper.docx");
  await app.drops("C:\\papers\\t.csv");
  await app.drops("C:\\papers\\tables.md");
  expect(paper()).toHaveValue("C:\\papers\\paper.docx");
  expect(outputs()).toHaveValue("C:\\papers\\t.csv\nC:\\papers\\tables.md");
});

test("a paper is never where its own numbers come from", async () => {
  const app = await ready();
  await app.goTo("Audit a paper");
  await app.drops("C:\\papers\\paper.docx");
  await app.drops("C:\\papers\\one.md", "C:\\papers\\t.csv");
  expect(outputs()).toHaveValue("C:\\papers\\one.md\nC:\\papers\\t.csv");
  // It was meant as the paper.
  await app.user.clear(paper());
  await app.drops("C:\\papers\\one.md");
  expect(paper()).toHaveValue("C:\\papers\\one.md");
  expect(outputs()).toHaveValue("C:\\papers\\t.csv");
  await app.drops("c:\\papers\\ONE.md");
  expect(outputs()).toHaveValue("C:\\papers\\t.csv");
  // Nor is what goes with it.
  await app.user.type(paper(), "{Enter}C:\\papers\\supplement.md");
  await app.drops("C:\\papers\\supplement.md");
  expect(paper()).toHaveValue("C:\\papers\\one.md\nC:\\papers\\supplement.md");
  expect(outputs()).toHaveValue("C:\\papers\\t.csv");
});

test("while files are held over the window it says what can be dropped there", async () => {
  const app = await ready();
  await app.drags({ kind: "over" });
  expect(within(screen.getByRole("main")).getByText(words("drop.says"))).toBeInTheDocument();
  await app.drags({ kind: "left" });
  expect(screen.queryByText(words("drop.says"))).toBeNull();
  await app.goTo("Audit a paper");
  await app.drags({ kind: "over" });
  expect(screen.getByText(words("drop.audit_says"))).toBeInTheDocument();
  await app.drops("C:\\papers\\one.docx");
  expect(screen.queryByText(words("drop.audit_says"))).toBeNull();
});

test("what the app can do nothing with is said, until the person goes on", async () => {
  const app = await ready();
  await app.drops("C:\\a.docx", "C:\\b.docx");
  expect(screen.getByRole("alert")).toHaveTextContent(words("drop.nothing"));
  expect(title()).toHaveTextContent(words("ready.title"));
  await app.goTo("Audit a paper");
  expect(screen.queryByRole("alert")).toBeNull();
  // A folder opens no project here.
  await app.drops("C:\\a.docx", "C:\\b.docx");
  expect(screen.getByRole("alert")).toHaveTextContent(words("drop.audit_nothing"));
});

test("the title has the focus where a folder is dropped on the page that opens one", async () => {
  const app = await ready({ projects: ["C:\\papers\\one"] });
  await app.goTo("Your project");
  await app.user.click(screen.getByLabelText(new RegExp(`^${words("project.folder")}`)));
  await app.drops("C:\\papers\\two", "C:\\papers\\three");
  expect(screen.getByRole("alert")).toBeInTheDocument();
  await app.drops("C:\\papers\\two");
  expect(screen.queryByRole("alert")).toBeNull();
  expect(title()).toHaveTextContent(words("project.title"));
  expect(title()).toHaveFocus();
});

test("what could not be told goes once a project is opened from the list", async () => {
  const app = await ready({ projects: ["C:\\papers\\one"] });
  await app.goTo("Your project");
  await app.drops("C:\\papers\\two", "C:\\papers\\three");
  screen.getByRole("button", { name: /^one/ }).focus();
  await app.user.keyboard("{Enter}");
  expect(title()).toHaveTextContent(words("project.title"));
  expect(screen.queryByRole("alert")).toBeNull();
});

test("a project is called what its folder is called, whatever it ends with", async () => {
  await ready({ projects: ["C:\\papers\\trial.tex"] });
  expect(screen.getByText("trial.tex")).toBeInTheDocument();
});

test("nothing is taken while the app asks something, nor where the engine lacks the page", async () => {
  const app = await ready();
  await app.drops("C:\\papers\\one.docx");
  await app.user.click(whose("mine"));
  await app.user.click(screen.getByLabelText(new RegExp(`^${words("audit.lookup")}`)));
  await app.press(words("audit.run"));
  await screen.findByRole("alertdialog");
  await app.drags({ kind: "over" });
  expect(screen.queryByText(words("drop.audit_says"))).toBeNull();
  await app.drops("C:\\papers\\two");
  expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  expect(app.runs()).toHaveLength(0);
  app.view.unmount();
  const less = await ready({ document: DOCUMENT });
  await less.drops("C:\\papers\\two");
  expect(screen.getByRole("alert")).toHaveTextContent(words("drop.nothing"));
});

test("each word of it can be translated, and each part be read by everyone", async () => {
  const app = await ready({ projects: ["C:\\papers\\論文", "D:\\two"] });
  await app.drops("C:\\a.csv");
  await app.drags({ kind: "over" });
  await act(async () => {
    await i18n.changeLanguage(INVENTED);
  });
  expect(notTranslated(app.view.container)).toEqual([]);
  const { violations } = await axe.run(app.view.container, {
    rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
  });
  expect(violations.map((one) => one.id)).toEqual([]);
});

const first = () =>
  screen.getByRole("radio", { name: new RegExp(`^${words("audit.version.first")}`) });
const kind = (name: string) =>
  screen.getByRole("radio", { name: new RegExp(`^${words(`audit.kind.${name}`)}`) });

test("nor where the revised version was emptied before the other one is typed", async () => {
  const app = await comparing();
  await app.user.clear(app.field("new"));
  await app.user.click(first());
  // The kind of study was said of the first one. What is said from here on is of the next.
  expect(kind("neither")).toBeChecked();
  await app.user.click(kind("trial"));
  await app.user.click(paper());
  await app.user.paste("C:/reviews/B.docx");
  await app.again();
  expect(app.field("new")).toHaveValue("C:/reviews/B.docx");
  for (const name of OF_A) expect(app.field(name), name).toHaveValue("");
  await app.user.click(first());
  expect(kind("trial")).toBeChecked();
});

test("nor where results are dropped while the other one is still being typed", async () => {
  const app = await comparing();
  await app.user.click(first());
  await app.user.clear(paper());
  await app.user.click(paper());
  await app.user.paste("C:/reviews/B.docx");
  await app.drops("C:\\reviews\\results");
  await app.again();
  expect(app.field("new")).toHaveValue("C:/reviews/B.docx");
  for (const name of OF_A) expect(app.field(name), name).toHaveValue("");
});

test("they stay where the name of their own paper was emptied and is typed again", async () => {
  const app = await comparing();
  await app.user.click(first());
  await app.user.clear(paper());
  await app.user.click(whose("theirs"));
  await app.user.click(paper());
  await app.user.paste("C:/reviews/A-v2.docx");
  await app.again();
  for (const name of OF_A) expect(app.field(name), name).not.toHaveValue("");
});

test("what a co-author sent back goes to their page while that is shown", async () => {
  const nobody = {
    run: () => assert.fail("nothing is run here"),
    own: () => assert.fail("nothing is read here"),
  };
  const coAuthors = new CoAuthors(nobody, panelOf(nobody));
  const people = coAuthors.of("C:/papers/one");
  const take = vi.spyOn(people, "take").mockImplementation(() => {});
  const app = await ready({ coAuthors });
  coAuthors.here = people;
  await app.drags({ kind: "over" });
  expect(screen.getByText(words("drop.returned_says"))).toBeInTheDocument();
  await app.drops("C:\\back\\ada.json", "C:\\back\\b.json");
  expect(take).toHaveBeenCalledWith(["C:\\back\\ada.json", "C:\\back\\b.json"]);
  await app.drops("C:\\back\\t.csv");
  expect(screen.getByRole("alert")).toHaveTextContent(words("drop.returned_nothing"));
  expect(take).toHaveBeenCalledTimes(1);
  // On any other page the same Word file is a paper to audit.
  coAuthors.here = null;
  await app.drops("C:\\back\\one.docx");
  expect(paper()).toHaveValue("C:\\back\\one.docx");
});
