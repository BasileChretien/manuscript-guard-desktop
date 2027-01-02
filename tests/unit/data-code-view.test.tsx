import "vscode-jsonrpc/node";
import { act, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, expect, test, vi } from "vitest";
import { i18n } from "../../src/i18n/index.ts";
import type { Writing } from "../../src/write/writing.ts";
import {
  ABLE,
  AGES,
  ARCHIVE,
  CODES,
  exitOf,
  halted,
  held,
  MADE_UP,
  made,
  NO_LICENCE_FILE,
  NO_LOCK,
  NO_REQUEST,
  planned,
  REGISTER,
  WHOSE,
} from "../support/data-code.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import { ready } from "../support/respond-page.tsx";
import { CAPABLE } from "../support/send.ts";
import { noWriting } from "../support/shell.ts";

type Plan = ReturnType<typeof planned>;
type Given = Parameters<typeof ready>[0];

/** The app at the page "Send it", once the engine has said this of what the file would hold. */
async function sending(plan: Plan = planned(), given: Given = {}) {
  const app = await ready({ document: ABLE, ...given });
  await app.press("Send it");
  /** What the engine was asked to do with the data and the code. */
  const asked = () =>
    app
      .runs()
      .filter(({ params }) => ["package", "set"].includes(params.command))
      .map(({ params }) => params.values);
  const plans = (now: Plan) => app.ends("package", now, exitOf(now));
  /** The engine ends what it was to write with this, and the project says this after it. */
  const writes = async (exit: number, now: Plan, said = "") => {
    await waitFor(() => expect(app.runs().at(-1)?.params.command).toBe("set"));
    if (said) await app.prints(said);
    await app.ends("set", null, exit);
    await plans(now);
  };
  await plans(plan);
  return { ...app, asked, plans, writes };
}
const region = (name: string) => screen.getByRole("region", { name });
const line = () => region("Data and code");
const stands = () => within(line()).getAllByRole("status")[0] as HTMLElement;
const button = (name: string, within_ = line()) => within(within_).getByRole("button", { name });
/** What the findings of a list say. */
const listed = (name: string) =>
  within(within(line()).getByRole("list", { name }))
    .getAllByRole("listitem")
    .map((one) => one.querySelector(".finding-says")?.textContent);
const said = (name: string) => within(region(name)).getAllByRole("status")[0];

const PLAN = { json: true, dry_run: true };
const sets = (setting: string, ...value: string[]) => ({ key: `package.${setting}`, value });

