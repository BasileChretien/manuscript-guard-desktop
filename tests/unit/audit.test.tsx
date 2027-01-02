import { act, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, describe, expect, test } from "vitest";
import { i18n } from "../../src/i18n/index.ts";
import {
  audited,
  auditing,
  CHECK,
  FOLDER,
  FOUND,
  kept,
  LOOKS_UP,
  label,
  MADE,
  opened,
  type Ready,
  radio,
  ready,
  reviewing,
  run,
  sent,
  WITH_AUDIT,
  words,
} from "../support/audit-page.tsx";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import { FILES } from "../support/shell.ts";

const WOULD_ASK = {
  ...{ gate: "G7", section: "References (G7)", code: "would-ask", severity: "info", key: "b" },
  message: "entry 1: would ask Crossref for doi:10.1000/invented.1",
};
/** The file of the version that is kept. */
const PAPER = "C:\\reviews\\Review A\\version-1\\theirs.pdf";
const TOLD = { ok: true, findings: [WOULD_ASK] };

const SCREENS: Record<string, () => Promise<Ready>> = {
  "the page before the person says whose it is": () => opened(),
  "the page where they try to go on without": async () => {
    const app = await opened();
    await app.press(words("audit.run"));
    return app;
  },
  "the form for somebody else's paper that is kept": () => reviewing(),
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
  "the start of a report that was saved and not opened": async () => {
    const app = await reviewing();
    await run(app);
    await app.ends({ json: FOUND });
    app.files.save.mockRejectedValueOnce({ code: "not-opened", quoted: "No program opens it." });
    await app.press(words("audit.save_draft"));
    await screen.findByText("No program opens it.");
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
  resolve(await FILES.make(null));
  await waitFor(() => expect(runs()).toHaveLength(1));
  expect(runs()[0].params).toMatchObject({
    folder: "C:/papers",
    values: { paper: ["C:/papers/one.docx"], commented: "C:/temp/audit.docx" },
  });
  expect(runs()[0].params.values).not.toHaveProperty("lookup");
  await ends({ json: FOUND });
  await press("Save the report as a PDF");
  expect(files.save).toHaveBeenLastCalledWith("report", "one - audit", null);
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
  expect(files.save).toHaveBeenLastCalledWith("report", "論文 - audit", null);
  // Closed without a place, nothing was saved and nothing is said.
  expect(screen.queryByText("It is saved.")).toBeNull();
  files.save.mockResolvedValueOnce(true);
  await press("Save a copy of the paper with comments");
  expect(files.save).toHaveBeenLastCalledWith("commented", "論文 - with comments", null);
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
  expect(files.save).toHaveBeenLastCalledWith("commented", "論文 - with comments", null);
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
    const { press } = await sent();
    await press("All tools");
    await press("Audit a paper");
    expect(radio("audit.whose.theirs")).toBeChecked();
    expect(label("audit.paper")).toHaveValue("C:/papers/theirs.pdf");
    expect(label("audit.keep.name")).toHaveValue("Review A");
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
    // One that was sent to them is kept first, and none is read by this.
    await app.user.click(radio("audit.whose.theirs"));
    expect(screen.queryByRole("button", { name: "Audit the paper" })).toBeNull();
  });

  test("holds for the paper as it is typed, and for what is named after it", async () => {
    const app = await auditing();
    await app.user.type(label("audit.paper"), "C:/papers/p.pdf{Enter}C:/papers/supplement.pdf");
    expect(radio("audit.whose.mine")).toBeChecked();
    await app.user.type(label("audit.paper"), "{Enter}C:/papers/figures.pdf");
    expect(radio("audit.whose.mine")).toBeChecked();
    // Written in capitals it is the same file.
    await app.user.clear(label("audit.paper"));
    await app.user.type(label("audit.paper"), "c:/PAPERS/p.pdf");
    expect(radio("audit.whose.mine")).toBeChecked();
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

  test("is audited in its folder, where the engine finds it, with its files there", async () => {
    const app = await reviewing();
    await run(app);
    expect(app.runs()[0].params).toEqual({
      command: "audit",
      folder: FOLDER,
      values: {
        paper: [FOLDER],
        json: true,
        ...{ pdf: "C:/temp/audit.pdf", report_draft: "C:/temp/draft.docx" },
      },
    });
    expect(app.files.make).toHaveBeenLastCalledWith(FOLDER);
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
    expect(screen.getByText(words("audit.quote_it"))).toBeInTheDocument();
    await app.press("Save the citations");
    expect(app.files.save).toHaveBeenLastCalledWith("cited", "theirs - citations", FOLDER);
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
    // Each place says which paper it is.
    const told = screen.getByText(/^Nothing was sent\./).parentElement;
    expect(told).toHaveTextContent(PAPER);
    await app.press("Look the references up now");
    expect(await screen.findByRole("alertdialog")).toHaveTextContent(PAPER);
    await app.press("Run it");
    await waitFor(() => expect(app.runs()).toHaveLength(2));
    const { folder, values } = app.runs()[1].params;
    expect(folder).toBe(FOLDER);
    expect(values).toMatchObject({ lookup: true, paper: [FOLDER] });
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
  });

  test("has the start of a report to save, which the person's own has not", async () => {
    const app = await reviewing();
    await run(app);
    expect(app.runs()[0].params.values).toMatchObject({ report_draft: "C:/temp/draft.docx" });
    await app.ends({ json: FOUND });
    expect(screen.getByText(words("audit.draft_is"))).toBeInTheDocument();
    await app.press("Start my report");
    expect(app.files.save).toHaveBeenCalledWith("draft", "theirs - my report", FOLDER);
    // Saved there, it is a file of the person's in the folder.
    app.view.unmount();
    const own = await audited();
    expect(own.runs()[0].params.values).not.toHaveProperty("report_draft");
    await own.ends({ json: FOUND });
    expect(screen.queryByRole("button", { name: "Start my report" })).toBeNull();
    expect(screen.queryByText(words("audit.draft_is"))).toBeNull();
  });

  test("has the start of a report saved, and is told where that could not be opened then", async () => {
    const app = await reviewing();
    await run(app);
    await app.ends({ json: FOUND });
    const notOpened = words("audit.faults.not-opened");
    app.files.save.mockRejectedValueOnce({ code: "not-opened", quoted: "No program opens it." });
    await app.press("Start my report");
    expect(await screen.findByRole("region", { name: notOpened })).toHaveTextContent(
      "No program opens it.",
    );
    expect(screen.getByText(notOpened, { selector: "[role=status]" })).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(words("audit.faults.not-saved"));
    // Once it is, what was said of the one before goes.
    app.files.save.mockResolvedValueOnce(true);
    await app.press("Start my report");
    expect(await screen.findByText("It is saved.")).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(notOpened);
  });

  test("does not take over where the start of a report on one's own was to go", async () => {
    const app = await auditing();
    await app.user.type(label("audit.paper"), "C:/papers/p.docx");
    await app.user.click(screen.getByText(words("audit.more")));
    await app.user.type(screen.getByLabelText(/^--report-draft/), "C:/papers/mine.md");
    await run(app);
    expect(app.runs()[0].params.values).toMatchObject({ report_draft: "C:/papers/mine.md" });
    await app.ends({ json: FOUND });
    // It is where the person said, and the app has none to save.
    expect(screen.queryByRole("button", { name: "Start my report" })).toBeNull();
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
    await app.user.type(label("audit.keep.place"), "C:/reviews");
    await app.press(words("audit.keep.run"));
    await app.tells(1, kept(MADE));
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
  expect(screen.queryByText(words("audit.quote_it"))).toBeNull();
});
