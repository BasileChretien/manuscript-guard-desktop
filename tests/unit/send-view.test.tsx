import "vscode-jsonrpc/node";
import { act, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, expect, test, vi } from "vitest";
import { i18n } from "../../src/i18n/index.ts";
import type { Writing } from "../../src/write/writing.ts";
import { kept } from "../support/build.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import { FOUND, NEXT, ready } from "../support/respond-page.tsx";
import {
  CAPABLE,
  EARLIER,
  FINDING,
  PACK,
  PAPER,
  put,
  REFUSED,
  ROOT,
  said,
  stopped,
  TEXT,
  there,
  without,
} from "../support/send.ts";
import { noWriting } from "../support/shell.ts";

const MAKE = "Make the pack";
const LOOK = "Look at the folder again";
const NONE = without("none");

type Given = Parameters<typeof ready>[0];

/** The app at the page "Send it" of a project that was opened, with what the engine finds in the folder of
 * the pack. */
async function sending(given: Given = {}, found: object = NONE) {
  const app = await ready({ document: CAPABLE, ...given });
  let made = found;
  /** The engine ends all that it is asked, and finds this in the folder from now on. */
  const finds = (now = made) => {
    made = now;
    return app.settles({ submit: made, check: FOUND, next: NEXT });
  };
  await app.press("Send it");
  await finds();
  const reaches = (step: string) =>
    app.says({
      method: "job/step",
      params: { id: (app.runs().at(-1) as { id: number }).id, step, done: 0, total: 0 },
    });
  /** Has the pack made, says of it what the engine does, and then what it finds in the folder. */
  const makes = async (json: object, now: object = made, exit = 0) => {
    await app.press(MAKE);
    await waitFor(() => expect(app.asked().at(-1)?.params.command).toBe("submit"));
    await reaches((json as { pack: unknown }).pack ? "pack" : "check");
    await app.ends("submit", json, exit);
    await finds(now);
  };
  return { ...app, reaches, makes, finds };
}

const heading = () => screen.getByRole("heading", { level: 1 });
const line = () => within(screen.getByRole("list", { name: /^What there is to do/ }));
const pack = () => line().getByRole("region", { name: "The pack" });
/** Whether the line is done, and what it says of that. */
const stands = () => within(pack()).getAllByRole("status")[0] as HTMLElement;
const listed = (name: string) =>
  within(screen.getByRole("list", { name }))
    .getAllByRole("listitem")
    .map((one) => one.textContent);
const opens = () => ({ open: vi.fn(async () => {}), show: vi.fn(async () => {}) });

/** A paper's text of which something is not saved. */
const typed = (save: () => Promise<boolean>) => {
  const paper = {
    ...{ subscribe: () => () => {}, unsaved: ["manuscript/main.md"], save, toUnsaved: vi.fn() },
    ...{ look: async () => {}, state: { files: null } },
  };
  const writing = noWriting();
  vi.spyOn(writing, "of").mockReturnValue(paper as unknown as ReturnType<Writing["of"]>);
  return writing;
};

afterEach(() => {
  vi.restoreAllMocks();
  return i18n.changeLanguage("en");
});

test("the page says that the app sends nothing, and shows no line that is not built", async () => {
  await sending();
  expect(heading()).toHaveTextContent("Send it");
  expect(heading()).toHaveFocus();
  expect(screen.getByText(/The app sends nothing to a journal/)).toBeVisible();
  expect(line().getAllByRole("listitem")[0]).toBe(pack().closest("li"));
  expect(line().getAllByRole("region").length).toBeGreaterThan(0);
  expect(screen.getAllByRole("heading", { level: 2 }).map((one) => one.textContent)).toEqual([
    "The pack",
  ]);
});

