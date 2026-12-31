import "vscode-jsonrpc/node";
import { act, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, expect, test, vi } from "vitest";
import { i18n } from "../../src/i18n/index.ts";
import type { Approving, Signing } from "../../src/send/assented.ts";
import type { Writing } from "../../src/write/writing.ts";
import {
  ADA,
  ASSENTING,
  approved,
  BLAISE,
  DOUBT,
  NOBODY,
  NONE_TO_SIGN,
  OTHER,
  PRINT,
  RULE,
  signed,
} from "../support/assents.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import { FOUND, NEXT, ready } from "../support/respond-page.tsx";
import { CAPABLE, ROOT } from "../support/send.ts";
import { command, noWriting } from "../support/shell.ts";

const BUILD = command("build", "make the paper");
const CAN_SAY = { ...CAPABLE, commands: [...CAPABLE.commands, ...ASSENTING, BUILD] };
const GIVE = "I have read this version, and it may be sent";
const WITH_RULE: Signing = { ...NONE_TO_SIGN, sign_offs: [RULE] };

/** The app at the page "Send it", once the engine has said who approved and what is to be signed. */
async function assenting(
  approvals: Approving = NOBODY,
  signOffs: Signing = WITH_RULE,
  given: Parameters<typeof ready>[0] = {},
) {
  const app = await ready({ document: CAN_SAY, ...given });
  const says = async (first = approvals, second = signOffs) => {
    await app.ends("approve", { schema: "manuscript-guard/approve/1", ...first });
    await app.ends("sign", { schema: "manuscript-guard/sign/1", ...second });
  };
  await app.press("Send it");
  await says();
  const picks = async (name: string | RegExp, within_: HTMLElement) => {
    await app.user.click(within(within_).getByRole("button", { name: /Who are you/ }));
    await app.user.click(await screen.findByRole("option", { name }));
  };
  return { ...app, says, picks };
}

const line = () => screen.getByRole("region", { name: "Approvals and sign-offs" });
const stands = () => within(line()).getAllByRole("status")[0] as HTMLElement;
const approving = () => screen.getByRole("form", { name: "Approve this version" });
const signing = () => screen.getByRole("form", { name: /^Signature 1: 1 rule/ });
const authors = () =>
  within(screen.getByRole("list", { name: "The authors" }))
    .getAllByRole("listitem")
    .map((one) => one.textContent);

afterEach(() => {
  vi.restoreAllMocks();
  return i18n.changeLanguage("en");
});

test("the line comes before the pack, and says how much of it is done", async () => {
  await assenting({ ...NOBODY, authors: [approved(ADA, "as read"), BLAISE] });
  const lines = screen.getByRole("list", { name: /^What there is to do/ });
  expect(
    [...lines.children].map(
      (one) => within(one as HTMLElement).getAllByRole("heading")[0]?.textContent,
    ),
  ).toEqual([...["Approvals and sign-offs", "The pack"]]);
  expect(stands()).toHaveTextContent(/^Not done 1 of 2 authors have approved the paper as it is\./);
  expect(stands()).toHaveTextContent(/0 of 1 thing that needs a signature is signed\.$/);
  expect(authors()).toEqual(["Approved Ada Example on 2027-01-01as read", "Not yet Blaise Sample"]);
  expect(within(line()).getByText(/^Press only for yourself\. The app cannot know/)).toBeVisible();
});

test("it is done once every author approved and all is signed", async () => {
  const all = { ...NOBODY, authors: [approved(ADA), approved(BLAISE)] };
  await assenting(all, { ...NONE_TO_SIGN, sign_offs: [signed(RULE)] });
  expect(stands()).toHaveTextContent(/^Done 2 of 2 authors/);
  // Nobody is left to ask, nor to read it.
  expect(within(line()).queryByRole("form")).toBeNull();
  expect(within(line()).queryByText("What an approval is of")).toBeNull();
  // Yet the list is not all there may be.
  const [named] = within(line()).getAllByText("what the package may hold");
  expect(named?.closest("li")).toHaveTextContent(
    /^what the package may hold \(package, under All tools\)$/,
  );
});

