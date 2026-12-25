import "vscode-jsonrpc/node";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, test, vi } from "vitest";
import { App } from "../../src/App.tsx";
import { Audit } from "../../src/audit/audit.ts";
import { Desk } from "../../src/commands/desk.ts";
import { RunView } from "../../src/commands/RunView.tsx";
import { Session } from "../../src/engine/session.ts";
import { i18n } from "../../src/i18n/index.ts";
import { Panel } from "../../src/panel/panel.ts";
import { Project } from "../../src/project/project.ts";
import { Recent } from "../../src/project/recent.ts";
import { Turns } from "../../src/project/turns.ts";
import { Providers } from "../../src/settings/providers.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import { StandInKeys } from "../support/keys.ts";
import { BUILDS, command, DOCUMENT, FILES, KEPT, StandInShell, WATCHER } from "../support/shell.ts";

const SERVE = command("serve", "wait for an editor");
const WITH_SERVE = {
  ...DOCUMENT,
  commands: [...DOCUMENT.commands, SERVE],
  features: [{ id: "checks", stage: "check", commands: ["check", "audit", "serve"] }],
};

/** The app with its engine ready, and what the tests ask of it. */
async function ready(document: unknown = WITH_SERVE) {
  const shell = new StandInShell();
  shell.document = document;
  const session = new Session(shell);
  const providers = new Providers(session, new StandInKeys());
  const choose = {
    file: vi.fn(async (): Promise<string | null> => "C:/papers/論文.docx"),
    folder: vi.fn(async (): Promise<string | null> => "C:/papers"),
    newFile: vi.fn(async (): Promise<string | null> => "C:/papers/report.pdf"),
  };
  const view = render(
    <App
      session={session}
      desk={new Desk(session)}
      audit={new Audit(new Desk(session), FILES)}
      project={new Project(new Turns(session), WATCHER)}
      builds={BUILDS}
      recent={new Recent(KEPT)}
      drops={() => {}}
      providers={providers}
      panel={new Panel(session, providers)}
      choose={choose}
    />,
  );
  const user = userEvent.setup();
  const press = async (name: string | RegExp) =>
    user.click(await screen.findByRole("button", { name }));
  const runs = () => shell.latest.sent.map((one) => JSON.parse(one)).filter(isRun);
  const says = (message: object) =>
    act(async () => {
      shell.latest.say({ kind: "message", text: JSON.stringify({ jsonrpc: "2.0", ...message }) });
    });
  return { shell, view, user, press, runs, says, choose };
}

test("a run the shell did not send says which key it had not", () => {
  const fault = { code: "no-key", quoted: "MISTRAL_API_KEY" } as const;
  const run = {
    kind: "ended",
    outcome: { kind: "unsent", fault },
    report: null,
    before: null,
    folder: "C:/papers",
    more: {},
    printed: "",
    cut: false,
  } as const;
  const { container } = render(
    <RunView command={SERVE} run={run} stop={vi.fn()} capabilities={DOCUMENT} open={vi.fn()} />,
  );
  expect(container).toHaveTextContent(/There is no key for this provider.*MISTRAL_API_KEY/);
});

const isRun = ({ method }: { method?: string }) => method === "run";
const title = (name: string | RegExp) => screen.findByRole("heading", { level: 1, name });
const words = (key: string, given = {}) => i18n.t(key as "name", given);

type Ready = Awaited<ReturnType<typeof ready>>;

const FOUND = {
  ok: false,
  findings: [
    {
      gate: "G10",
      code: "no-review",
      severity: "fail",
      message: "nobody has read it",
      path: "C:/papers/paper.md",
      line: 5,
      context: "Of 120 participants",
      hint: "ask a reader",
      key: "a",
    },
  ],
};