test("nothing on the page sends, mails or deposits", async () => {
  const app = await sending();
  await app.makes(said(), there());
  // Each command of the engine that the page ran, and with what.
  const ran = new Set(app.runs().map(({ params }) => params.command));
  expect([...ran].toSorted()).toEqual(["check", "next", "submit"]);
  const given = app.runs().filter(({ params }) => params.command === "submit");
  expect(given.map(({ params }) => params.values)).toEqual([
    ...[
      { made: true, json: true },
      { json: true, offline: true },
      { made: true, json: true },
    ],
  ]);
  const buttons = within(pack())
    .getAllByRole("button")
    .map((one) => one.textContent);
  expect(buttons).toEqual([LOOK, "Show the folder", MAKE]);
});

test("a pack is made with its citations as plain text, and its folder is shown", async () => {
  const documents = opens();
  const app = await sending({ documents });
  expect(stands()).toHaveTextContent(/^Not done There is no pack\./);
  await app.press(MAKE);
  expect(app.runs().at(-1)?.params).toEqual({
    ...{ command: "submit", folder: ROOT, values: { json: true, offline: true } },
  });
  expect(stands()).toHaveTextContent(/^Being made/);
  for (const [step, words] of [
    ["check", "Checking the paper as it has to be when it is sent"],
    ["write", "Writing the paper"],
    ["supplement", "Writing the supplementary material"],
    ["marked-up", "Making the copy that shows what changed"],
    ["look-over", "Looking over what was made"],
    ["pack", "Putting the pack in its folder"],
  ] as const) {
    await app.reaches(step);
    expect(screen.getByText(words)).toBeVisible();
  }
  await app.ends("submit", said());
  // What is in the folder is asked of the engine, and is not what the app made of it.
  expect(stands()).toHaveTextContent(/^Being looked at/);
  expect(screen.queryByRole("list", { name: "What is in the pack" })).toBeNull();
  await app.finds(there());
  expect(stands()).toHaveTextContent(/^Done/);
  expect(screen.getByText(/^The pack is made\. Read what is in it/)).toBeVisible();
  expect(listed("What is in the pack")).toEqual([
    "The paper: manuscript.docx",
    "The supplementary material: supplementary.docx",
    "The title page: title-page.md",
    "Who did what: credit-statement.md",
    "The declarations: declarations.md",
    "The figures: figures/ages.png, figures/flow.png",
    "The list of what is in the pack: MANIFEST.yaml",
  ]);
  await app.press("Show the folder");
  expect(documents.show).toHaveBeenCalledExactlyOnceWith(PAPER);
  expect(documents.open).not.toHaveBeenCalled();
});

test("a pack is done while it is of the paper as it is, and no longer once a word is changed", async () => {
  const app = await sending({}, EARLIER);
  expect(stands()).toHaveTextContent(/^To make again/);
  await app.makes(said(), there());
  expect(stands()).toHaveTextContent(/^Done/);
  await app.changes();
  // Until the engine says so again, it is not known to be.
  expect(stands()).toHaveTextContent(/^Being looked at/);
  await app.finds(EARLIER);
  expect(stands()).toHaveTextContent(/^To make again/);
  expect(within(stands()).getByText(TEXT)).toHaveAttribute("data-from", "engine");
  // What is said of how it was made does not say the other thing.
  expect(screen.queryByText(/^The pack is made\. Read what is in it/)).toBeNull();
  expect(screen.getByText(/^A pack was made, and the paper has changed since/)).toBeVisible();
});

test("a pack that the app did not make is shown, with what is in it and where it is", async () => {
  await sending({}, EARLIER);
  expect(stands()).toHaveTextContent(/^To make again The paper has changed since/);
  expect(listed("What is in the pack")).toContain("The paper: manuscript.docx");
  expect(within(pack()).getByText("build\\submission")).toHaveAttribute("data-from", "engine");
  // It is the one the journal may have.
  expect(within(pack()).getByText(/keep a copy of its folder first/)).toBeVisible();
});

