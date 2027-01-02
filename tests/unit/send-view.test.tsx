import "vscode-jsonrpc/node";
import { act, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, expect, test, vi } from "vitest";
import { i18n } from "../../src/i18n/index.ts";
import type { Writing } from "../../src/write/writing.ts";
import { kept } from "../support/build.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import { JOURNAL_COMMAND, told } from "../support/journal.ts";
import { FOUND, NEXT, ready } from "../support/respond-page.tsx";
import {
  CAPABLE,
  FINDING,
  PACK,
  PAPER,
  packed,
  REFUSED,
  ROOT,
  STALE,
  said,
  stopped,
} from "../support/send.ts";
import { noWriting } from "../support/shell.ts";

const MAKE = "Make the pack";
const FOUND_OLD = { ...FOUND, findings: [STALE] };

type Given = Parameters<typeof ready>[0];

/** The app at the page "Send it" of a project that was opened, once it was checked. */
async function sending(given: Given = {}, found: object = FOUND) {
  const app = await ready({ document: CAPABLE, ...given });
  // The folder is watched under its own name by now, and is read once more.
  if (found !== FOUND) {
    await app.changes();
    await app.ends("check", found);
    await app.ends("next", NEXT);
  }
  await app.press("Send it");
  const reaches = (step: string) =>
    app.says({
      method: "job/step",
      params: { id: (app.runs().at(-1) as { id: number }).id, step, done: 0, total: 0 },
    });
  /** Has the pack made, and says of it what the engine does. */
  const makes = async (json: object, exit = 0) => {
    await app.press(MAKE);
    await waitFor(() => expect(app.runs().at(-1)?.params.command).toBe("submit"));
    await reaches((json as { pack: unknown }).pack ? "pack" : "check");
    await app.ends("submit", json, exit);
  };
  /** The app looks at the project once a document was written. */
  const looks = async (json: object = FOUND) => {
    await app.ends("check", json);
    await app.ends("next", NEXT);
  };
  return { ...app, reaches, makes, looks };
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
  await app.makes(said());
  await app.looks();
  // Each command of the engine that the page ran.
  const ran = new Set(app.runs().map(({ params }) => params.command));
  expect([...ran].toSorted()).toEqual(["check", "next", "submit"]);
  const buttons = within(pack())
    .getAllByRole("button")
    .map((one) => one.textContent);
  expect(buttons).toEqual([MAKE, "Show the folder"]);
});