test("an approval is given by the press of the person who chose their name, of what was shown", async () => {
  const documents = { open: vi.fn(async () => {}), show: vi.fn(async () => {}) };
  const app = await assenting(NOBODY, WITH_RULE, { documents });
  await app.press("Open manuscript.docx");
  expect(documents.open).toHaveBeenCalledExactlyOnceWith(`${ROOT}\\build\\manuscript.docx`);
  // What the journal is given in their names is of it too.
  const title = within(line()).getByText("The title page").parentElement as HTMLElement;
  expect(title).toHaveTextContent(
    "An invented* paper Authors. Ada Example1; Blaise Sample1* 2 * 2 ^ 3 \\alpha 1\\beta",
  );
  expect([...title.querySelectorAll("strong, sup")].map((one) => one.textContent)).toEqual([
    ...["An invented* paper", "Authors.", "1", "1", "1"],
  ]);
  expect(within(line()).getByText("authors.yaml lacks what this is made from.")).toBeVisible();

  const before = app.runs().length;
  await app.picks("Blaise Sample", approving());
  await app.user.type(within(approving()).getByLabelText(/^Anything you want to say/), "as read");
  expect(app.runs()).toHaveLength(before);
  await app.press(GIVE);
  expect(app.runs().at(-1)?.params).toEqual({
    ...{ command: "approve", folder: ROOT },
    values: { as_: BLAISE.as, agreed: PRINT, note: "as read" },
  });
  await app.ends("approve", null);
  await app.says({ ...NOBODY, authors: [ADA, approved(BLAISE)] });
  expect(screen.getByText(/^The approval is written, in the name of/)).toHaveTextContent(
    "Blaise Sample",
  );
  // The one who approved is not asked again.
  await app.user.click(within(approving()).getByRole("button", { name: /Who are you/ }));
  expect(screen.getAllByRole("option").map((one) => one.textContent)).toEqual(["Ada Example"]);
});

test("a document that Windows could not open is said to be so", async () => {
  const open = vi.fn().mockRejectedValue({ code: "not-opened", quoted: "no program opens it" });
  const documents = { open, show: vi.fn(async () => {}) };
  const app = await assenting(NOBODY, WITH_RULE, { documents });
  await app.press("Open manuscript.docx");
  expect(within(line()).getByText("no program opens it")).toBeVisible();
});

test("a signature that does not count is said to be there, and whose it is", async () => {
  const theirs = { ...signed(RULE), state: "another" as const };
  await assenting(NOBODY, {
    ...NONE_TO_SIGN,
    sign_offs: [{ ...theirs, signed: { person: "Blaise Sample", on: "2026-12-01", note: null } }],
  });
  const item = within(screen.getByRole("list", { name: "What needs a signature" }));
  expect(item.getByText(/^The signature that is there is somebody else’s/)).toBeVisible();
  expect(item.getByText("Blaise Sample")).toBeVisible();
  expect(signing()).toBeVisible();
});

test("nobody is chosen for them, and nothing is written before they have said who they are", async () => {
  const app = await assenting();
  const before = app.runs().length;
  await app.press(GIVE);
  await app.press("I accept this");
  expect(app.runs()).toHaveLength(before);
  expect(within(approving()).getByText("This is needed.")).toBeVisible();
  expect(within(signing()).getByRole("button", { name: /Who are you/ })).toHaveFocus();
});

test("where the paper changed between the page and the press, nothing is written and that is said", async () => {
  const app = await assenting();
  await app.picks("Ada Example", approving());
  await app.press(GIVE);
  await app.prints("nothing was approved: the paper has changed since it was shown\n");
  await app.ends("approve", null, 2);
  await app.says({ ...NOBODY, fingerprint: OTHER });
  const refused = within(line()).getByRole("alert");
  expect(refused).toHaveTextContent(
    /^Nothing was written: it has changed since this page showed it/,
  );
  expect(refused).toHaveTextContent(
    "nothing was approved: the paper has changed since it was shown",
  );
  // They have to say again who they are, of what is there now.
  expect(within(approving()).getByRole("button", { name: /Who are you/ })).toHaveTextContent(
    "Choose",
  );
});

