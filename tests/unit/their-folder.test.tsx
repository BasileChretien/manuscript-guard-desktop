import { act, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, describe, expect, test } from "vitest";
import { sizeIn } from "../../src/audit/Deleting.tsx";
import { dayOf } from "../../src/audit/keeping.ts";
import { inWords } from "../../src/audit/TheFolder.tsx";
import { i18n } from "../../src/i18n/index.ts";
import {
  auditing,
  FOLDER,
  FOUND,
  going,
  kept,
  label,
  MADE,
  opened,
  put,
  REVISED,
  type Ready,
  radio,
  ready,
  reviewing,
  run,
  sent,
  words,
} from "../support/audit-page.tsx";
import { INVENTED, notTranslated } from "../support/invented-language.ts";

/** The folder as Windows shows it. */
const IN = "C:\\reviews\\Review A";
const button = (key: string) => screen.getByRole("button", { name: words(key) });
const isShown = () => screen.queryByRole("heading", { level: 2, name: words("audit.held.title") });
const says = (key: string) => within(screen.getByRole("list", { name: words(key) }));

/** The question whether the paper goes, once all that would is listed. */
async function asking(app: Ready, more = {}) {
  await app.press(words("audit.held.sent"));
  await app.tells(app.folders().length || 1, going(more));
  return screen.findByRole("alertdialog", { name: words("audit.delete.ask") });
}
const NEITHER = { json: null, exit: 2 };
/** What the engine writes beside its answer. */
const writes = (app: Ready, text: string) => {
  const id = app.shell.latest.sent.map((one) => JSON.parse(one)).at(-1)?.id;
  return app.says({ method: "job/output", params: { id, stream: "stderr", text } });
};