/** A paper's text of which something is not saved. */
const unsaved = (save: () => Promise<boolean>) => {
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

test("the line comes after the pack, and nothing is written or made before a press", async () => {
  const { asked } = await sending();
  const lines = screen.getByRole("list", { name: /^What there is to do/ });
  expect([...lines.children].map((one) => one.querySelector("h2")?.textContent)).toEqual([
    "The pack",
    "Data and code",
  ]);
  expect(stands()).toHaveTextContent(/^Can be made Nothing keeps the file from being made\./);
  expect(asked()).toEqual([PLAN]);
  expect(within(line()).getByText(WHOSE)).toBeVisible();
  // The app makes the file, and deposits nothing.
  expect(within(line()).getByText(/^Many journals/)).toHaveTextContent(/sends it nowhere/);
  const names = within(line()).getAllByRole("button");
  expect(names.map((one) => one.textContent)).toEqual([
    ...["Look at it again", "Write which data go in", "Write how to ask"],
    ...["Write the licence", "Add a licence", "Make the file", "Write the DOI"],
  ]);
});

test("an engine that cannot say what the file would hold has no such line", async () => {
  const app = await ready({ document: CAPABLE });
  await app.press("Send it");
  expect(screen.queryByRole("heading", { name: "Data and code" })).toBeNull();
});

test("what goes in and what stays out are there with why, and so is what keeps it from being made", async () => {
  await sending(held(NO_LICENCE_FILE, NO_REQUEST, NO_LOCK));
  expect(stands()).toHaveTextContent(/^Not ready 2 things keep the file from being made\.$/);
  expect(listed("What keeps it from being made")).toEqual([
    NO_LICENCE_FILE.message,
    NO_REQUEST.message,
  ]);
  expect(listed("What to look at before you deposit it")).toEqual([NO_LOCK.message]);
  expect(within(line()).getByText("What goes in the file: 2 files, 6 kB")).toBeVisible();
  const files = within(line()).getByRole("list", { name: /^The files that go in/, hidden: true });
  expect(files).toHaveTextContent("README.md (how to run it again)");
  expect(within(line()).getByText("What stays out of it: 1 thing")).toBeVisible();
  const out = within(line()).getByRole("list", { name: /^What stays out, and/, hidden: true });
  expect(out).toHaveTextContent("literature/sources/ (stored copies of cited works)");
});

test("the person decides on the inputs the engine asks about, and on no other", async () => {
  const lost = { ...REGISTER, shared: true };
  const { user, asked, writes } = await sending(planned({ inputs: [AGES, CODES, MADE_UP, lost] }));
  const share = region("Which data go in");
  const switches = within(share).getAllByRole("switch");
  expect(switches.map((one) => (one as HTMLInputElement).checked)).toEqual([false, true]);
  expect(within(share).getByRole("switch", { name: "data/ages.csv" })).toHaveAccessibleDescription(
    "It stays out: not declared shareable 2 kB.",
  );
  const others = within(share).getByRole("list", { name: /^Inputs that are not/ });
  expect([...others.children].map((one) => one.textContent?.trim())).toEqual([
    "data/made-up.csv It goes in: declared synthetic 2 kB.",
    expect.stringMatching(/^data\/register\.csv It stays out: declared restricted {2}It is in the/),
  ]);
  await user.click(within(share).getByRole("switch", { name: "data/ages.csv" }));
  expect(within(share).getByText(/^What you filled in here is not written/)).toBeVisible();
  expect(asked()).toEqual([PLAN]);
  await user.click(button("Write which data go in"));
  expect(asked().at(-1)).toEqual(sets("share", "data/ages.csv", "data/codes.txt"));
  const now = [{ ...AGES, shared: true, included: true }, CODES, MADE_UP, REGISTER];
  await writes(0, planned({ inputs: now }));
  expect(said("Which data go in")).toHaveTextContent("It is written in paper.yaml.");
  expect(said("The licence")).toBeEmptyDOMElement();
  expect(within(share).queryByText(/^What you filled in/)).toBeNull();
  expect(within(share).getByRole("switch", { name: "data/ages.csv" })).toBeChecked();
});

test("with no input to decide on there is nothing to write", async () => {
  await sending(planned({ inputs: [MADE_UP] }));
  const share = region("Which data go in");
  expect(share).toHaveTextContent("There is no input for you to decide on.");
  expect(within(share).queryByRole("button")).toBeNull();
});

test("a licence the engine refuses is said at its field, where the word stays", async () => {
  const { user, asked, writes } = await sending();
  const licence = region("The licence");
  expect(licence).toHaveTextContent("In paper.yaml now: MIT");
  const field = within(licence).getByRole("textbox", { name: "Licence" });
  await user.clear(field);
  await user.type(field, "MITT");
  await user.click(button("Write the licence"));
  expect(asked().at(-1)).toEqual(sets("licence", "MITT"));
  expect(within(line()).getByText("The engine is writing it in paper.yaml.")).toBeVisible();
  await writes(2, planned(), "the list holds no such identifier");
  const alert = within(licence).getByRole("alert");
  expect(alert).toHaveTextContent("It was not written. the list holds no such identifier");
  expect(field).toHaveValue("MITT");
  expect(licence).toHaveTextContent("In paper.yaml now: MIT");
  expect(within(region("The DOI of the deposit")).queryByRole("alert")).toBeNull();
  expect(button("Write the licence")).toHaveFocus();
});

test("nothing is asked of the engine where a field is empty, and the field says so", async () => {
  const { user, asked } = await sending();
  for (const [name, title, label] of [
    ["Write how to ask", "How to ask for the rest", "Who to ask, and on what terms"],
    ["Write the licence", "The licence", "Licence"],
    ["Write the DOI", "The DOI of the deposit", "DOI"],
  ] as const) {
    const field = within(region(title)).getByRole("textbox", { name: label });
    await user.clear(field);
    expect(field).toBeValid();
    await user.click(button(name));
    expect(field).toBeInvalid();
    expect(field).toHaveFocus();
    expect(region(title)).toHaveTextContent("This is needed.");
    await user.type(field, "a word");
    expect(field).toBeValid();
  }
  expect(asked()).toEqual([PLAN]);
});

test("there is a field for one more licence", async () => {
  const { user, asked } = await sending();
  await user.click(button("Add a licence"));
  const fields = within(region("The licence")).getAllByRole("textbox");
  expect(fields).toHaveLength(2);
  await user.type(screen.getByRole("textbox", { name: "Licence 2" }), "CC-BY-4.0");
  await user.click(button("Write the licence"));
  expect(asked().at(-1)).toEqual(sets("licence", "MIT", "CC-BY-4.0"));
});

test("how to ask for the rest is written, and words typed meanwhile are not said to be", async () => {
  const { user, asked, writes } = await sending(planned({ request: null }));
  const request = region("How to ask for the rest");
  expect(request).toHaveTextContent("Nothing is written in paper.yaml yet.");
  const field = within(request).getByRole("textbox");
  await user.type(field, "Ask A.{Enter}It is free.");
  await user.click(button("Write how to ask"));
  expect(asked().at(-1)).toEqual(sets("request", "Ask A. It is free."));
  await user.type(field, " Or B.");
  await writes(0, planned({ request: "Ask A. It is free." }));
  expect(request).toHaveTextContent("In paper.yaml now: Ask A. It is free.");
  expect(said("How to ask for the rest")).toHaveTextContent("It is written in paper.yaml.");
  expect(field).toHaveValue("Ask A.\nIt is free. Or B.");
  expect(within(request).getByText(/^What you filled in here is not written/)).toBeVisible();
});

test("a DOI is written as the engine has it", async () => {
  const { user, asked, writes } = await sending();
  const doi = region("The DOI of the deposit");
  const field = within(doi).getByRole("textbox", { name: "DOI" });
  await user.type(field, "https://doi.org/10.5281/zenodo.12");
  await user.click(button("Write the DOI"));
  expect(asked().at(-1)).toEqual(sets("doi", "https://doi.org/10.5281/zenodo.12"));
  await writes(0, planned({ doi: "10.5281/zenodo.12" }));
  expect(field).toHaveValue("10.5281/zenodo.12");
  expect(doi).toHaveTextContent("In paper.yaml now: 10.5281/zenodo.12");
});

test("where no answer came, the page does not say that it was written, or that it was not", async () => {
  const { user, fails, ends, plans } = await sending();
  const doi = region("The DOI of the deposit");
  await user.type(within(doi).getByRole("textbox"), "10.5281/zenodo.12");
  await user.click(button("Write the DOI"));
  await fails(-32_002, "it took too long");
  await plans(planned({ doi: "10.5281/zenodo.12" }));
  expect(within(doi).getByRole("alert")).toHaveTextContent(
    /^The engine gave no answer\. What is shown here is what the project says since\./,
  );
  expect(doi).toHaveTextContent("In paper.yaml now: 10.5281/zenodo.12");
  expect(said("The DOI of the deposit")).toBeEmptyDOMElement();
  // Nor could it be read after that.
  await user.click(button("Write the DOI"));
  await fails(-32_002, "it took too long");
  await ends("package", { half: true });
  expect(within(doi).getByRole("alert")).toHaveTextContent(/does not know whether it was written/);
  expect(stands()).toHaveTextContent(/^Not known/);
  expect(within(line()).getByText("This is from before the last change.")).toBeVisible();
});

test("one thing is written at a time, and no file is made meanwhile", async () => {
  const save = vi.fn(async () => true);
  const { user, asked, writes } = await sending(planned(), { writing: unsaved(save) });
  await user.type(screen.getByRole("textbox", { name: "DOI" }), "10.5281/zenodo.12");
  await user.click(button("Write the DOI"));
  for (const name of ["Write the licence", "Save and make the file", "Look at it again"]) {
    expect(button(name)).toHaveAttribute("aria-disabled", "true");
    await user.click(button(name));
  }
  expect(asked()).toHaveLength(2);
  expect(save).not.toHaveBeenCalled();
  await writes(0, planned({ doi: "10.5281/zenodo.12" }));
  expect(button("Save and make the file")).not.toHaveAttribute("aria-disabled", "true");
});

test("the file is made on a press, and is shown in its folder", async () => {
  const documents = { open: vi.fn(async () => {}), show: vi.fn(async () => {}) };
  const app = await sending(held(NO_LOCK), { documents });
  await app.press("Make the file");
  await waitFor(() => expect(app.asked().at(-1)).toEqual({ json: true }));
  expect(stands()).toHaveTextContent(/^Being made/);
  // Nothing is written in the project that the file is being made of, and nothing waits to be read.
  await app.press("Write the licence");
  await app.press("Look at it again");
  expect(app.asked()).toHaveLength(2);
  await app.ends("package", made({ findings: [NO_LOCK] }));
  expect(stands()).toHaveTextContent(
    /^Made The file is made, and the project has not changed since/,
  );
  expect(stands()).toHaveTextContent(/cannot tell whether you have deposited it/);
  const file = region("The file to deposit");
  expect(file).toHaveTextContent(
    `It holds 2 files, with a list of them and their checksums. It is here: ${ARCHIVE}`,
  );
  expect(file).toHaveTextContent(/a DOI cannot be taken back/);
  // What was found is in the list above, once.
  expect(within(line()).getAllByText(NO_LOCK.message)).toHaveLength(1);
  await app.press("Show ages-package.zip in its folder");
  expect(documents.show).toHaveBeenCalledWith(ARCHIVE);
  expect(documents.open).not.toHaveBeenCalled();
  await app.hear("changing");
  expect(stands()).toHaveTextContent(/^Changed since .*If you have deposited that file, leave it/);
  expect(file).toHaveTextContent("A file was made, and the project has changed since.");
  const ran = new Set(app.runs().map(({ params }) => params.command));
  expect([...ran].toSorted()).toEqual(["check", "next", "package"]);
});

test("no file is made of a choice that is not written, and the page says so", async () => {
  const { user, asked, writes } = await sending();
  const ages = screen.getByRole("switch", { name: "data/codes.txt" });
  await user.click(ages);
  const file = region("The file to deposit");
  expect(file).toHaveTextContent(
    /is not written in paper\.yaml, and the file is made from what is/,
  );
  await user.click(button("Make the file"));
  expect(asked()).toEqual([PLAN]);
  await user.click(button("Write which data go in"));
  await writes(0, planned({ inputs: [AGES, { ...CODES, shared: false, included: false }] }));
  expect(file).not.toHaveTextContent(/is not written in paper\.yaml/);
  await user.click(button("Make the file"));
  await waitFor(() => expect(asked().at(-1)).toEqual({ json: true }));
});

test("the DOI, which comes after the deposit, keeps no file from being made", async () => {
  const { user, asked } = await sending();
  await user.type(screen.getByRole("textbox", { name: "DOI" }), "10.5281/zenodo.12");
  await user.click(button("Make the file"));
  await waitFor(() => expect(asked().at(-1)).toEqual({ json: true }));
});

test("the file that was made is not said to hold what the lists say since", async () => {
  const app = await sending();
  await app.press("Make the file");
  await waitFor(() => expect(app.asked()).toHaveLength(2));
  await app.ends("package", made());
  await app.changes();
  await app.plans(planned({ files: [] }));
  const file = region("The file to deposit");
  expect(file).toHaveTextContent(/It holds 2 files, with/);
  expect(file).not.toHaveTextContent(/listed above/);
});

test("a file that was made before a press that made none is not said never to have been", async () => {
  const app = await sending();
  await app.press("Make the file");
  await waitFor(() => expect(app.asked()).toHaveLength(2));
  await app.ends("package", made());
  await app.press("Make the file");
  await waitFor(() => expect(app.asked()).toHaveLength(3));
  await app.ends("package", { ...held(NO_REQUEST), dry_run: false }, 1);
  expect(stands()).not.toHaveTextContent(/Not made|has made none/);
});

test("what the engine lets no list hold can be taken from it, with no input to decide on", async () => {
  const { user, asked } = await sending(planned({ inputs: [{ ...REGISTER, shared: true }] }));
  const share = region("Which data go in");
  expect(share).toHaveTextContent(/It leaves that list when you write your choice/);
  await user.click(within(share).getByRole("button", { name: "Write which data go in" }));
  expect(asked().at(-1)).toEqual(sets("share"));
});

test("a file that is not made leaves none to show, and says why", async () => {
  const app = await sending();
  await app.press("Make the file");
  await waitFor(() => expect(app.asked()).toHaveLength(2));
  await app.ends("package", { ...held(NO_REQUEST), dry_run: false }, 1);
  const file = region("The file to deposit");
  expect(file).toHaveTextContent("No file was made.");
  expect(within(file).getByText(NO_REQUEST.message)).toBeVisible();
  expect(within(file).queryByRole("button", { name: /^Show / })).toBeNull();
  await app.press("Make the file");
  await waitFor(() => expect(app.asked()).toHaveLength(3));
  await app.ends("package", halted("the results cannot be read"), 2);
  expect(within(file).getByText("the results cannot be read")).toBeVisible();
});

test("of an answer the app cannot read whole, no part is shown", async () => {
  const app = await sending();
  await app.press("Make the file");
  await waitFor(() => expect(app.asked()).toHaveLength(2));
  await app.prints("half a word", "stdout");
  await app.ends("package", { ...made({ findings: [NO_LOCK] }), archive: undefined });
  expect(stands()).toHaveTextContent(/^Not known The app cannot read what the engine says/);
  const file = region("The file to deposit");
  expect(within(file).queryByText(NO_LOCK.message)).toBeNull();
  expect(within(file).getByText("half a word")).toBeVisible();
});

test("what was typed in the text is saved first, and no file is made where it could not be", async () => {
  let canSave = false;
  const save = vi.fn(async () => canSave);
  const app = await sending(planned(), { writing: unsaved(save) });
  await app.press("Save and make the file");
  expect(save).toHaveBeenCalledOnce();
  expect(app.asked()).toEqual([PLAN]);
  const file = region("The file to deposit");
  expect(within(file).getByRole("alert")).toHaveTextContent(/so no file was made/);
  expect(within(line()).queryByText(/^Waiting until the project/)).toBeNull();
  canSave = true;
  await app.press("Save and make the file");
  expect(await within(line()).findByText(/^Waiting until the project/)).toBeVisible();
  expect(app.asked()).toEqual([PLAN]);
  await app.changes();
  // The app's own reading has the engine, and gives way.
  await app.plans(planned());
  await waitFor(() => expect(app.asked().at(-1)).toEqual({ json: true }));
});

test("what the engine could not say is said with its words", async () => {
  const app = await ready({ document: ABLE });
  const plans = () => app.runs().filter(({ params }) => params.command === "package");
  await app.press("Send it");
  await waitFor(() => expect(plans()).toHaveLength(1));
  await app.prints("the results are gone");
  await app.ends("package", null, 2);
  expect(stands()).toHaveTextContent(/^Not known/);
  expect(within(line()).getAllByRole("alert")[0]).toHaveTextContent(
    "The engine could not say what the file would hold. the results are gone",
  );
  expect(screen.queryByRole("heading", { name: "The licence" })).toBeNull();
  await app.press("Look at it again");
  expect(plans()).toHaveLength(2);
});

test("every word of it is in the catalogue, in each of its states", async () => {
  const app = await sending(held(NO_LICENCE_FILE, NO_LOCK));
  await act(() => i18n.changeLanguage(INVENTED));
  const here = () => document.querySelectorAll(".send-line")[1] as HTMLElement;
  expect(notTranslated(here())).toEqual([]);
  await act(() => i18n.changeLanguage("en"));
  await app.press("Make the file");
  await waitFor(() => expect(app.asked()).toHaveLength(2));
  await app.ends("package", made());
  await act(() => i18n.changeLanguage(INVENTED));
  expect(notTranslated(here())).toEqual([]);
});

test("it can be used with a screen reader", async () => {
  const app = await sending(held(NO_LICENCE_FILE, NO_LOCK));
  const wrong = async () =>
    (
      await axe.run(app.view.container, { rules: { "color-contrast": { enabled: false } } })
    ).violations.map(({ id, nodes }) => [id, nodes.map(({ html }) => html)]);
  expect(await wrong()).toEqual([]);
  await app.press("Make the file");
  await waitFor(() => expect(app.asked()).toHaveLength(2));
  await app.ends("package", made());
  expect(await wrong()).toEqual([]);
});
