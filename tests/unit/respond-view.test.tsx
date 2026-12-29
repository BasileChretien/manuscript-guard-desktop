import "vscode-jsonrpc/node";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, expect, test } from "vitest";
import { App } from "../../src/App.tsx";
import { Audit } from "../../src/audit/audit.ts";
import { Desk } from "../../src/commands/desk.ts";
import { Session } from "../../src/engine/session.ts";
import { i18n } from "../../src/i18n/index.ts";
import { Panel } from "../../src/panel/panel.ts";
import { Project, type Said, type Watcher } from "../../src/project/project.ts";
import { Recent } from "../../src/project/recent.ts";
import { Turns } from "../../src/project/turns.ts";
import { Rounds } from "../../src/respond/rounds.ts";
import { Providers } from "../../src/settings/providers.ts";
import { noAssistant } from "../support/assistant.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import { StandInKeys } from "../support/keys.ts";
import {
  against,
  claim,
  NOT_DONE,
  point,
  REFUSED,
  round,
  said,
  UNANSWERED,
  unreadable,
} from "../support/respond.ts";
import {
  AI_USES,
  BUILDS,
  command,
  DOCUMENT,
  FILES,
  KEPT,
  noWriting,
  StandInShell,
} from "../support/shell.ts";

const ROOT = "C:\\papers\\論文";
const RESPOND = command("respond", "open a revision round");
const CAPABLE = {
  ...DOCUMENT,
  commands: [
    ...DOCUMENT.commands,
    command("next", "say what to do now"),
    {
      ...RESPOND,
      arguments: {
        type: "object",
        properties: {
          open: { type: "boolean", default: false, "x-argv": { option: "--open", sets: true } },
          json: { type: "boolean", default: false, "x-argv": { option: "--json", sets: true } },
        },
        additionalProperties: false,
        required: [],
      },
    },
  ],
  gates: [{ id: "G13", says: "The reviewers are answered" }],
};
const NEXT = {
  ...{ schema: "manuscript-guard/next/2", root: ROOT, notes: [], actions: [] },
  project: { kind: "project", error: null },
  stage: { current: "drafting", description: "writing" },
};
const FOUND = { ok: true, stage: "drafting", findings: [] };