test("that nothing was written is said though the place to press is gone", async () => {
  const app = await assenting();
  await app.picks("Ada Example", approving());
  await app.press(GIVE);
  await app.prints("the paper has changed since it was shown\n");
  await app.ends("approve", null, 2);
  // What was built is now of an earlier version, so nobody can approve by it.
  const documents = [{ file: "build/manuscript.docx", version: "earlier" as const }];
  await app.says({ ...NOBODY, documents, fingerprint: OTHER });
  expect(screen.queryByRole("form", { name: "Approve this version" })).toBeNull();
  expect(within(line()).getByRole("alert")).toHaveTextContent(
    /^Nothing was written: it has changed/,
  );
  expect(screen.getByRole("heading", { name: "Approvals and sign-offs" })).toHaveFocus();
});

test.each([
  ["somebody else signed it meanwhile", [signed({ ...RULE, fingerprint: OTHER })]],
  ["it needs no signature any more", []],
])("a sign-off that was not written is said where %s", async (_, sign_offs) => {
  const app = await assenting();
  await app.picks("Ada Example", signing());
  await app.press("I accept this");
  await app.prints("what was shown has changed\n");
  await app.ends("sign", null, 2);
  await app.says(NOBODY, { ...NONE_TO_SIGN, sign_offs });
  expect(within(line()).getByRole("alert")).toHaveTextContent(
    /^Nothing was written: it has changed/,
  );
});

test("two authors whom nothing tells apart are both in the list", async () => {
  const wrong = vi.spyOn(console, "error");
  const one = { ...ADA, as: null };
  await assenting({ ...NOBODY, authors: [one, one, BLAISE] });
  expect(authors()).toHaveLength(3);
  expect(wrong).not.toHaveBeenCalled();
});

test("a paper that changed under a name that was chosen has it chosen again", async () => {
  const app = await assenting();
  await app.picks("Ada Example", approving());
  await app.changes();
  // The app looks at the project too, each when the engine is free.
  const told = { ...NOBODY, fingerprint: OTHER };
  await app.ends("approve", { schema: "manuscript-guard/approve/1", ...told });
  await app.ends("check", FOUND);
  await app.ends("sign", { schema: "manuscript-guard/sign/1", ...WITH_RULE });
  await app.ends("next", NEXT);
  expect(
    within(approving()).getByText(/^This has changed since you chose your name/),
  ).toBeVisible();
  const before = app.runs().length;
  await app.press(GIVE);
  expect(
    app
      .runs()
      .slice(before)
      .map((one) => one.params.command),
  ).not.toContain("approve");
});

test("nobody approves by a document of an earlier version", async () => {
  const earlier = {
    ...NOBODY,
    documents: [{ file: "build/manuscript.docx", version: "earlier" as const }],
  };
  const app = await assenting(earlier);
  expect(within(line()).getByText(/^There is no document of this version to read/)).toBeVisible();
  expect(screen.queryByRole("form", { name: "Approve this version" })).toBeNull();
  expect(screen.queryByRole("button", { name: /^Open manuscript/ })).toBeNull();
  await app.press("Build the paper");
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Build the paper");
});

const built = (...all: [string, Approving["documents"][number]["version"]][]): Approving => ({
  ...NOBODY,
  documents: all.map(([name, version]) => ({ file: `build/${name}`, version })),
});

test.each([
  [
    "a supplement alone",
    built(["supplementary.docx", "current"]),
    /though its checks did not pass/,
  ],
  [
    "an old paper with a new supplement",
    built(["manuscript.docx", "earlier"], ["supplementary.docx", "current"]),
    /though its checks did not pass/,
  ],
  [
    "an old paper with a PDF that says no version",
    built(["manuscript.docx", "earlier"], ["manuscript.pdf", "unknown"]),
    /no longer makes this document/,
  ],
])("nobody approves the paper by %s", async (_, approvals, says) => {
  await assenting(approvals);
  expect(screen.queryByRole("form", { name: "Approve this version" })).toBeNull();
  expect(within(line()).getByText(says)).toBeVisible();
  expect(within(line()).getByRole("button", { name: "Build the paper" })).toBeVisible();
});