/** Each screen of this part, reached as a person reaches it. */
const SCREENS: Record<string, (app: Ready) => Promise<void>> = {
  "the list of tools": async ({ press }) => press(words("menu.tools")),
  "a list with nothing found": async ({ press, user }) => {
    await press(words("menu.tools"));
    await user.type(screen.getByRole("searchbox"), "zzz");
  },
  "a command that another program waits for": async (app) => {
    await SCREENS["the list of tools"]?.(app);
    await app.press(/^serve/);
  },
  "a form": async (app) => {
    await SCREENS["the list of tools"]?.(app);
    await app.press(/^check/);
  },
  "a form with something missing": async (app) => {
    await SCREENS["a form"]?.(app);
    await app.press(words("form.run"));
  },
  "the question before a run": async (app) => {
    await SCREENS["a form"]?.(app);
    await app.user.type(screen.getByLabelText(new RegExp(`^${words("form.folder")}`)), "C:/papers");
    await app.user.type(screen.getByLabelText(/^paper/), "p.docx");
    await app.press(words("form.run"));
    await screen.findByRole("alertdialog");
  },
  "a run": async (app) => {
    await SCREENS["the question before a run"]?.(app);
    await app.press(words("ask.yes"));
    const id = app.runs()[0]?.id;
    await app.says({ method: "job/output", params: { id, stream: "stdout", text: "Reading\n" } });
    await app.says({ method: "job/step", params: { id, step: "lookup", done: 2, total: 9 } });
    await screen.findByText("Reading");
  },
  "a run that has ended": async (app) => {
    await SCREENS["a run"]?.(app);
    const line = ["check", "--", "my paper.docx"];
    await app.says({ id: app.runs()[0]?.id, result: { exit: 0, line, json: null } });
  },
  "a run that has found something": async (app) => {
    await SCREENS["a run"]?.(app);
    await app.says({ id: app.runs()[0]?.id, result: { exit: 1, line: ["check"], json: FOUND } });
  },
};

afterEach(() => i18n.changeLanguage("en"));

describe.each(Object.entries(SCREENS))("%s", (_, reach) => {
  test("can be used with a screen reader", async () => {
    const app = await ready();
    await reach(app);
    const { violations } = await axe.run(document.body, {
      // jsdom draws nothing, so no colour can be measured in it; the app's own test does.
      rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
    });
    expect(violations.map((one) => [one.id, one.nodes.map((node) => node.html)])).toEqual([]);
  });

  test("says nothing that is not in the catalogue, but what the engine said", async () => {
    await i18n.changeLanguage(INVENTED);
    const app = await ready();
    await reach(app);
    expect(notTranslated(document.body)).toEqual([]);
  });
});

test("every tool is listed under its stage of the work, with the engine's own words", async () => {
  const app = await ready();
  await app.press("All tools");
  await title("All tools");
  const stage = screen.getByRole("region", { name: "Check" });
  expect(
    within(stage)
      .getAllByRole("button")
      .map((one) => one.textContent),
  ).toEqual(["check run every gate", "audit read a paper", "serve wait for an editor"]);
});

test("the list is narrowed by what the person looks for, and says when nothing is left", async () => {
  const app = await ready();
  await app.press("All tools");
  await app.user.type(screen.getByRole("searchbox"), "gate");
  expect(screen.getByRole("button", { name: /^check/ })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /^audit/ })).not.toBeInTheDocument();
  await app.user.type(screen.getByRole("searchbox"), "zzz");
  expect(screen.getByRole("status")).toHaveTextContent("No tool has these words");
});

test("a tool opens at its title, and the way back leaves the search as it was", async () => {
  const app = await ready();
  await app.press("All tools");
  await app.user.type(screen.getByRole("searchbox"), "gate");
  await app.press(/^check/);
  expect(await title("check")).toHaveFocus();
  expect(screen.getByText("What check does, at length.")).toHaveAttribute("lang", "en");
  await app.press("Back to all tools");
  expect(screen.getByRole("searchbox")).toHaveValue("gate");
});

test("nothing is asked or run while something is missing, and the first such field has the focus", async () => {
  const app = await ready();
  await SCREENS["a form with something missing"]?.(app);
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  expect(screen.getByRole("alert")).toHaveTextContent("2 fields need something");
  expect(screen.getByLabelText(/^Folder/)).toHaveFocus();
  expect(screen.getByLabelText(/^paper/)).toBeInvalid();
  expect(app.runs()).toEqual([]);
});