/** The app at the page of a project that was opened. */
async function ready({ document = CAPABLE as unknown, unwatched = false } = {}) {
  const shell = new StandInShell();
  shell.document = document;
  const session = new Session(shell);
  const turns = new Turns(session);
  let hears: (said: Said) => void = () => {};
  const watcher: Watcher = {
    watch: async (_, __, hear) => {
      if (unwatched) throw new Error("it is on another computer");
      hears = hear;
    },
    leave: async () => {},
  };
  const project = new Project(turns, watcher);
  const providers = new Providers(session, new StandInKeys());
  const view = render(
    <App
      session={session}
      desk={new Desk(turns)}
      audit={new Audit(new Desk(turns), FILES)}
      project={project}
      builds={BUILDS}
      aiUses={AI_USES}
      rounds={new Rounds(turns)}
      writing={noWriting()}
      assistant={noAssistant()}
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
  const ends = async (name: string, json: unknown, exit = 0) => {
    await waitFor(() => expect(runs().at(-1)?.params.command).toBe(name));
    await says({ id: last(), result: { exit, line: [name], json } });
  };
  const prints = (text: string) =>
    says({ method: "job/output", params: { id: last(), stream: "stderr", text } });
  const hear = (what: Said) => act(async () => hears(what));
  const changes = async () => {
    await hear("changing");
    await hear("still");
  };
  await press("Open a project");
  await user.type(screen.getByLabelText(/^The project’s folder/), ROOT);
  await press("Open the project");
  await ends("next", NEXT);
  await ends("check", FOUND);
  return { view, user, press, runs, ends, prints, hear, changes };
}

/** The same, at the page where the reviewers are answered, once the rounds are read. */
async function answering(json: unknown = said(), given: Parameters<typeof ready>[0] = {}) {
  const app = await ready(given);
  await app.press("Answer the reviewers");
  await app.ends("respond", json, 1);
  return app;
}

const heading = () => screen.getByRole("heading", { level: 1 });
/** The point the person is at. */
const shown = () => screen.getByRole("region", { name: /^Point / });
const points = (reviewer: string) =>
  within(screen.getByRole("list", { name: reviewer }))
    .getAllByRole("button")
    .map((one) => one.textContent);
const findings = (within_: HTMLElement, name = "What the checks found") =>
  within(within(within_).getByRole("list", { name }))
    .getAllByRole("listitem")
    .map((one) => one.textContent);

afterEach(() => i18n.changeLanguage("en"));

test("the points of a round are listed by reviewer, each with where it stands", async () => {
  const app = await ready();
  await app.press("Answer the reviewers");
  expect(heading()).toHaveTextContent("Answer the reviewers");
  expect(heading()).toHaveFocus();
  expect(screen.getByRole("status")).toHaveTextContent("Reading the rounds of review.");
  expect(app.runs().at(-1)?.params).toEqual({
    ...{ command: "respond", folder: ROOT, values: { json: true } },
  });
  await app.ends("respond", said(), 1);
  expect(screen.getByRole("status")).toHaveTextContent(/^This is how they are now\./);
  expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Round 1");
  expect(screen.getByText("An invented journal")).toHaveAttribute("data-from", "person");
  expect(screen.getByText("Received on December 29, 2026")).toBeVisible();
  expect(points("reviewer-1")).toEqual([
    "1.1 Answered The comment of 1.1.",
    "1.2 Refused by the checks Define a case.\n\nIt is not clear.",
    "1.3 Not answered The comment of 1.3.",
  ]);
  expect(points("reviewer-2")).toEqual(["2.1 Answered The comment of 2.1."]);
  expect(
    screen.getByText("4 points: 2 answered, 1 refused by the checks, 1 not answered."),
  ).toBeVisible();
  // There is one round, and nothing to choose.
  expect(screen.queryByRole("radiogroup", { name: "Which round to show" })).toBeNull();
  expect(screen.queryByText(/^Every point is answered/)).toBeNull();
  await app.press("Back to the project");
  expect(heading()).toHaveTextContent("Your project");
  expect(heading()).toHaveFocus();
});

test("the page begins with the first point that is left to do, with all that is said of it", async () => {
  await answering();
  const at = shown();
  expect(at).toHaveAccessibleName("Point 1.2 of reviewer-1");
  expect(screen.getByRole("button", { name: /^1\.2 / })).toHaveAttribute("aria-current", "true");
  // The person has not gone to it, and the focus stays where they are.
  expect(heading()).toHaveFocus();
  expect(at).toHaveTextContent(/something in this answer that has to be put right/);
  expect(within(at).getByText(/^Define a case\./)).toHaveAttribute("data-from", "person");
  expect(within(at).getByText("We have defined it.")).toHaveAttribute("data-from", "person");
  expect(within(at).getByText("A case was any adult.")).toBeVisible();
  expect(at).toHaveTextContent("In the section: Methods");
  expect(at).toHaveTextContent("Note: As the second one asked.");
  expect(at).toHaveTextContent("A result: n_cases");
  expect(at).toHaveTextContent(/compared with the copy in this folder: revision.round-1.submitted/);
  // What was found stands beside the change it is about, and its words are not shown twice.
  const [found, ...more] = findings(at, "What the checks found in this change");
  expect(more).toEqual([]);
  expect(found).toContain("the manuscript does not now read it");
  expect(found).toContain("What to do: what to do about quoted-text-absent");
  expect(within(at).getAllByText("A case was any adult.")).toHaveLength(1);
  expect(within(at).queryByRole("list", { name: "What the checks found" })).toBeNull();
  // Its tool is this page.
  expect(screen.queryByRole("button", { name: "Open the tool respond" })).toBeNull();
});

test("a point the person goes to takes the focus, and leads to the next", async () => {
  const app = await answering();
  await app.press(/^1\.3 /);
  expect(shown()).toHaveAccessibleName("Point 1.3 of reviewer-1");
  expect(within(shown()).getByRole("heading", { level: 3 })).toHaveFocus();
  expect(shown()).toHaveTextContent("There is no answer yet.");
  expect(shown()).toHaveTextContent("The paragraph it is about: methods-1");
  expect(findings(shown())).toEqual([expect.stringContaining("point 1.3 has no response")]);
  await app.press("Next point");
  expect(shown()).toHaveAccessibleName("Point 2.1 of reviewer-2");
  expect(within(shown()).getByRole("heading", { level: 3 })).toHaveFocus();
  expect(shown()).toHaveTextContent(/Why nothing was changed\s*We have no data from another/);
  expect(shown()).toHaveTextContent("The checks found nothing against this answer.");
  expect(screen.queryByRole("button", { name: "Next point" })).toBeNull();
});

test("an answer is said to be clear only where there is one and nothing at all was found of it", async () => {
  const minor = against("claimed-change-unchecked", "nobody can check this");
  const reviewers = [
    {
      id: "a",
      points: [
        point("1", { findings: [minor] }),
        point("2", { claims: [claim(), claim({ findings: [minor] })] }),
        UNANSWERED,
        REFUSED,
        point("3", { state: "unanswered", response: "" }),
      ],
    },
  ];
  const app = await answering(said([round(1, { reviewers })]));
  for (const name of [/^1 /, /^2 /, /^1\.3 /, /^1\.2 /, /^3 /]) {
    await app.press(name);
    expect(shown(), String(name)).not.toHaveTextContent("found nothing against");
  }
});

test("the rounds are read again when a file changes, and the point the person is at stays", async () => {
  const app = await answering();
  await app.press(/^1\.3 /);
  await app.changes();
  expect(screen.getByText("This is from before the last change.")).toBeVisible();
  expect(screen.getByRole("button", { name: "Read them again" })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  const now = round(1, {
    reviewers: [
      {
        id: "reviewer-1",
        points: [point("1.0", { state: "unanswered" }), point("1.3", { response: "Forty." })],
      },
    ],
  });
  await app.ends("respond", said([now]), 1);
  expect(screen.queryByText("This is from before the last change.")).toBeNull();
  expect(shown()).toHaveAccessibleName("Point 1.3 of reviewer-1");
  expect(shown()).toHaveTextContent("Forty.");
  await app.ends("check", FOUND);
  await app.ends("next", NEXT);
  // One that is gone from the file leaves its place to the first that is left to do.
  await app.press("Read them again");
  const gone = round(1, { reviewers: [{ id: "reviewer-2", points: [NOT_DONE, UNANSWERED] }] });
  await app.ends("respond", said([gone]), 1);
  expect(shown()).toHaveAccessibleName("Point 1.3 of reviewer-2");
  // The person has not gone to it.
  expect(screen.getByRole("button", { name: "Read them again" })).toHaveFocus();
  // And then that one stays.
  await app.press("Read them again");
  const met = point("1.3", { response: "Forty." });
  const last = round(1, { reviewers: [{ id: "reviewer-2", points: [REFUSED, met] }] });
  await app.ends("respond", said([last]), 1);
  expect(shown()).toHaveAccessibleName("Point 1.3 of reviewer-2");
});

test("the last round is shown, and an earlier one can be", async () => {
  const later = round(2, {
    ...{ decision: "minor-revision", editor: "An invented editor" },
    reviewers: [{ id: "editor", points: [point("1")] }],
    sent: { folder: "revision/round-2/submitted", kept: true, document: "revision/a.docx" },
  });
  const app = await answering(said([round(), later]));
  expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Round 2");
  expect(screen.getByText("The journal asks for a minor revision.")).toBeVisible();
  expect(screen.queryByText(/^What the journal decided:/)).toBeNull();
  expect(screen.getByText("An invented editor")).toBeVisible();
  expect(screen.getByText("revision/round-2.yaml")).toBeVisible();
  expect(screen.getByText("revision/a.docx")).toBeVisible();
  expect(screen.getByText(/^1 point: 1 answered/)).toBeVisible();
  await app.user.click(screen.getByRole("radio", { name: "Round 1" }));
  expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Round 1");
  expect(shown()).toHaveAccessibleName("Point 1.2 of reviewer-1");
  expect(screen.queryByText(/^The Word file beside/)).toBeNull();
  // It stays when a file changes.
  await app.changes();
  await app.ends("respond", said([round(), later]), 1);
  expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Round 1");
});

test("each round opens at what is left to do in it, wherever the person was in another", async () => {
  const app = await answering(said([round(1), round(2)]));
  await app.press(/^2\.1 /);
  expect(shown()).toHaveAccessibleName("Point 2.1 of reviewer-2");
  await app.user.click(screen.getByRole("radio", { name: "Round 1" }));
  expect(shown()).toHaveAccessibleName("Point 1.2 of reviewer-1");
});

test("what a finding quotes is shown with it, unless it stands there already", async () => {
  const quoting = (words: string) => against("response-placeholder", "a word was left", words);
  const its = point("1", { findings: [quoting("TODO"), quoting("The answer to 1.")] });
  await answering(said([round(1, { reviewers: [{ id: "a", points: [its] }] })]));
  const all = findings(shown());
  expect(all).toHaveLength(2);
  expect(all[0]).toContain("TODO");
  expect(all[1]).not.toContain("The answer to 1.");
});

test("what stands against a whole round is said of it", async () => {
  const sent = { folder: "revision/round-1/submitted", kept: false, document: null };
  const altered = against("submitted-copy-altered", "the copy was changed");
  const app = await answering(said([round(1, { sent, findings: [altered], decision: "unsure" })]));
  await app.press(/^1\.1 /);
  expect(shown()).toHaveTextContent("The text now reads: We counted each case twice.");
  expect(screen.getByText(/^This round has no copy of the text from before/)).toBeVisible();
  expect(screen.queryByText(/is compared with the copy in this folder/)).toBeNull();
  expect(findings(app.view.container, "What the checks found in this round")).toEqual([
    expect.stringContaining("the copy was changed"),
  ]);
  // A word the app does not know is given as it is.
  expect(screen.getByText("unsure")).toHaveAttribute("data-from", "person");
});

test("a note that has not the form of a round is said to be so, with why", async () => {
  await answering(said([unreadable(1)]));
  expect(screen.getByText(/^This file does not have the form of a round/)).toBeVisible();
  expect(screen.getByText("'journal' is a required property")).toBeVisible();
  expect(screen.queryByText(/^This round has no copy/)).toBeNull();
  expect(screen.queryByText(/^Received on/)).toBeNull();
  expect(screen.queryByRole("navigation", { name: "The points" })).toBeNull();
});

test("the day a letter came is given as a day where the file writes one in full", async () => {
  await answering();
  expect(screen.getByText("Received on December 29, 2026")).toBeVisible();
  expect(screen.queryByText(/^Received:/)).toBeNull();
});

// Each could be read as a day, and most of them as another one than is meant.
const NOT_IN_FULL = [
  "2026-1-5",
  "5 January 2026",
  "05/03/2026",
  "29/12/2026",
  "2026-02-30",
  "soon",
];
for (const words of NOT_IN_FULL) {
  test(`a day that is written "${words}" is given in the words of the file`, async () => {
    await answering(said([round(1, { received_on: words })]));
    expect(screen.getByText(words)).toHaveAttribute("data-from", "person");
    expect(screen.getByText(/^Received:/)).toBeVisible();
    expect(screen.queryByText(/^Received on/)).toBeNull();
  });
}

test("of a day that the file leaves out nothing is said", async () => {
  await answering(said([round(1, { received_on: "" })]));
  expect(screen.queryByText(/^Received/)).toBeNull();
});

test("that all is done is the engine's word, and is said of the answers alone", async () => {
  await answering(said([round()], { complete: true }));
  const all = screen.getByText(/^Every point is answered, and the checks found nothing/);
  expect(all).toHaveTextContent(/against these answers\. This says nothing of the paper itself/);
  expect(all).not.toHaveTextContent(/sent again/);
});

test("where there is no round, the tool that opens one is offered, filled in", async () => {
  const app = await answering(said([]));
  expect(screen.getByText(/^There is no round of review in this project yet/)).toBeVisible();
  await app.press("Open a round with the tool respond");
  expect(heading()).toHaveTextContent("respond");
  expect(screen.getByLabelText(/^Folder/)).toHaveValue(ROOT);
  expect(screen.getByRole("switch", { name: /^--open/ })).toBeChecked();
});

test("from the moment a file changes it is not said that this is how they are now", async () => {
  const app = await answering();
  const status = () => screen.getByRole("status");
  const CHANGED = "A file in the project has changed. The app reads them again as soon as it can.";
  expect(status()).toHaveTextContent(/^This is how they are now\./);
  await app.hear("changing");
  expect(screen.getByText("This is from before the last change.")).toBeVisible();
  expect(status()).toHaveTextContent(CHANGED);
  await app.hear("still");
  await app.ends("respond", said(), 1);
  expect(status()).toHaveTextContent(/^This is how they are now\./);
  // Nor while the app checks the paper, which they can have to wait for.
  await app.hear("changing");
  await app.hear("still");
  expect(status()).not.toHaveTextContent(/how they are now/);
});

test("rounds that cannot be read are said not to be, with what the engine printed", async () => {
  const app = await answering();
  await app.press("Read them again");
  await app.prints("revision/round-1.yaml cannot be read: it is held by another program");
  await app.ends("respond", null, 2);
  expect(screen.getByText("The rounds of review could not be read.")).toBeVisible();
  expect(screen.getByText(/is held by another program$/)).toHaveAttribute("data-from", "engine");
  // It is not said that this is how they are now.
  expect(screen.getByRole("status")).toHaveTextContent(/^$/);
  expect(shown()).toHaveAccessibleName("Point 1.2 of reviewer-1");
});

test("in a folder nobody can watch, the person is told to have them read again", async () => {
  const app = await answering(said(), { unwatched: true });
  expect(screen.getByRole("status")).toHaveTextContent(/so press “Read them again”/);
  await app.press("Read them again");
  expect(app.runs().at(-1)?.params.command).toBe("respond");
});

test("an engine that has no such command has no such page", async () => {
  await ready({ document: { ...CAPABLE, commands: CAPABLE.commands.slice(0, -1) } });
  expect(await screen.findByRole("button", { name: "Write" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Answer the reviewers" })).toBeNull();
});

test("the page has no fault a machine can find, and every word of the app's is translated", async () => {
  const all = round(1, {
    ...{ editor: "An invented editor", decision: "major-revision" },
    sent: { folder: "revision/round-1/submitted", kept: true, document: "revision/a.docx" },
    findings: [against("submitted-copy-altered", "the copy was changed")],
    reviewers: [
      {
        id: "reviewer-1",
        points: [
          point("1", {
            ...{ state: "refused", where: "methods-1", rebutted: "We could not." },
            claims: ["text", "manuscript", "results", "figure", "analysis"].map((kind) =>
              claim({ kind, name: kind, note: "a", findings: [against("a", "b")] }),
            ),
            findings: [against("c", "d")],
          }),
          UNANSWERED,
          NOT_DONE,
        ],
      },
    ],
  });
  const app = await answering(said([all, round(2), all], { complete: true }));
  await app.user.click(screen.getAllByRole("radio")[0] as HTMLElement);
  const { violations } = await axe.run(app.view.container);
  expect(violations).toEqual([]);
  await act(() => i18n.changeLanguage(INVENTED));
  expect(notTranslated(app.view.container)).toEqual([]);
});