test("a paper that is a PDF alone can be approved, with what is not known of it", async () => {
  await assenting(built(["manuscript.pdf", "unknown"]));
  expect(approving()).toBeVisible();
  expect(within(line()).getByRole("button", { name: "Build the paper" })).toBeVisible();
});

test("nobody is offered a press that would take away another author's approval", async () => {
  // Their address is the same, and so is the file that the engine keeps an approval in.
  const file = "approvals/lab@invalid.example.yaml";
  const third = { ...ADA, name: "Carol Sample", as: "Carol Sample", file: "approvals/carol.yaml" };
  const app = await assenting({
    ...NOBODY,
    authors: [{ ...approved(ADA), file }, { ...BLAISE, file, state: "another" }, third],
  });
  const [first, second] = authors();
  expect(first).toBe("Approved Ada Example on 2027-01-01");
  expect(second).toMatch(/would take the place of the other’s/);
  await app.user.click(within(approving()).getByRole("button", { name: /Who are you/ }));
  expect(screen.getAllByRole("option").map((one) => one.textContent)).toEqual(["Carol Sample"]);
});

test("Enter in what they say with it gives nothing: the press does", async () => {
  const app = await assenting();
  await app.picks("Ada Example", approving());
  const before = app.runs().length;
  const note = within(approving()).getByLabelText(/^Anything you want to say/);
  await app.user.type(note, "as read{Enter}");
  expect(app.runs()).toHaveLength(before);
  await app.press(GIVE);
  expect(app.runs()).toHaveLength(before + 1);
});

test("it is read again as the person comes back from the program they read it in", async () => {
  const app = await assenting();
  act(() => void window.dispatchEvent(new Event("focus")));
  await app.says(built(["manuscript.docx", "edited"]));
  expect(within(line()).getByText(/another program has changed the file since/)).toBeVisible();
});

test.each([
  ["a supplement that the paper no longer has", ["supplementary.docx"]],
  ["two of them", ["supplementary.docx", "supplementary.pdf"]],
])("an old document that no build makes again is named, with what to do: %s", async (_, old) => {
  const documents = { open: vi.fn(async () => {}), show: vi.fn(async () => {}) };
  const left = old.map((name) => [name, "earlier"] as [string, "earlier"]);
  const approvals = built(["manuscript.docx", "current"], ...left);
  const app = await assenting(approvals, WITH_RULE, { documents });
  expect(screen.queryByRole("form", { name: "Approve this version" })).toBeNull();
  const said = within(line()).getAllByText(/no longer makes/);
  expect(said.map((one) => one.closest("li")?.querySelector("strong")?.textContent)).toEqual(
    old.map((name) => `build/${name}`),
  );
  // The paper itself was built, so the page does not say that there is none to read.
  expect(within(line()).queryByText(/no document of this version to read/)).toBeNull();
  await app.press(`Show ${old[0]} in its folder`);
  expect(documents.show).toHaveBeenCalledExactlyOnceWith(`${ROOT}\\build\\${old[0]}`);
  // Once it was moved away, it can be approved.
  act(() => void window.dispatchEvent(new Event("focus")));
  await app.says(built(["manuscript.docx", "current"]));
  expect(approving()).toBeVisible();
  expect(within(line()).queryByText(/no longer makes/)).toBeNull();
});

test("a paper that was only changed since it was built is not told to move its document away", async () => {
  await assenting(built(["manuscript.docx", "earlier"], ["supplementary.docx", "earlier"]));
  expect(within(line()).getByText(/no document of this version to read/)).toBeVisible();
  expect(within(line()).queryByText(/no longer makes/)).toBeNull();
});