test("a form nobody has tried to run says nothing is wrong", async () => {
  const app = await ready();
  await SCREENS["a form"]?.(app);
  expect(screen.getByLabelText(/^paper/)).toBeValid();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("before a run the app asks, says what it does not know, and shows what was filled in", async () => {
  const app = await ready();
  await SCREENS["the question before a run"]?.(app);
  const question = screen.getByRole("alertdialog", { name: /run check/i });
  expect(question).toHaveTextContent(/send something/);
  expect(within(question).getByText("p.docx")).toBeInTheDocument();
  expect(within(question).getByText("C:/papers")).toBeInTheDocument();
  expect(app.runs()).toEqual([]);
  await app.press("Not now");
  await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  expect(app.runs()).toEqual([]);
});

test("on a yes the command runs with what was filled in, in the folder", async () => {
  const app = await ready();
  await SCREENS["a form"]?.(app);
  await app.user.click(screen.getByLabelText(/^--json/));
  await app.press(/--stage/);
  await app.user.click(await screen.findByRole("option", { name: "draft" }));
  await app.user.type(screen.getByLabelText(/^Folder/), "C:/papers");
  await app.user.type(screen.getByLabelText(/^paper/), "p.docx");
  await app.press("Run");
  await app.press("Run it");
  expect(app.runs().map((one) => one.params)).toEqual([
    {
      command: "check",
      values: { paper: "p.docx", stage: "draft", json: true },
      folder: "C:/papers",
    },
  ]);
});

test("a run shows what it prints and the step it is at, on this screen and after another", async () => {
  const app = await ready();
  await SCREENS["a run"]?.(app);
  expect(screen.getByText("Reading")).toHaveAttribute("data-from", "engine");
  expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "2");
  await app.press("Run");
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  await app.press("Back to all tools");
  await app.press(/^check.*running/i);
  expect(await screen.findByText("Reading")).toBeInTheDocument();
});

test("stopped, it says that it is stopping until the engine says that it has ended", async () => {
  const app = await ready();
  await SCREENS["a run"]?.(app);
  await app.press("Stop");
  await app.press("Stopping");
  expect(app.shell.latest.sent.filter((one) => one.includes("cancelRequest"))).toHaveLength(1);
  await app.says({ id: app.runs()[0]?.id, error: { code: -32800, message: "cancelled" } });
  expect(screen.getByRole("status")).toHaveTextContent("You stopped it");
});

test("the keyboard keeps its place when a run starts, when it is stopped and when it ends", async () => {
  const app = await ready();
  await SCREENS["the question before a run"]?.(app);
  await app.user.tab();
  await app.user.keyboard("{Enter}");
  await waitFor(() => expect(screen.getByRole("button", { name: "Run" })).toHaveFocus());
  expect(screen.getByRole("status")).toHaveTextContent("Running.");
  await app.user.tab();
  await app.user.keyboard("{Enter}");
  expect(screen.getByRole("button", { name: "Stopping" })).toHaveFocus();
  expect(screen.getByRole("status")).toHaveTextContent("Stopping.");
  await app.says({ id: app.runs()[0]?.id, error: { code: -32800, message: "cancelled" } });
  expect(screen.getByRole("region", { name: "How it goes" })).toHaveFocus();
});

test("of a run that ends its result alone is said aloud", async () => {
  const app = await ready();
  await SCREENS["a run"]?.(app);
  await waitFor(() => expect(screen.getByRole("button", { name: "Run" })).toHaveFocus());
  await app.says({ id: app.runs()[0]?.id, result: { exit: 0, line: [], json: null } });
  expect(screen.getByRole("status")).toHaveTextContent("finished without an error");
  // Where React Aria puts what it says aloud by itself.
  const said = document.querySelectorAll("[data-live-announcer] [aria-live] > *");
  expect([...said].map((one) => one.outerHTML)).toEqual([]);
});

test("a run that ends takes the focus from nothing the person is at", async () => {
  const app = await ready();
  await SCREENS["a run"]?.(app);
  await app.user.click(screen.getByLabelText(/^paper/));
  await app.says({ id: app.runs()[0]?.id, result: { exit: 0, line: [], json: null } });
  expect(screen.getByLabelText(/^paper/)).toHaveFocus();
});

const answer = (code: number, data = {}) => ({ error: { code, message: "why: 論文", data } });

test.each([
  ["it succeeded", { result: { exit: 0, line: [], json: null } }, /finished without an error/],
  ["it did not", { result: { exit: 1, line: [], json: null } }, /exit status 1/],
  ["another job is there", answer(-32001, { command: "build" }), /build.*still runs/],
  ["it took too long", answer(-32002), /time/],
  ["the engine refused", answer(-32602), /did not run it.*why: 論文/],
])("how a run ended is said: %s", async (_, end, said) => {
  const app = await ready();
  await SCREENS["a run"]?.(app);
  await app.says({ id: app.runs()[0]?.id, ...end });
  expect(screen.getByRole("status")).toHaveTextContent(said);
  expect(screen.getByRole("button", { name: "Run" })).toBeEnabled();
});

test("once it has run, the same command is shown as it is typed at a terminal", async () => {
  const app = await ready();
  await SCREENS["a run that has ended"]?.(app);
  expect(screen.getByText("manuscript-guard check -- 'my paper.docx'")).toBeInTheDocument();
  // The folder is the one it ran in, whatever is filled in since.
  await app.user.type(screen.getByLabelText(/^Folder/), "/other");
  expect(screen.getByText(/^In PowerShell/)).toHaveTextContent(/in this folder: C:\/papers$/);
});

test("a line that Windows' own PowerShell would change says which one it needs", async () => {
  const app = await ready();
  await SCREENS["a run"]?.(app);
  const line = ["check", "--", 'the "final" one.docx'];
  await app.says({ id: app.runs()[0]?.id, result: { exit: 0, line, json: null } });
  expect(screen.getByText(/^In PowerShell 7\.3 or later/)).toBeInTheDocument();
});

test("what a run found is shown as findings, and the tool that answers one opens from it", async () => {
  const route = { skill: "review-panel", command: ["audit"], who: "agent" };
  const app = await ready({ ...WITH_SERVE, codes: [{ code: "no-review", route }] });
  await SCREENS["a run that has found something"]?.(app);
  expect(screen.getByRole("list", { name: "What it found" })).toHaveTextContent(
    "nobody has read it",
  );
  // The engine ends a check that found something with 1. That is no fault of the run.
  expect(screen.getByText("It has finished. What it found is below.")).toHaveAttribute(
    "role",
    "status",
  );
  // What it printed is the same again for a program: it is there, and folded.
  expect(screen.getByText("What it printed").closest("details")).not.toHaveAttribute("open");
  await app.press("Open the tool audit");
  expect(await title("audit")).toHaveFocus();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("a run that could not finish says so, also where it gives findings", async () => {
  const app = await ready();
  await SCREENS["a run"]?.(app);
  await app.says({ id: app.runs()[0]?.id, result: { exit: 2, line: ["check"], json: FOUND } });
  expect(screen.getByText(/exit status 2/)).toBeInTheDocument();
});

test("the menu leads back to the list from a tool", async () => {
  const app = await ready();
  await SCREENS["a form"]?.(app);
  await app.press("All tools");
  expect(await title("All tools")).toBeInTheDocument();
});

test("the menu leaves the search as it was, from the list and from a tool", async () => {
  const app = await ready();
  await app.press("All tools");
  await app.user.type(screen.getByRole("searchbox"), "gate");
  await app.press("All tools");
  expect(screen.getByRole("searchbox")).toHaveValue("gate");
  await app.press(/^check/);
  await app.press("All tools");
  expect(screen.getByRole("searchbox")).toHaveValue("gate");
});

test("an engine that stops during a run is said, and the form is still filled in after", async () => {
  const app = await ready();
  await SCREENS["a run"]?.(app);
  act(() => app.shell.latest.say({ kind: "ended", status: 1, broken: null }));
  await title(/stopped/i);
  await app.press("Start the engine again");
  await app.press("All tools");
  await app.press(/^check/);
  expect(screen.getByRole("status")).toHaveTextContent("The engine stopped");
  expect(screen.getByLabelText(/^paper/)).toHaveValue("p.docx");
});

test.each(["the list of tools", "a form"])(
  "the engine started again from %s, the title says that the tools are back",
  async (screenBefore) => {
    const app = await ready();
    await SCREENS[screenBefore]?.(app);
    act(() => app.shell.latest.say({ kind: "ended", status: 1, broken: null }));
    await app.press("Start the engine again");
    expect(await title("All tools")).toHaveFocus();
  },
);

test("from the menu the tools take no focus, also after the engine was started again", async () => {
  const app = await ready();
  const menu = () => screen.getByRole("button", { name: "All tools" });
  await app.press("All tools");
  expect(menu()).toHaveFocus();
  act(() => app.shell.latest.say({ kind: "ended", status: 1, broken: null }));
  await app.press("Start the engine again");
  await title("All tools");
  await app.press("Start");
  await app.press("All tools");
  expect(menu()).toHaveFocus();
});

test("a path can be chosen, and choosing nothing leaves what was there", async () => {
  const app = await ready();
  await SCREENS["a form"]?.(app);
  await app.press("Choose a file: paper");
  expect(screen.getByLabelText(/^paper/)).toHaveValue("C:/papers/論文.docx");
  await app.press("Name a new file: paper");
  expect(screen.getByLabelText(/^paper/)).toHaveValue("C:/papers/report.pdf");
  app.choose.folder.mockResolvedValue(null);
  await app.press("Choose a folder: paper");
  expect(screen.getByLabelText(/^paper/)).toHaveValue("C:/papers/report.pdf");
});

test("a command that waits for another program is explained, and cannot be started", async () => {
  const app = await ready();
  await SCREENS["a command that another program waits for"]?.(app);
  expect(await title("serve")).toBeInTheDocument();
  expect(screen.getByText(/waits for another program/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Run" })).not.toBeInTheDocument();
});

test("a window for choosing that does not open is said, until one does", async () => {
  const app = await ready();
  await SCREENS["a form"]?.(app);
  app.choose.file.mockRejectedValueOnce(new Error("no window"));
  await app.press("Choose a file: paper");
  expect(await screen.findByText(/Type or paste the path/)).toBeInTheDocument();
  await app.press("Choose a file: paper");
  await waitFor(() => expect(screen.getByLabelText(/^paper/)).toHaveValue("C:/papers/論文.docx"));
  expect(screen.queryByText(/Type or paste the path/)).not.toBeInTheDocument();
});

test("a path typed as the app advised is no longer said to be wrong", async () => {
  const app = await ready();
  await SCREENS["a form"]?.(app);
  app.choose.file.mockRejectedValueOnce(new Error("no window"));
  await app.press("Choose a file: paper");
  await screen.findByText(/Type or paste the path/);
  await app.user.type(screen.getByLabelText(/^paper/), "p.docx");
  expect(screen.queryByText(/Type or paste the path/)).not.toBeInTheDocument();
  expect(screen.getByLabelText(/^paper/)).toBeValid();
});

/** A command with the kinds of field `check` does not have. */
const WIDE = {
  ...command("wide", "take anything"),
  arguments: {
    type: "object" as const,
    properties: {
      files: {
        type: "array" as const,
        items: { type: "string", "x-kind": "path" },
        description: "what to read",
        "x-argv": { position: 0 },
      },
      mark: {
        type: "array" as const,
        items: { type: "string", "x-kind": "text" },
        minItems: 2,
        maxItems: 2,
        "x-argv": { option: "--mark" },
      },
      limit: { type: "integer" as const, default: 10, "x-argv": { option: "--limit" } },
      flagged: {
        type: "string" as const,
        "x-kind": "text",
        "x-const": "",
        "x-argv": { option: "--flagged" },
      },
      take: {
        type: "array" as const,
        items: { type: "string", "x-kind": "text" },
        "x-argv": { option: "--take" },
      },
    },
    additionalProperties: false,
    "x-exclusive": [["flagged", "take"]],
  },
};

async function wide() {
  const app = await ready({
    ...DOCUMENT,
    commands: [WIDE],
    features: [{ id: "checks", stage: "check", commands: ["wide"] }],
  });
  await app.press(words("menu.tools"));
  await app.press(/^wide/);
  return app;
}

test("lists, numbers and options given bare are filled in, asked about and sent", async () => {
  const app = await wide();
  await app.user.type(screen.getByLabelText(/^Folder/), "C:/papers");
  await app.press("Choose a file: files");
  await app.press("Choose a folder: files");
  expect(screen.getByLabelText(/^files/)).toHaveValue("C:/papers/論文.docx\nC:/papers");
  await app.user.type(screen.getByLabelText(/^--mark/), "smith2020{Enter}raises the risk");
  await app.user.type(screen.getByLabelText(/^--limit/), "25");
  await app.user.click(screen.getByLabelText(/^--take/));
  expect(screen.getByLabelText("Value for --take")).toHaveValue("");
  await app.press("Run");
  const question = await screen.findByRole("alertdialog");
  expect(question).toHaveTextContent(/--take\s*given without a value/);
  await app.press("Run it");
  expect(app.runs()[0]?.params.values).toEqual({
    files: ["C:/papers/論文.docx", "C:/papers"],
    mark: ["smith2020", "raises the risk"],
    limit: 25,
    take: [],
  });
});

test("what is wrong with a list, a number or two options together is said beside each", async () => {
  const app = await wide();
  await app.user.type(screen.getByLabelText(/^Folder/), "C:/papers");
  await app.user.type(screen.getByLabelText(/^--mark/), "smith2020");
  await app.user.type(screen.getByLabelText(/^--limit/), "ten");
  await app.user.click(screen.getByLabelText(/^--flagged/));
  await app.user.click(screen.getByLabelText(/^--take/));
  await app.press("Run");
  expect(screen.getByRole("alert")).toHaveTextContent("4 fields");
  expect(screen.getByText("This takes 2 lines, no more and no less.")).toBeInTheDocument();
  expect(screen.getByText("This takes a whole number.")).toBeInTheDocument();
  expect(screen.getByText("This cannot be given together with --take.")).toBeInTheDocument();
  expect(screen.getByText("This cannot be given together with --flagged.")).toBeInTheDocument();
  expect(screen.getByLabelText(/^--mark/)).toHaveFocus();
});