test("a pack is made with its citations as plain text, and its folder is shown", async () => {
  const documents = opens();
  const app = await sending({ documents });
  expect(stands()).toHaveTextContent(/^Not known/);
  expect(stands()).toHaveTextContent(
    /cannot tell whether there is a pack of the paper as it is now/,
  );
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

test("a pack is done once a check made after it has nothing against it, and no longer once a word is changed", async () => {
  const app = await sending({}, FOUND_OLD);
  expect(stands()).toHaveTextContent(/^To make again/);
  await app.makes(said());
  // What the check before it found is not of this one.
  expect(stands()).toHaveTextContent(/^Being checked/);
  await app.looks();
  expect(stands()).toHaveTextContent(/^Done/);
  expect(screen.getByText(/^The pack is made\. Read what is in it/)).toBeVisible();
  await app.changes();
  expect(stands()).toHaveTextContent(/^Being checked/);
  await app.looks(FOUND_OLD);
  expect(stands()).toHaveTextContent(/^To make again/);
  expect(stands()).toHaveTextContent(STALE.message);
  // What is said of how it was made does not say the other thing.
  expect(screen.queryByText(/^The pack is made\. Read what is in it/)).toBeNull();
  expect(screen.getByText(/^A pack was made, and the paper has changed since/)).toBeVisible();
});

test("a pack of an earlier version is said so though the app did not make it, with where it is", async () => {
  await sending({}, FOUND_OLD);
  expect(stands()).toHaveTextContent(/^To make again/);
  expect(within(stands()).getByText(STALE.message)).toHaveAttribute("data-from", "engine");
  // One that was made in another way is made again in that way, which this page's button is not.
  expect(within(stands()).getByText(STALE.hint)).toHaveAttribute("data-from", "engine");
  expect(within(stands()).getByText("build\\submission")).toHaveAttribute("data-from", "engine");
  // It is the one the journal may have.
  expect(within(pack()).getByText(/keep a copy of its folder first/)).toBeVisible();
});

test("a rule that is broken makes no pack, and the page says which", async () => {
  const app = await sending();
  await app.makes({ ...REFUSED, earlier_pack: PACK }, 1);
  expect(stands()).toHaveTextContent(/^Not done/);
  expect(stands()).toHaveTextContent(/The one that was made before is still there/);
  expect(screen.getByText("No pack was made. Why is said below.")).toBeVisible();
  expect(listed("Why there is none")).toEqual([
    "1 failing. It is not assembled while anything is outstanding.",
  ]);
  expect(screen.getByText(FINDING.message)).toHaveAttribute("data-from", "engine");
  // One that is made without its checks is not to be sent, so this page offers none.
  expect(pack()).not.toHaveTextContent("--skip-checks");
  expect(screen.queryByRole("list", { name: "What is in the pack" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Show the folder" })).toBeNull();
  expect(app.runs().at(-1)?.params.values).not.toHaveProperty("skip_checks");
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
  );
  expect(listed("What is not in it, and why")).toEqual([absent]);
  expect(listed("Before you send it")).toEqual([approval]);
  expect(screen.getByText(approval)).toHaveAttribute("data-from", "engine");
  expect(screen.getByText("A work is cited by its DOI.")).toBeVisible();
});

test("a pack that something went wrong with is not done", async () => {
  const app = await sending();
  const error = { code: "unexpected", says: "the engine failed", instead: [] };
  await app.makes(said({ ok: false, error }), 1);
  await app.looks();
  expect(stands()).toHaveTextContent(/^Not done/);
  expect(screen.getByText(/^A pack was made, and the engine says not to send it/)).toBeVisible();
  expect(listed("Why it is not to be sent")).toEqual(["the engine failed"]);
  expect(screen.getByText(/^Nothing listed below must be fixed now/)).toBeVisible();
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
  const app = await sending();
  await app.press(MAKE);
  await app.reaches("pack");
  await app.press("Stop");
  await app.fails(-32800, "it was ended");
  expect(stands()).toHaveTextContent(/^To make again/);
  expect(stands()).toHaveTextContent(
    /can hold a part of one, or still the whole of the one before, and the app cannot tell which/,
  );
  await app.looks();
  expect(stands()).toHaveTextContent(/^To make again/);
});

test("one that is stopped as the paper is written leaves the pack as it was, and says what may have changed", async () => {
  const app = await sending({}, FOUND_OLD);
  await app.press(MAKE);
  await app.reaches("write");
  await app.press("Stop");
  await app.fails(-32800, "it was ended");
  expect(stands()).toHaveTextContent(STALE.message);
  expect(screen.getByText(/^The build did not finish/)).toBeVisible();
});

test("a second one that is stopped before anything is written takes back nothing that is so", async () => {
  const app = await sending();
  await app.makes(said());
  await app.looks();
  await app.press(MAKE);
  await app.reaches("check");
  await app.press("Stop");
  await app.fails(-32800, "it was ended");
  // The app made one, and no longer knows which files it has.
  expect(stands()).toHaveTextContent(/^Not known/);
  expect(stands()).not.toHaveTextContent(/made no pack|no pack was made/i);
});

test("an answer the app cannot read is said, and is no pack", async () => {
  const app = await sending();
  await app.makes({ ...said({ findings: [FINDING] }), pack: { folder: PACK } });
  expect(stands()).toHaveTextContent(/^Not known/);
  expect(screen.getByText(/^It ended, and the app cannot read what the engine says/)).toBeVisible();
  expect(screen.queryByRole("list", { name: "What is in the pack" })).toBeNull();
  // No part of it is shown as if it were all.
  expect(screen.queryByText(FINDING.message)).toBeNull();
});

test("a file of a kind the app has no word for is still named", async () => {
  const app = await sending();
  const files = [packed("graphical-poster.png", "poster"), packed("manuscript.docx", "manuscript")];
  await app.makes(said({ pack: { folder: PACK, checked: true, files } }));
  expect(listed("What is in the pack").map((one) => one?.trim())).toEqual([
    "The paper: manuscript.docx",
    "graphical-poster.png",
  ]);
});

test("a folder that is not watched is said, and can be looked at from here", async () => {
  const app = await sending({ unwatched: true });
  await app.makes(said());
  await app.looks();
  expect(stands()).toHaveTextContent(/^Done/);
  expect(within(pack()).getByText(/cannot tell when a file in this folder changes/)).toBeVisible();
  const before = app.runs().length;
  await app.press("Check again");
  await waitFor(() => expect(app.runs()).toHaveLength(before + 1));
  expect(stands()).toHaveTextContent(/^Done/);
});

test("a check that fails after it leaves the page unsure, and another can be asked for", async () => {
  const app = await sending();
  await app.makes(said());
  await app.fails(-32002, "it ran past its time");
  await app.ends("next", NEXT);
  expect(stands()).toHaveTextContent(/^Not known/);
  expect(stands()).toHaveTextContent(/could not check the project since/);
  await app.press("Check again");
  await app.looks();
  expect(stands()).toHaveTextContent(/^Done/);
});

test("a folder that Windows cannot show is said, with what Windows said", async () => {
  const documents = opens();
  documents.show.mockRejectedValueOnce({ code: "not-opened", quoted: "it is gone" });
  const app = await sending({ documents });
  await app.makes(said());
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
  await app.makes(said());
  await app.looks();
  await app.press("Back to the project");
  expect(heading()).toHaveTextContent("Your project");
  await app.press("Send it");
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
  expect(stands()).toHaveTextContent(/^Not known/);
  expect(screen.queryByRole("list", { name: "What is in the pack" })).toBeNull();
});

test("the line of the journal leads to its rules, and they lead back", async () => {
  const commands = [...CAPABLE.commands, JOURNAL_COMMAND];
  const app = await ready({ document: { ...CAPABLE, commands } });
  await app.press("Send it");
  await app.ends("journal", told());
  const journal = line().getByRole("region", { name: "The journal and its rules" });
  expect(journal).toHaveTextContent(/1 rule is not confirmed by anybody/);
  // It is read with nothing that would write.
  expect(app.runs().at(-1)?.params).toMatchObject({
    command: "journal",
    values: { json: true },
  });
  await app.press("See its rules");
  await app.ends("journal", told());
  expect(heading()).toHaveTextContent("The journal and its rules");
  expect(heading()).toHaveFocus();
  await app.press("Back to “Send it”");
  expect(heading()).toHaveTextContent("Send it");
});

test("an engine that cannot be told of a rule has no line for the journal", async () => {
  await sending();
  expect(screen.queryByText("The journal and its rules")).toBeNull();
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
  const kinds = [
    ...["manuscript", "marked-up", "supplement", "box", "title-page", "credit-statement"],
    ...["declarations", "abstract", "covering-letter", "response-letter", "journal-checklist"],
    ...["reporting", "figure", "alternative-text", "coauthor-verification", "latex-source"],
    ...["manifest", "a kind of a later engine"],
  ];
  await app.makes(
    said({
      pack: { folder: PACK, checked: true, files: kinds.map((one) => packed(`${one}.md`, one)) },
      not_packed: [{ kind: "abstract", says: "It is not written." }],
      before_sending: [{ code: "approval", says: "Ada has not approved it." }],
      kept: [kept(`${ROOT}\\build`)],
      mode_why: "A work is cited by its DOI.",
    }),
  );
  await look();
  await app.looks(FOUND_OLD);
  await look();
  await app.makes(REFUSED, 1);
  await look();
});