test("a document that cannot say its version, or was changed since, is said to be so", async () => {
  await assenting({
    ...NOBODY,
    documents: [
      { file: "build/manuscript.pdf", version: "unknown" },
      { file: "build/supplementary.docx", version: "edited" },
    ],
  });
  const list = within(screen.getByRole("list", { name: "The paper as it was built" }));
  expect(list.getByText(/does not say which version it is of/)).toBeVisible();
  expect(list.getByText(/another program has changed the file since/)).toBeVisible();
  expect(approving()).toBeVisible();
});

test("each author's standing is said, and one who cannot be told from another is not offered", async () => {
  const says = [{ code: "x", message: "approvals/x.yaml is Blaise Sample's" }];
  const two = "0000-0002-1825-0097";
  const app = await assenting({
    ...NOBODY,
    authors: [
      { ...ADA, state: "earlier", approved_on: "2026-12-01", file: "1" },
      { ...ADA, name: "Carol Sample", as: "carol", state: "another", findings: says, file: "2" },
      { ...ADA, name: "Dan Sample", as: null, file: "3" },
      { ...approved(ADA), name: "Eve Sample", as: null, file: "6" },
      { ...ADA, name: "Blaise Sample", as: "blaise@invalid.example", file: "4" },
      { ...ADA, name: "Blaise Sample", as: two, file: "5" },
    ],
  });
  const [first, second, third, fourth] = authors();
  expect(first).toMatch(
    /^Earlier version Ada Example on 2026-12-01They approved an earlier version/,
  );
  expect(second).toBe("Not yet Carol Sampleapprovals/x.yaml is Blaise Sample's");
  expect(third).toMatch(/nobody can approve in their name/);
  expect(fourth).toBe("Approved Eve Sample on 2027-01-01");
  await app.user.click(within(approving()).getByRole("button", { name: /Who are you/ }));
  expect(screen.getAllByRole("option").map((one) => one.textContent)).toEqual([
    ...[
      "Ada Example",
      "Carol Sample",
      "Blaise Sample (blaise@invalid.example)",
      `Blaise Sample (${two})`,
    ],
  ]);
});

test("what is to be signed is said with the words it is judged by, and only who may is offered", async () => {
  const app = await assenting(NOBODY, { ...NONE_TO_SIGN, sign_offs: [RULE, DOUBT] });
  const item = within(screen.getByRole("list", { name: "What needs a signature" }));
  expect(item.getByText(RULE.findings[0]?.message ?? "")).toHaveAttribute("data-from", "engine");
  expect(item.getByText("The letter must say why it fits this journal.")).toBeVisible();
  expect(item.getByText(/^To be signed by the corresponding author:/)).toHaveTextContent(
    "Ada Example",
  );
  // What nobody may sign says why, and has nothing to press.
  expect(item.getByText("authors.yaml names no statistician")).toBeVisible();
  expect(item.getAllByRole("form")).toHaveLength(1);
  expect(item.queryByText(/^To be signed by the statistician/)).toBeNull();

  await app.user.click(within(signing()).getByRole("button", { name: /Who are you/ }));
  expect(screen.getAllByRole("option").map((one) => one.textContent)).toEqual(["Ada Example"]);
  await app.user.click(screen.getByRole("option", { name: "Ada Example" }));
  await app.press("I accept this");
  expect(app.runs().at(-1)?.params).toEqual({
    ...{ command: "sign", folder: ROOT },
    values: { as_: "Ada Example", agreed: PRINT, finding: RULE.id },
  });
  await app.ends("sign", null);
  await app.says(NOBODY, { ...NONE_TO_SIGN, sign_offs: [signed(RULE), DOUBT] });
  expect(screen.getByText(/^The sign-off is written, in the name of/)).toHaveTextContent(
    "Ada Example",
  );
  expect(item.queryByRole("form")).toBeNull();
  expect(item.getByText(/^Signed by/)).toHaveTextContent("Signed by Ada Example on 2027-01-01");
  expect(item.getByText("It does.")).toHaveAttribute("data-from", "person");
});