test("one that this page's button would not make again says how it is made", async () => {
  const says = "`manuscript-guard submit --latex` makes it again";
  const app = await sending({}, EARLIER);
  expect(stands()).not.toHaveTextContent(/What to do/);
  for (const values of [{ latex: true }, null]) {
    await app.press(LOOK);
    await app.finds(there({ version: "earlier", changed: [TEXT], again: { says, values } }));
    expect(stands()).toHaveTextContent(/What to do: `/);
    expect(within(stands()).getByText(says)).toHaveAttribute("data-from", "engine");
  }
  // Of one that is as it has to be too: the button is still there, and would build another document in
  // the place of the one a co-author wrote in.
  await app.press(LOOK);
  await app.finds(there({ again: { says, values: null } }));
  expect(stands()).toHaveTextContent(/^Done .* If you make it again: `/);
  await app.press(LOOK);
  expect(stands()).toHaveTextContent(/^Being looked at .* If you make it again: `/);
  expect(stands()).not.toHaveTextContent(/What to do/);
  expect(within(stands()).getByText(says)).toHaveAttribute("data-from", "engine");
});

test.each([
  [
    "a part of one",
    without("part", ["manuscript.docx"]),
    /^To make again The pack was not finished/,
  ],
  ["what nobody can read", without("unread"), /^Not known There are files where the pack goes/],
  [
    "the one the journal has",
    there({ this_submission: false }),
    /^Not done .* before the journal’s/,
  ],
  ["one that says no check passed", there({ checked: false }), /^Not done .* Do not send it\.$/],
  ["one that says nothing of checks", there({ checked: null }), /^Not done .* Do not send it\.$/],
  [
    "one that cannot be compared",
    there({ version: "unknown", not_compared: ["the figures"] }),
    /^Not known .* What it does not know: the figures$/,
  ],
])("%s is said to be so, and is not done", async (_, found, says) => {
  await sending({}, found);
  expect(stands()).toHaveTextContent(says);
});

test("what became of each file since is said, and what the engine did not put there", async () => {
  const files = [
    put("manuscript.docx", "manuscript", "changed"),
    put("title-page.md", "title-page", "missing"),
    put("declarations.md", "declarations", "unreadable"),
    put("MANIFEST.yaml", "manifest"),
  ];
  await sending({}, there({ files }, { unlisted: ["notes.txt"] }));
  expect(stands()).toHaveTextContent(
    /^To make again Files of the pack are gone .*: title-page\.md$/,
  );
  const says = (name: RegExp) => within(pack()).getByText(name).textContent;
  expect(says(/^Another program changed this/)).toMatch(/: manuscript\.docx$/);
  expect(says(/^This is gone from the folder/)).toMatch(/: title-page\.md$/);
  expect(says(/^This cannot be read now/)).toMatch(/: declarations\.md$/);
  expect(says(/^This is in the folder too/)).toMatch(/: notes\.txt$/);
  expect(within(pack()).getByText("notes.txt")).toHaveAttribute("data-from", "outside");
});

test("what the engine finds of the pack is said, but for what the line says already", async () => {
  const stale = { code: "pack-stale", severity: "warn", message: "it is of an earlier version" };
  const format = { code: "main-document-format", severity: "warn", message: "it takes no PDF" };
  const app = await sending({}, there({}, { findings: [stale, format] }));
  expect(listed("What the engine says of this pack")).toEqual([format.message]);
  expect(stands()).toHaveTextContent(/^Done/);
  // One that stops a submission is another thing.
  await app.press(LOOK);
  await app.finds(there({}, { findings: [{ ...format, severity: "fail" }] }));
  expect(stands()).toHaveTextContent(/^Not done .* the engine says not to send it/);
});

test("the folder is looked at again as the person comes back from another program", async () => {
  const app = await sending({}, there());
  act(() => void window.dispatchEvent(new Event("focus")));
  // It is as it was until the engine says another thing.
  expect(stands()).toHaveTextContent(/^Done/);
  await app.finds(NONE);
  expect(stands()).toHaveTextContent(/^Not done There is no pack\./);
  expect(screen.queryByRole("list", { name: "What is in the pack" })).toBeNull();
});

test("while the look waits for an agent's tool, which can be at work in the folder, nothing is done", async () => {
  const app = await sending({}, there());
  await act(async () => void window.dispatchEvent(new Event("focus")));
  await app.waits();
  expect(stands()).toHaveTextContent(/^Waiting .* runs bind in the same paper/);
  await app.finds();
  expect(stands()).toHaveTextContent(/^Done/);
});

test("a rule that is broken makes no pack, and the page says which", async () => {
  const app = await sending();
  await app.makes(REFUSED, NONE, 1);
  expect(stands()).toHaveTextContent(/^Not done There is no pack\./);
  expect(screen.getByText("No pack was made. Why is said below.")).toBeVisible();
  expect(listed("Why there is none")).toEqual([
    "1 failing. It is not assembled while anything is outstanding.",
  ]);
  expect(screen.getByText(FINDING.message)).toHaveAttribute("data-from", "engine");
  // One that is made without its checks is not to be sent, so this page offers none.
  expect(pack()).not.toHaveTextContent("--skip-checks");
  expect(screen.queryByRole("list", { name: "What is in the pack" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Show the folder" })).toBeNull();
  const given = app.runs().map(({ params }) => params.values);
  expect(given.filter((values) => "skip_checks" in values)).toEqual([]);
});

test("where no new one is made, the page says what became of the one before", async () => {
  const app = await sending({}, EARLIER);
  await app.makes({ ...REFUSED, earlier_pack: PACK }, EARLIER, 1);
  expect(stands()).toHaveTextContent(/^To make again The paper has changed since/);
  expect(screen.getByText(/^No new pack was made, and the one of before is still/)).toBeVisible();
  expect(listed("What is in the pack")).toContain("The paper: manuscript.docx");
  const failed = stopped("unexpected", "it is in use", [], { emptied: true });
  await app.makes(failed, without("part", ["title-page.md"]), 2);
  expect(stands()).toHaveTextContent(/^To make again The pack was not finished/);
  expect(screen.getByText(/^No new pack was made, and the one of before is gone/)).toBeVisible();
  expect(screen.queryByRole("list", { name: "What is in the pack" })).toBeNull();
});

test("while one is made, nothing is said to be in the one before, which is taken away for it", async () => {
  const app = await sending({}, EARLIER);
  expect(listed("What is in the pack")).toContain("The paper: manuscript.docx");
  await app.press(MAKE);
  expect(stands()).toHaveTextContent(/^Being made/);
  expect(screen.queryByRole("list", { name: "What is in the pack" })).toBeNull();
});

test("what is not in the pack, and what is left to do, is said in the engine's words", async () => {
  const app = await sending();
  const absent = "abstract.txt is not written: the abstract has a formula";
  const approval = "Ada Example has not approved the manuscript";
  await app.makes(
    said({
      not_packed: [{ kind: "abstract", says: absent }],
      before_sending: [{ code: "approval", says: approval }],
      mode_why: "A work is cited by its DOI.",
    }),
    there(),
  );
  expect(listed("What is not in it, and why")).toEqual([absent]);
  expect(listed("Before you send it")).toEqual([approval]);
  expect(screen.getByText(approval)).toHaveAttribute("data-from", "engine");
  expect(screen.getByText("A work is cited by its DOI.")).toBeVisible();
});

test("a pack that something went wrong with is not done", async () => {
  const app = await sending();
  const error = { code: "unexpected", says: "the engine failed", instead: [] };
  await app.makes(said({ ok: false, error }), there(), 1);
  expect(stands()).toHaveTextContent(/^Not done/);
  expect(screen.getByText(/^A pack was made, and the engine says not to send it/)).toBeVisible();
  expect(listed("Why it is not to be sent")).toEqual(["the engine failed"]);
  expect(screen.getByText(/^Nothing listed below must be fixed now/)).toBeVisible();
});

test("one that is not to be sent stays so where another is asked for and none is made", async () => {
  const app = await sending();
  const error = { code: "unexpected", says: "the engine failed", instead: [] };
  await app.makes(said({ ok: false, error }), there(), 1);
  await app.makes({ ...REFUSED, earlier_pack: PACK }, there(), 1);
  expect(stands()).toHaveTextContent(/^Not done .* said not to send it when it was made/);
  // What is said below is why there is no other.
  expect(stands()).not.toHaveTextContent(/below/);
  await app.makes(said(), there());
  expect(stands()).toHaveTextContent(/^Done/);
});

test("how the last one went does not say the other thing of what is there now", async () => {
  const app = await sending();
  await app.makes(said(), there());
  for (const [now, says] of [
    [NONE, /^Not done There is no pack\./],
    [there({ checked: false }), /^Not done .* Do not send it\.$/],
  ] as const) {
    await app.press(LOOK);
    await app.finds(now);
    expect(stands()).toHaveTextContent(says);
    expect(screen.queryByText(/^The pack is made\./)).toBeNull();
    expect(screen.getByText(/^A pack was made then\./)).toBeVisible();
  }
  await app.makes({ ...REFUSED, earlier_pack: PACK }, EARLIER, 1);
  await app.press(LOOK);
  await app.finds(NONE);
  expect(screen.queryByText(/the one of before is still there/)).toBeNull();
  expect(screen.getByText("No pack was made. Why is said below.")).toBeVisible();
});

test("while one is made the folder is not looked at, and a look that is refused for it is no fault", async () => {
  const app = await sending({}, there());
  await app.press(MAKE);
  const ran = app.runs().length;
  expect(screen.getByRole("button", { name: LOOK })).toHaveAttribute("aria-disabled", "true");
  await app.press(LOOK);
  expect(app.runs()).toHaveLength(ran);
  // The person leaves and comes back. The engine refuses a second job in the paper.
  await app.press("Back to the project");
  await app.press("Send it");
  await app.fails(-32001, "a job runs there already", { command: "submit", folder: ROOT });
  expect(stands()).toHaveTextContent(/^Being made/);
  expect(within(pack()).queryByRole("alert")).toBeNull();
});

test("where an agent is at work in the paper, the page says that it has not looked yet", async () => {
  const app = await sending({}, there());
  const waiting = /^Waiting It has not started\. An AI agent runs bind in the same paper/;
  await app.press(LOOK);
  await app.waits();
  expect(stands()).toHaveTextContent(waiting);
  await app.finds();
  expect(stands()).toHaveTextContent(/^Done/);
  // The agent's tool changed a file, and the app looks by itself.
  await app.changes();
  expect(app.runs().at(-1)?.params.command).toBe("submit");
  await app.waits();
  expect(stands()).toHaveTextContent(waiting);
  await app.finds();
  expect(stands()).toHaveTextContent(/^Done/);
  // Nor is one being made before the tool has ended.
  await app.press(MAKE);
  await app.waits();
  expect(stands()).toHaveTextContent(waiting);
  await app.says({
    method: "job/begun",
    params: { id: (app.runs().at(-1) as { id: number }).id },
  });
  expect(stands()).toHaveTextContent(/^Being made The engine is making it/);
});

test("citations linked to Zotero are asked about, and plain ones are offered where it is not ready", async () => {
  const app = await sending();
  await app.user.click(
    screen.getByRole("switch", { name: /^Keep the citations linked to Zotero/ }),
  );
  const before = app.runs().length;
  await app.press(MAKE);
  const question = screen.getByRole("alertdialog", { name: /^Make the pack with citations/ });
  expect(question).toHaveTextContent("It downloads a filter from GitHub.");
  await app.press("Not now");
  expect(app.runs()).toHaveLength(before);
  await app.press(MAKE);
  await app.press("Yes, make it");
  await waitFor(() => expect(app.runs()).toHaveLength(before + 1));
  expect(app.runs().at(-1)?.params.values).toEqual({ json: true });
  const says = "`--offline` formats citations from references.bib instead.";
  await app.ends(
    "submit",
    stopped("zotero-not-ready", "Zotero is not running.", [{ says, values: { offline: true } }]),
    2,
  );
  await app.finds();
  expect(screen.getByText(says)).toHaveAttribute("data-from", "engine");
  await app.press("Make it with the citations as plain text");
  expect(app.runs().at(-1)?.params.values).toEqual({ json: true, offline: true });
  expect(screen.getByRole("button", { name: MAKE })).toHaveFocus();
});

test("text that is not saved is saved first, and where it cannot be, no pack is made", async () => {
  const save = vi.fn(async () => false);
  const app = await sending({ writing: typed(save) });
  expect(screen.getByText(/^There is text you typed and have not saved/)).toBeVisible();
  const before = app.runs().length;
  await app.press("Save and make the pack");
  expect(await screen.findByRole("alert")).toHaveTextContent(/so no pack was made/);
  expect(app.runs()).toHaveLength(before);
  save.mockResolvedValue(true);
  await app.press("Save and make the pack");
  await waitFor(() => expect(app.runs().at(-1)?.params.command).toBe("submit"));
});

test("one that is stopped as its folder is filled is not taken for a pack", async () => {
  const app = await sending({}, there());
  await app.press(MAKE);
  await app.reaches("pack");
  await app.press("Stop");
  await app.fails(-32800, "it was ended");
  await app.finds(without("part", ["manuscript.docx"]));
  expect(stands()).toHaveTextContent(/^To make again .* Use nothing that is in it\.$/);
});

test("one that is stopped as the paper is written leaves the pack as it was, and says what may have changed", async () => {
  const app = await sending({}, there());
  await app.press(MAKE);
  await app.reaches("write");
  await app.press("Stop");
  await app.fails(-32800, "it was ended");
  await app.finds();
  expect(stands()).toHaveTextContent(/^Done/);
  expect(listed("What is in the pack")).toContain("The paper: manuscript.docx");
  expect(screen.getByText(/^The build did not finish/)).toBeVisible();
});

test("an answer the app cannot read is said, and no part of it is shown", async () => {
  const app = await sending();
  await app.makes({ ...said({ findings: [FINDING] }), pack: { folder: PACK } });
  expect(screen.getByText(/^It ended, and the app cannot read what the engine says/)).toBeVisible();
  expect(screen.queryByText(FINDING.message)).toBeNull();
  // Which pack is there is what the engine finds, as ever.
  expect(stands()).toHaveTextContent(/^Not done There is no pack\./);
});

test("a file of a kind the app has no word for is still named", async () => {
  const files = [put("graphical-poster.png", "poster"), put("old.xml", null)];
  await sending({}, there({ files: [...files, put("manuscript.docx", "manuscript")] }));
  expect(listed("What is in the pack").map((one) => one?.trim())).toEqual([
    "The paper: manuscript.docx",
    "graphical-poster.png, old.xml",
  ]);
});

test("a folder that is not watched is said, and can be looked at from here", async () => {
  const app = await sending({ unwatched: true }, there());
  // It names the button that is here.
  expect(within(pack()).getByText(new RegExp(`changes, so press “${LOOK}”`))).toBeVisible();
  await app.press(LOOK);
  expect(stands()).toHaveTextContent(/^Being looked at/);
  await app.finds(EARLIER);
  expect(stands()).toHaveTextContent(/^To make again/);
});

test("a look that fails leaves the page unsure, with why, and another can be asked for", async () => {
  const app = await sending({}, there());
  await app.press(LOOK);
  await app.fails(-32002, "it ran past its time");
  expect(stands()).toHaveTextContent(/^Not known/);
  expect(within(pack()).getByRole("alert")).toHaveTextContent(
    "The engine could not say which pack is there.",
  );
  expect(screen.queryByRole("list", { name: "What is in the pack" })).toBeNull();
  await app.press(LOOK);
  await app.finds();
  expect(stands()).toHaveTextContent(/^Done/);
  expect(within(pack()).queryByRole("alert")).toBeNull();
});

test("a folder that Windows cannot show is said, with what Windows said", async () => {
  const documents = opens();
  documents.show.mockRejectedValueOnce({ code: "not-opened", quoted: "it is gone" });
  const app = await sending({ documents }, there());
  await app.press("Show the folder");
  expect(await screen.findByText("it is gone")).toHaveAttribute("data-from", "outside");
});

test("a copy of a Word file that was changed is named, and can be brought into the project", async () => {
  const app = await sending();
  const one = kept(`${ROOT}\\build`);
  await app.makes(said({ kept: [one] }));
  const copies = screen.getByRole("list", { name: "Copies of what was changed" });
  expect(within(copies).getByText(one.says)).toHaveAttribute("data-from", "engine");
  await app.press("Open the tool import");
  expect(heading()).toHaveTextContent("import");
  expect(screen.getByLabelText(/^document/)).toHaveValue(one.copy);
});

test("the pack is still there after another page, and is not another project's", async () => {
  const app = await sending();
  await app.makes(said(), there());
  await app.press("Back to the project");
  expect(heading()).toHaveTextContent("Your project");
  await app.press("Send it");
  // Somebody can have changed it since.
  expect(stands()).toHaveTextContent(/^Being looked at/);
  await app.finds();
  expect(stands()).toHaveTextContent(/^Done/);
  await app.press("Back to the project");
  await app.press("Open another project");
  const field = screen.getByLabelText(/^The project’s folder/);
  await app.user.clear(field);
  await app.user.type(field, "C:\\papers\\two");
  await app.press("Open the project");
  await app.ends("next", { ...NEXT, root: "C:\\papers\\two" });
  await app.ends("check", FOUND);
  await app.press("Send it");
  expect(screen.queryByRole("list", { name: "What is in the pack" })).toBeNull();
  await app.finds(NONE);
  expect(stands()).toHaveTextContent(/^Not done There is no pack/);
  expect(screen.queryByRole("list", { name: "What is in the pack" })).toBeNull();
});

test("an engine that makes no pack has no page for it", async () => {
  const commands = CAPABLE.commands.filter(({ name }) => name !== "submit");
  await ready({ document: { ...CAPABLE, commands } });
  expect(screen.queryByRole("button", { name: "Send it" })).toBeNull();
});

test("everyone can read it, and every word of it can be translated", async () => {
  const app = await sending();
  const look = async () => {
    const { violations } = await axe.run(app.view.container);
    expect(violations).toEqual([]);
    await act(() => i18n.changeLanguage(INVENTED));
    expect(notTranslated(app.view.container)).toEqual([]);
    await act(() => i18n.changeLanguage("en"));
  };
  await look();
  const kinds: (string | null)[] = [
    ...["manuscript", "marked-up", "supplement", "box", "title-page", "credit-statement"],
    ...["declarations", "abstract", "covering-letter", "response-letter", "journal-checklist"],
    ...["reporting", "figure", "alternative-text", "coauthor-verification", "latex-source"],
    ...["manifest", null],
  ];
  const files = kinds.map((one) => put(`${one}.md`, one));
  const since = ["changed", "missing", "unreadable"];
  await app.makes(
    said({
      not_packed: [{ kind: "abstract", says: "It is not written." }],
      before_sending: [{ code: "approval", says: "Ada has not approved it." }],
      kept: [kept(`${ROOT}\\build`)],
      mode_why: "A work is cited by its DOI.",
    }),
    there({ files }),
  );
  await look();
  const states = [
    ...[EARLIER, without("part"), without("unread"), there({ this_submission: false })],
    ...[there({ checked: null }), there({ version: "unknown", not_compared: [TEXT] })],
    there({ files: since.map((one) => put(`${one}.md`, null, one)) }, { unlisted: ["a.txt"] }),
  ];
  for (const one of states) {
    await app.press(LOOK);
    await app.finds(one);
    await look();
  }
  await app.press(LOOK);
  await app.fails(-32002, "it ran past its time");
  await look();
  await app.makes(REFUSED, NONE, 1);
  await look();
});