const SCREENS: Record<string, () => Promise<Ready>> = {
  "the form that keeps a paper": () => sent(),
  "the form with something missing": async () => {
    const app = await auditing(undefined, "theirs");
    await put(app, "audit.keep.name", " ");
    await app.press(words("audit.keep.run"));
    return app;
  },
  "the papers that are kept already": async () => {
    const app = await ready(undefined, [FOLDER]);
    const menu = within(await screen.findByRole("navigation"));
    await app.user.click(menu.getByRole("button", { name: words("menu.audit") }));
    await app.user.click(radio("audit.whose.theirs"));
    return app;
  },
  "the question before a paper goes where OneDrive copies it": async () => {
    const app = await sent();
    app.their.copied.mockResolvedValue(true);
    await app.press(words("audit.keep.run"));
    await screen.findByRole("alertdialog");
    return app;
  },
  "a paper that was not kept": async () => {
    const app = await sent();
    await app.press(words("audit.keep.run"));
    await waitFor(() => expect(app.folders()).toHaveLength(1));
    await writes(app, "the folder is not empty\n");
    await app.ends(NEITHER);
    return app;
  },
  "a folder with all there is to say of it": () =>
    reviewing({
      ...REVISED,
      ...{ gone: ["version-1/s1.pdf"], other: ["my report.docx"], readings: ["readings/1.json"] },
      started: { ...MADE.started, repository: "C:/reviews" },
    }),
  "a folder whose list cannot be read": () =>
    reviewing(kept({ versions: null, since: null, unread: "line 1: this is no list" })),
  "the question whether the paper goes": async () => {
    const app = await reviewing();
    await asking(app, { repository: "C:/reviews", readings: ["readings/1.json"] });
    return app;
  },
  "a paper that is deleted": async () => {
    const app = await reviewing();
    await asking(app);
    await app.press(words("audit.delete.yes"));
    const left = [{ path: ".", why: "in use" }];
    await app.tells(3, going({ left, readings: ["readings/1.json"] }), 1);
    return app;
  },
  "a paper of which something is left": async () => {
    const app = await reviewing();
    await asking(app);
    await app.press(words("audit.delete.yes"));
    await app.tells(3, going({ left: [{ path: "version-1/theirs.pdf", why: "in use" }] }), 1);
    await app.tells(4, kept());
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

describe("a paper that a journal sent", () => {
  test("is kept in a folder that is made for it, before anything reads it", async () => {
    const app = await auditing(undefined, "theirs");
    // The app proposes a name that says nothing of the paper.
    const day = dayOf(new Date());
    expect(label("audit.keep.name")).toHaveValue(words("audit.keep.proposed", { day }));
    expect(screen.queryByLabelText(new RegExp(`^${words("audit.lookup")}`))).toBeNull();
    await put(app, "audit.paper", "C:/papers/theirs.pdf\nC:/papers/supplement.pdf");
    await put(app, "audit.keep.place", '"C:\\reviews"');
    await put(app, "audit.keep.name", "Review A");
    await app.press(words("audit.keep.run"));
    await waitFor(() => expect(app.folders()).toHaveLength(1));
    // From beside the folder: Windows deletes none that a program works in.
    expect(app.folders()[0].params).toEqual({
      command: "confidential",
      folder: "C:\\reviews",
      values: {
        ...{ verb: "start", folder: IN, json: true },
        paper: ["C:/papers/theirs.pdf", "C:/papers/supplement.pdf"],
      },
    });
    expect(app.runs()).toEqual([]);
    await app.tells(1, kept(MADE));
    expect(isShown()).toHaveFocus();
    expect(document.body).toHaveTextContent(IN);
    expect(screen.queryByRole("radiogroup", { name: words("audit.whose.ask") })).toBeNull();
    // What was chosen is where it was too, with no mark.
    expect(says("audit.held.copied").getByText("C:\\papers\\theirs.pdf")).toBeInTheDocument();
    expect(app.list.write).toHaveBeenLastCalledWith([FOLDER]);
  });

  test("needs a paper, a place and a name, each by the whole path", async () => {
    const app = await auditing(undefined, "theirs");
    await put(app, "audit.paper", "theirs.pdf");
    await put(app, "audit.keep.name", " ");
    await app.press(words("audit.keep.run"));
    expect(screen.getByRole("alert")).toHaveTextContent(words("form.wrong", { count: 3 }));
    expect(screen.getByText(/^This needs the whole path/)).toBeInTheDocument();
    expect(label("audit.paper")).toHaveFocus();
    expect(app.folders()).toEqual([]);
  });

  test("goes where OneDrive copies it only on a yes, and nothing is copied before", async () => {
    const app = await sent();
    app.their.copied.mockResolvedValue(true);
    await app.press(words("audit.keep.run"));
    const question = await screen.findByRole("alertdialog", {
      name: words("audit.keep.cloud.ask"),
    });
    expect(question).toHaveTextContent(IN);
    expect(app.their.copied).toHaveBeenLastCalledWith(IN);
    expect(app.folders()).toEqual([]);
    await app.press(words("audit.keep.cloud.no"));
    expect(app.folders()).toEqual([]);
    expect(label("audit.keep.place")).toHaveValue("C:/reviews");
    await app.press(words("audit.keep.run"));
    await app.press(words("audit.keep.cloud.yes"));
    await waitFor(() => expect(app.folders()).toHaveLength(1));
  });

  test("that is not kept is said in the engine's words, and is still named", async () => {
    const app = await SCREENS["a paper that was not kept"]?.();
    if (!app) throw new Error("there is no such screen");
    const why = screen.getByText(/the folder is not empty/);
    expect(why).toHaveAttribute("data-from", "engine");
    expect(label("audit.paper")).toHaveValue("C:/papers/theirs.pdf");
    expect(isShown()).toBeNull();
    // It can be tried in another place.
    await put(app, "audit.keep.name", "Review B");
    await app.press(words("audit.keep.run"));
    await app.tells(2, kept(MADE));
    expect(screen.queryByText(/the folder is not empty/)).toBeNull();
  });

  test("keeps what its numbers come from in the form, which was dropped with it", async () => {
    const app = await auditing();
    await put(app, "audit.paper", "C:/papers/theirs.pdf");
    await put(app, "audit.against", "C:/papers/results");
    await app.user.click(radio("audit.whose.theirs"));
    await put(app, "audit.keep.place", "C:/reviews");
    await app.press(words("audit.keep.run"));
    await app.tells(1, kept());
    expect(label("audit.against")).toHaveValue("C:/papers/results");
    // Another paper has others.
    await app.press(words("audit.held.leave"));
    expect(label("audit.against")).toHaveValue("");
    expect(label("audit.paper")).toHaveValue("");
    for (const one of ["mine", "theirs"]) expect(radio(`audit.whose.${one}`)).not.toBeChecked();
  });
});

describe("a paper that is kept", () => {
  test("is opened again from the list, from the first page or from a folder", async () => {
    const app = await ready(undefined, [FOLDER]);
    const list = await screen.findByRole("list", { name: words("recent.theirs.title") });
    await app.user.click(within(list).getByRole("button", { name: /^Review A/ }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(words("audit.title"));
    await waitFor(() => expect(app.folders()).toHaveLength(1));
    expect(screen.getByText(words("audit.keep.opening"))).toBeInTheDocument();
    const { folder, values } = app.folders()[0].params;
    expect({ folder, values }).toEqual({
      folder: "C:/reviews",
      values: { verb: "show", folder: FOLDER, json: true },
    });
    await app.tells(1, kept());
    expect(isShown()).toBeInTheDocument();
    await app.press(words("audit.held.leave"));
    await app.user.click(radio("audit.whose.theirs"));
    app.choose.folder.mockResolvedValueOnce("D:/other/B");
    await app.press(words("audit.keep.open"));
    await waitFor(() => expect(app.folders()).toHaveLength(2));
    expect(app.folders()[1].params).toMatchObject({ folder: "D:/other" });
  });

  test("that cannot be opened is said, and stays in the list for the person to take off", async () => {
    const app = await ready(undefined, [FOLDER]);
    await app.user.click(await screen.findByRole("button", { name: /^Review A/ }));
    await waitFor(() => expect(app.folders()).toHaveLength(1));
    await writes(app, "it is not marked\n");
    await app.ends(NEITHER);
    expect(screen.getByText(/it is not marked/)).toHaveAttribute("data-from", "engine");
    await app.user.click(radio("audit.whose.theirs"));
    await app.press(/^Take off the list/);
    expect(app.list.write).toHaveBeenLastCalledWith([]);
  });

  test("is read by hand where its list cannot be, and the mark holds all the same", async () => {
    const app = await reviewing(kept({ versions: null, unread: "line 1: this is no list" }));
    expect(screen.getByText("line 1: this is no list")).toHaveAttribute("data-from", "engine");
    await app.press(words("audit.run"));
    expect(label("audit.paper")).toHaveFocus();
    await put(app, "audit.paper", `${FOLDER}/version-1/theirs.docx`);
    await run(app);
    expect(app.runs()[0].params).toMatchObject({
      folder: FOLDER,
      values: { paper: [`${FOLDER}/version-1/theirs.docx`] },
    });
    expect(app.files.make).toHaveBeenLastCalledWith(FOLDER);
  });

  test("has what was found of another one said nowhere on its page", async () => {
    const app = await reviewing();
    await run(app);
    await app.ends({ json: FOUND });
    expect(screen.getByText("the rows add up to 119")).toBeInTheDocument();
    await app.press(words("audit.held.leave"));
    expect(screen.queryByText("the rows add up to 119")).toBeNull();
    await app.user.click(radio("audit.whose.theirs"));
    app.choose.folder.mockResolvedValueOnce("C:/reviews/Review B");
    await app.press(words("audit.keep.open"));
    await app.tells(2, kept({ folder: "C:/reviews/Review B" }));
    expect(screen.queryByText("the rows add up to 119")).toBeNull();
    expect(screen.queryByRole("button", { name: "Start my report" })).toBeNull();
  });

  test("shows a file the person saved there, and none of the app's own", async () => {
    const app = await reviewing();
    await run(app);
    await app.ends({ json: FOUND });
    app.files.save.mockResolvedValueOnce(true);
    await app.press("Start my report");
    // The person wrote in one of the app's: it has become theirs.
    const [report, draft] = ["audit.pdf", "draft.docx"].map(
      (one) => `manuscript-guard-audit-4x/${one}`,
    );
    app.their.ours.mockResolvedValueOnce([report ?? ""]);
    await app.tells(2, kept({ other: ["my report.docx", report ?? "", draft ?? ""] }));
    const others = await waitFor(() => says("audit.held.other").getAllByRole("listitem"));
    expect(others.map((one) => one.textContent)).toEqual([
      ...["my report.docx", "manuscript-guard-audit-4x\\draft.docx"],
    ]);
    expect(app.their.ours).toHaveBeenLastCalledWith(FOLDER);
    // What making the folder left to the person is still said.
    expect(
      screen.getByText(words("audit.held.claude_code"), { selector: "summary" }),
    ).toBeVisible();
  });

  test("names all of them where nothing can tell the app's own", async () => {
    const app = await sent();
    app.their.ours.mockRejectedValueOnce(new Error("no such folder"));
    await app.press(words("audit.keep.run"));
    await app.tells(1, kept({ other: ["manuscript-guard-audit-4x/draft.md"] }));
    const others = await waitFor(() => says("audit.held.other").getAllByRole("listitem"));
    expect(others).toHaveLength(1);
  });

  test("has the files of an audit noted once it has ended, and before any of them goes", async () => {
    const app = await reviewing();
    const noting = Promise.withResolvers<void>();
    app.files.note.mockReturnValueOnce(noting.promise);
    await run(app);
    expect(app.files.note).not.toHaveBeenCalled();
    await app.ends({ json: FOUND });
    await waitFor(() => expect(app.files.note).toHaveBeenCalledTimes(1));
    await app.press(words("audit.held.sent"));
    expect(app.files.drop).not.toHaveBeenCalled();
    await act(async () => noting.resolve());
    await waitFor(() => expect(app.files.drop).toHaveBeenCalledTimes(1));
    await app.tells(2, going());
    await app.press(words("audit.delete.no"));
    await app.tells(3, kept());
    // One that stops or fails has files too, and the next does not wait for ever.
    app.files.note.mockRejectedValueOnce(new Error("the disk is full"));
    await run(app, 2);
    await app.ends(NEITHER);
    await run(app, 3);
    expect(app.files.make).toHaveBeenCalledTimes(3);
  });

  test("the files of the last audit are not noted again after one that got no folder", async () => {
    const app = await reviewing();
    await run(app);
    await app.ends({ json: FOUND });
    await waitFor(() => expect(app.files.note).toHaveBeenCalledTimes(1));
    // The person writes in its draft. Then the folder of the paper is not where it was.
    app.files.make.mockRejectedValueOnce(new Error("no such folder"));
    await run(app, 2);
    await app.ends(NEITHER);
    await run(app, 3);
    expect(app.files.make).toHaveBeenCalledTimes(3);
    expect(app.files.note).toHaveBeenCalledTimes(1);
  });

  test.each([
    ["not opened", "not-opened", 2],
    ["not saved", "not-saved", 1],
  ])(
    "is looked at again after a report that was %s only where it is there",
    async (_, code, looks) => {
      const app = await reviewing();
      await run(app);
      await app.ends({ json: FOUND });
      app.files.save.mockRejectedValueOnce({ code, quoted: "This is why." });
      await app.press("Start my report");
      await screen.findByText("This is why.");
      await waitFor(() => expect(app.folders()).toHaveLength(looks));
    },
  );

  test("is asked about at once where the app still looks at what was saved there", async () => {
    const app = await reviewing();
    await run(app);
    await app.ends({ json: FOUND });
    app.files.save.mockResolvedValueOnce(true);
    await app.press("Start my report");
    await waitFor(() => expect(app.folders()).toHaveLength(2));
    await app.press(words("audit.held.sent"));
    // The engine takes one job of a place at a time, so this waits for the other.
    expect(app.folders()).toHaveLength(2);
    await app.tells(2, kept());
    await app.tells(3, going());
    expect(await screen.findByRole("alertdialog")).toHaveTextContent(words("audit.delete.says"));
  });

  test("warns of the git repository it is in, and gives the rules for Claude Code", async () => {
    await reviewing({ ...kept(), started: { ...MADE.started, repository: "C:/reviews" } });
    const warning = screen.getByText(new RegExp(words("audit.held.repository").slice(0, 30)));
    expect(warning).toHaveTextContent("C:\\reviews");
    expect(screen.getByText('"Read(//c/reviews/Review A/**)"')).toBeInTheDocument();
  });
});

describe("what comes with the next round", () => {
  const add = async (app: Ready) => {
    await app.user.click(screen.getByText(words("audit.add.title")));
    await put(app, "audit.add.version", "C:/downloads/v2.docx");
    await put(app, "audit.add.letter", "C:/downloads/letter.docx");
    await put(app, "audit.add.comments", "C:/mine/comments.md");
    await app.press(words("audit.add.run"));
  };

  test("is added to the folder, and the two versions are then compared", async () => {
    const app = await reviewing();
    await add(app);
    await waitFor(() => expect(app.folders()).toHaveLength(2));
    expect(app.folders()[1].params.values).toEqual({
      ...{ verb: "add", folder: FOLDER, json: true },
      version: ["C:/downloads/v2.docx"],
      letter: "C:/downloads/letter.docx",
      comments: "C:/mine/comments.md",
    });
    const copied_from = ["C:/downloads/v2.docx"];
    await app.tells(2, { ...REVISED, added: { version: 2, copied_from } });
    expect(button("audit.again.run")).toBeInTheDocument();
    const versions = within(screen.getByRole("list", { name: words("audit.held.versions") }));
    expect(versions.getAllByRole("listitem")).toHaveLength(2);
    expect(versions.getByText("version-2\\letter.docx")).toBeInTheDocument();
    expect(label("audit.add.version")).toHaveValue("");
    // Each file that was copied is still where it was.
    expect(says("audit.held.copied").getAllByRole("listitem")).toHaveLength(2);
  });

  test("is asked of the engine only as far as it is named", async () => {
    const app = await reviewing();
    await app.user.click(screen.getByText(words("audit.add.title")));
    expect(button("audit.add.run")).toHaveAttribute("aria-disabled", "true");
    // As "Copy as path" of Windows gives it.
    await put(app, "audit.add.letter", ' "C:/downloads/letter.docx" ');
    await put(app, "audit.add.comments", "  ");
    await app.press(words("audit.add.run"));
    await waitFor(() => expect(app.folders()).toHaveLength(2));
    expect(app.folders()[1].params.values).toEqual({
      ...{ verb: "add", folder: FOLDER, json: true },
      letter: "C:/downloads/letter.docx",
    });
  });

  test("that the engine refuses is said, and stays in the form", async () => {
    const app = await reviewing();
    await add(app);
    await waitFor(() => expect(app.folders()).toHaveLength(2));
    await writes(app, "letter.docx is there already\n");
    await app.ends(NEITHER);
    expect(screen.getByText(/letter\.docx is there already/)).toBeInTheDocument();
    expect(label("audit.add.version")).toHaveValue("C:/downloads/v2.docx");
    expect(isShown()).toBeInTheDocument();
  });
});

describe("once the review is sent", () => {
  test("all that would go is listed first, and a no deletes nothing", async () => {
    const app = await reviewing();
    const question = await asking(app, { repository: "C:/reviews" });
    expect(app.folders().at(-1).params.values).toEqual({
      ...{ verb: "delete", folder: FOLDER, dry_run: true, json: true },
    });
    const files = within(question).getAllByRole("listitem");
    expect(files.map((one) => one.textContent)).toEqual([
      "confidential-paper.yaml (300 bytes)",
      "version-1\\theirs.pdf (2.5 MB)",
    ]);
    expect(question).toHaveTextContent("2 files, 2.5 MB:");
    for (const one of ["says", "beyond"]) {
      expect(question).toHaveTextContent(words(`audit.delete.${one}`));
    }
    expect(question).toHaveTextContent("C:\\reviews");
    // The app's own files there went before all was listed.
    expect(app.files.drop).toHaveBeenLastCalledWith(FOLDER);
    await app.press(words("audit.delete.no"));
    // What the person wrote in the app's files is theirs now, and is named.
    await app.tells(3, kept({ other: ["manuscript-guard-audit-4x/draft.md"] }));
    expect(app.folders()[2].params.values).toEqual({ verb: "show", folder: FOLDER, json: true });
    await waitFor(() => expect(says("audit.held.other").getAllByRole("listitem")).toHaveLength(1));
    expect(isShown()).toBeInTheDocument();
  });

  test("it is deleted on the person's own yes to that very list, and nothing of it stays", async () => {
    const app = await reviewing();
    await run(app);
    await app.ends({ json: FOUND });
    await asking(app);
    await app.press(words("audit.delete.yes"));
    await waitFor(() => expect(app.folders()).toHaveLength(3));
    expect(app.folders()[2].params.values).toEqual({
      ...{ verb: "delete", folder: FOLDER, agreed: "one", json: true },
    });
    await app.tells(3, going({ deleted: true }));
    expect(document.body).toHaveTextContent(words("audit.delete.gone", { count: 2 }));
    expect(isShown()).toBeNull();
    expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
    expect(screen.queryByText("the rows add up to 119")).toBeNull();
    expect(app.list.write).toHaveBeenLastCalledWith([]);
    // It is not said of the next paper.
    await app.user.click(radio("audit.whose.theirs"));
    app.choose.folder.mockResolvedValueOnce("C:/reviews/Review B");
    await app.press(words("audit.keep.open"));
    expect(document.body).not.toHaveTextContent(words("audit.delete.gone", { count: 2 }));
  });

  test("what changed since the list is asked about anew, and the first yes is not for it", async () => {
    const app = await reviewing();
    await asking(app);
    await app.press(words("audit.delete.yes"));
    await waitFor(() => expect(app.folders()).toHaveLength(3));
    await app.ends(NEITHER);
    await app.tells(4, going({ fingerprint: "two" }));
    const again = await screen.findByRole("alertdialog", { name: words("audit.delete.ask") });
    expect(again).toHaveTextContent(words("audit.delete.changed"));
    await app.press(words("audit.delete.yes"));
    await waitFor(() => expect(app.folders()).toHaveLength(5));
    expect(app.folders()[4].params.values).toMatchObject({ agreed: "two" });
  });

  test("where the engine ends as it deletes, it is not said that nothing was deleted", async () => {
    const app = await reviewing();
    await asking(app);
    await app.press(words("audit.delete.yes"));
    await waitFor(() => expect(app.folders()).toHaveLength(3));
    await app.says({ id: app.folders()[2].id, error: { code: -32603, message: "no disk" } });
    const [mark] = going().files;
    await app.tells(4, going({ fingerprint: "two", files: mark ? [mark] : [] }));
    const again = await screen.findByRole("alertdialog", { name: words("audit.delete.ask") });
    expect(again).toHaveTextContent(words("audit.delete.stopped"));
    expect(again).not.toHaveTextContent(words("audit.delete.changed"));
    await app.press(words("audit.delete.yes"));
    await waitFor(() => expect(app.folders()).toHaveLength(5));
    await app.says({ id: app.folders()[4].id, error: { code: -32603, message: "no disk" } });
    // Nor where what is left cannot be listed.
    await waitFor(() => expect(app.folders()).toHaveLength(6));
    await app.ends(NEITHER);
    expect(await screen.findByText(words("audit.delete.half"))).toBeInTheDocument();
    expect(screen.queryByText(words("audit.delete.failed"))).toBeNull();
  });

  test("what the engine refuses for another reason is said, and is not asked for ever", async () => {
    const app = await reviewing();
    await asking(app);
    await app.press(words("audit.delete.yes"));
    await waitFor(() => expect(app.folders()).toHaveLength(3));
    await writes(app, "it is on a computer that is away\n");
    await app.ends(NEITHER);
    await app.tells(4, going());
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByText(/on a computer that is away/)).toHaveAttribute("data-from", "engine");
    expect(isShown()).toBeInTheDocument();
  });

  test("a file that is open elsewhere is named, and it can be deleted again", async () => {
    const app = await SCREENS["a paper of which something is left"]?.();
    if (!app) throw new Error("there is no such screen");
    expect(says("audit.delete.left").getByText("version-1\\theirs.pdf")).toBeInTheDocument();
    expect(isShown()).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(words("audit.delete.gone", { count: 2 }));
    await app.press(words("audit.delete.again"));
    await app.tells(5, going());
    await app.press(words("audit.delete.yes"));
    await app.tells(6, going({ deleted: true }));
    expect(isShown()).toBeNull();
    expect(screen.queryByRole("list", { name: words("audit.delete.left") })).toBeNull();
  });

  test("a folder that a program is in stays, empty, and the paper is said to be gone", async () => {
    await SCREENS["a paper that is deleted"]?.();
    expect(document.body).toHaveTextContent(words("audit.delete.emptied", { count: 2 }));
    expect(document.body).toHaveTextContent(words("audit.delete.empty"));
    expect(document.body).toHaveTextContent(IN);
    expect(screen.getByText("in use")).toHaveAttribute("data-from", "outside");
    expect(isShown()).toBeNull();
  });

  test("what a model on this computer said of it is listed in the folder, apart from the rest", async () => {
    await SCREENS["a folder with all there is to say of it"]?.();
    expect(says("audit.held.readings").getAllByRole("listitem")).toHaveLength(1);
    expect(says("audit.held.readings").getByText("readings\\1.json")).toBeInTheDocument();
    expect(says("audit.held.other").queryByText("readings\\1.json")).toBeNull();
  });

  test("where a model read it, what its program can keep is said before the yes and after it", async () => {
    const app = await reviewing();
    const readings = ["readings/1.json"];
    expect(await asking(app, { readings })).toHaveTextContent(words("audit.delete.model"));
    await app.press(words("audit.delete.yes"));
    await app.tells(3, going({ deleted: true, readings }));
    expect(document.body).toHaveTextContent(words("audit.delete.gone", { count: 2 }));
    expect(document.body).toHaveTextContent(words("audit.delete.model"));
  });

  test("where none read it, nothing is said of a model", async () => {
    const app = await reviewing();
    expect(screen.queryByText(words("audit.held.readings"))).toBeNull();
    expect(await asking(app)).not.toHaveTextContent(words("audit.delete.model"));
    await app.press(words("audit.delete.yes"));
    await app.tells(3, going({ deleted: true }));
    expect(document.body).not.toHaveTextContent(words("audit.delete.model"));
  });

  test("nothing is asked while the paper is read, nor by a second press", async () => {
    const app = await reviewing();
    await run(app);
    expect(button("audit.held.sent")).toHaveAttribute("aria-disabled", "true");
    await app.user.click(button("audit.held.sent"));
    expect(app.files.drop).not.toHaveBeenCalled();
    await app.ends({ json: FOUND });
    await app.user.dblClick(button("audit.held.sent"));
    await waitFor(() => expect(app.folders()).toHaveLength(2));
    // The files of that audit went, and the page says so.
    expect(screen.getByText(words("audit.files_went"))).toBeInTheDocument();
    await act(async () => {});
    expect(app.folders()).toHaveLength(2);
  });
});

test("nothing leads to it where the engine keeps no paper", async () => {
  const { WITH_AUDIT } = await import("../support/audit-page.tsx");
  const commands = WITH_AUDIT.commands.filter(({ name }) => name !== "confidential");
  await ready({ ...WITH_AUDIT, commands }, [FOLDER]);
  await screen.findByRole("heading", { level: 1, name: words("ready.title") });
  expect(screen.queryByRole("list", { name: words("recent.theirs.title") })).toBeNull();
  expect(screen.queryByRole("button", { name: words("menu.audit") })).toBeNull();
});

test("the page says whose paper it is about before one is kept, and has no folder", async () => {
  await opened();
  expect(isShown()).toBeNull();
  expect(screen.queryByRole("button", { name: words("audit.keep.open") })).toBeNull();
});

test("a size is said in the person's language, in a unit that is short", () => {
  expect(sizeIn("en", 0)).toBe("0 bytes");
  expect(sizeIn("en", 1)).toBe("1 byte");
  expect(sizeIn("en", 999)).toBe("999 bytes");
  expect(sizeIn("en", 1000)).toBe("1 kB");
  expect(sizeIn("en", 1_250_000)).toBe("1.3 MB");
  expect(sizeIn("en", 3_000_000_000_000)).toBe("3,000 GB");
  expect(sizeIn("fr", 1_250_000)).toMatch(/1,3\sMo/);
});

test("a day is said in the person's language, and what is none as it is", () => {
  expect(inWords("2026-12-31", "en")).toBe("December 31, 2026");
  expect(inWords("2026-12-31", "fr")).toBe("31 décembre 2026");
  expect(inWords("some day", "en")).toBe("some day");
});