test("what the engine could not say is said, and the other half is still there", async () => {
  const app = await ready({ document: CAN_SAY });
  await app.press("Send it");
  expect(stands()).toHaveTextContent(/^Being read/);
  await app.ends("approve", { schema: "manuscript-guard/approve/1", ...NOBODY });
  await app.prints("results/01.json cannot be read\n");
  await app.ends("sign", null, 2);
  expect(stands()).toHaveTextContent(/^Not known/);
  expect(within(line()).getByRole("alert")).toHaveTextContent(
    /could not say what needs a signature/,
  );
  expect(within(line()).getByRole("alert")).toHaveTextContent("results/01.json cannot be read");
  expect(approving()).toBeVisible();
});

test("text that is not saved is no part of what is approved, and that is said", async () => {
  const paper = {
    ...{
      subscribe: () => () => {},
      unsaved: ["manuscript/main.md"],
      save: vi.fn(),
      toUnsaved: vi.fn(),
    },
    ...{ look: async () => {}, state: { files: null } },
  };
  const writing = noWriting();
  vi.spyOn(writing, "of").mockReturnValue(paper as unknown as ReturnType<Writing["of"]>);
  await assenting(NOBODY, WITH_RULE, { writing });
  expect(within(line()).getByText(/An approval is of what is saved/)).toBeVisible();
  expect(paper.save).not.toHaveBeenCalled();
});

test("an engine that cannot say them has no line for them", async () => {
  // As the one before did: it takes the name, and not what was shown with the yes.
  const older = ASSENTING.map((one) => {
    const { as_, note } = one.arguments.properties;
    return { ...one, arguments: { ...one.arguments, properties: { as_, note } } };
  });
  const app = await ready({ document: { ...CAPABLE, commands: [...CAPABLE.commands, ...older] } });
  await app.press("Send it");
  await waitFor(() => expect(screen.getByRole("region", { name: "The pack" })).toBeVisible());
  expect(screen.queryByRole("region", { name: "Approvals and sign-offs" })).toBeNull();
  expect(app.runs().map((one) => one.params.command)).not.toContain("approve");
});

test("everyone can read it, and every word of it can be translated", async () => {
  const strange = { ...ADA, name: "Dan Sample", as: null, file: "3" };
  const found = [{ code: "x", message: "It cannot be read." }];
  const states = ["earlier", "another", "unread"] as const;
  const app = await assenting(
    {
      ...built(
        ["manuscript.docx", "current"],
        ["supplementary.docx", "edited"],
        ["manuscript.pdf", "unknown"],
      ),
      authors: [
        ...[approved(ADA, "as read"), BLAISE, strange],
        ...states.map((state) => ({
          ...{ ...ADA, state, name: state, as: state, file: state, findings: found },
        })),
      ],
    },
    {
      ...NONE_TO_SIGN,
      sign_offs: [
        ...[RULE, DOUBT, { ...signed(RULE), id: "signed" }],
        ...states.map((state) => ({ ...RULE, id: state, state })),
      ],
    },
  );
  const look = async () => {
    expect((await axe.run(app.view.container)).violations).toEqual([]);
    await act(() => i18n.changeLanguage(INVENTED));
    expect(notTranslated(app.view.container)).toEqual([]);
    await act(() => i18n.changeLanguage("en"));
  };
  await look();
  // The same with an old document, and with two authors of one address.
  await app.press("Look again");
  const old = built(["manuscript.docx", "earlier"]);
  await app.says({ ...old, authors: [ADA, { ...BLAISE, file: ADA.file }] });
  await look();
  await app.press("Look again");
  await app.says();
  await app.picks("Blaise Sample", approving());
  await app.press(GIVE);
  await app.prints("the paper has changed");
  await app.ends("approve", null, 2);
  await app.ends("approve", null, 2);
  await app.ends("sign", null, 2);
  expect(within(line()).getAllByRole("alert")).toHaveLength(3);
  await look();
});
