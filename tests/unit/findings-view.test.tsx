import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, expect, test, vi } from "vitest";
import type { Capabilities } from "../../src/engine/capabilities.ts";
import { Findings } from "../../src/findings/Findings.tsx";
import { readReport } from "../../src/findings/findings.ts";
import { i18n } from "../../src/i18n/index.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import { command, DOCUMENT } from "../support/shell.ts";

const RAW = {
  gate: "G3",
  code: "unclassified-number",
  severity: "fail",
  message: "45 is bound to nothing",
  path: "C:\\papers\\one\\論文.md",
  line: 1205,
  context: "Of 120 participants, 45 improved.",
  hint: "bind it to a result",
  key: "a",
};
const ABBREVIATION = {
  ...RAW,
  gate: "G14",
  code: "abbreviation-undefined",
  severity: "info",
  message: "2 short forms are never defined",
  question: true,
  hint: null,
  context: null,
  key: "b",
  forms: [
    { message: "CI is used once", path: "paper.md", line: 5, context: "95% CI" },
    { message: "OR is used twice", path: "paper.md", line: 7, context: null },
  ],
};
const WARNED = { ...RAW, severity: "warn", message: "no analysis plan", code: "odd", key: "c" };
const STATEMENT = ["What was checked, by what:", "  not checked: whether it is right"];

const CAPABILITIES = {
  ...DOCUMENT,
  commands: [command("bind", "bind a number"), command("check", "run every gate")],
  gates: [{ id: "G3", says: "figure sources" }, { id: "G14" }],
  codes: [
    { code: RAW.code, route: { skill: "results-binding", command: ["bind"], who: "agent" } },
    {
      code: ABBREVIATION.code,
      route: { skill: "manuscript-writing", command: null, who: "agent" },
    },
    { code: "unsigned", route: { skill: "literature-verify", command: null, who: "author" } },
    { code: "stale", route: { skill: "guide", command: ["check"], who: "agent" } },
    { code: "design-known", route: { skill: "analysis-plan", command: null, who: "agent" } },
    { code: "design-asks-nothing", route: null },
  ],
  code_prefixes: [
    { prefix: "design-", route: { skill: "review-panel", command: ["bind"], who: "agent" } },
  ],
} as unknown as Capabilities;

const report = (...findings: object[]) => {
  const read = readReport({ ok: false, findings, assurance: STATEMENT });
  if (!read) throw new Error("the test's report cannot be read");
  return read;
};

function shown(now = report(ABBREVIATION, WARNED, RAW), before = null as typeof now | null) {
  const open = vi.fn();
  const view = render(
    <Findings
      report={now}
      before={before}
      folder="C:\papers\one"
      capabilities={CAPABILITIES}
      tool="check"
      open={open}
    />,
  );
  return { ...view, open, user: userEvent.setup() };
}

const items = () =>
  [...screen.getByRole("list", { name: "What it found" }).children] as HTMLElement[];
const messages = () => items().map((one) => one.querySelector(".finding-says")?.textContent);

afterEach(() => i18n.changeLanguage("en"));

test("what must be fixed comes first, with what it says, where, why and what to do", () => {
  shown();
  expect(messages()).toEqual([RAW.message, WARNED.message, ABBREVIATION.message]);
  const [first] = items();
  if (!first) throw new Error("no finding is shown");
  expect(first).toHaveTextContent("Fix now");
  expect(first).toHaveTextContent("論文.md (line 1205)");
  expect(first).not.toHaveTextContent("C:\\papers");
  expect(within(first).getByText(RAW.context)).toHaveAttribute("data-from", "person");
  expect(within(first).getByText(RAW.hint)).toHaveAttribute("data-from", "engine");
});

test("the tool that answers a finding opens from it, and a code nobody knows has none", async () => {
  const { user, open } = shown();
  await user.click(screen.getByRole("button", { name: "Open the tool bind" }));
  expect(open).toHaveBeenCalledWith(CAPABILITIES.commands[0]);
  expect(items()[1]).not.toHaveTextContent(/tool|skill/);
  expect(items()[2]).toHaveTextContent("manuscript-writing");
});

test("a finding on several places shows each, and a question is said to be one", () => {
  shown();
  expect(screen.getByText("Question")).toBeInTheDocument();
  expect(screen.getByText("OR is used twice").closest("li")).toHaveTextContent("paper.md (line 7)");
});

test("where a finding stands is said as a reader of that kind of file finds it", () => {
  const at = (over: object) => ({ ...RAW, line: 12, ...over });
  shown(
    report(
      at({ path: "a.pdf", page: 3, printed_line: null }),
      at({ path: "b.pdf", page: 3, printed_line: 145 }),
      at({ path: "c.docx", heading: "Méthodes", paragraph: 2 }),
      at({ path: "d.docx", heading: "Méthodes", paragraph: 0 }),
      at({ path: "e.docx", heading: null, paragraph: 1 }),
    ),
  );
  expect(items().map((one) => one.querySelector(".where")?.textContent)).toEqual([
    "a.pdf (page 3, line 12)",
    "b.pdf (page 3, line 12, which the PDF numbers 145)",
    "c.docx Méthodes (paragraph 2)",
    "d.docx Méthodes (the heading)",
    "e.docx (paragraph 1, before any heading)",
  ]);
});

test("what a comparison says of a finding is not what the app says of its runs", () => {
  shown(report({ ...RAW, mark: "stood in v1" }), report(WARNED));
  expect(items()[0]).toHaveTextContent("New since the last run");
  expect(screen.getByText("stood in v1")).toHaveAttribute("data-from", "engine");
});

test("a place that is new is marked in the finding that was there, and one gone is listed", () => {
  const [ci, or] = ABBREVIATION.forms.map((one) => ({ ...one, key: one.message }));
  const rr = { ...or, message: "RR is used once", key: "RR" };
  const { unmount } = shown(
    report({ ...ABBREVIATION, forms: [ci, rr] }),
    report({ ...ABBREVIATION, forms: [ci, or] }),
  );
  expect(screen.getAllByText("New since the last run")).toHaveLength(1);
  expect(screen.getByText("RR is used once").closest("li")).toHaveTextContent("New since");
  expect(screen.getByText(/is gone/).closest("details")).toHaveTextContent("OR is used twice");
  unmount();
  // Of a finding on one place alone, the finding itself carries what is said of it.
  shown(report({ ...ABBREVIATION, forms: [rr] }), report({ ...ABBREVIATION, forms: [or] }));
  expect(items()[0]).toHaveTextContent("New since the last run");
});

test("a code the engine knows by its first words has the tool they lead to", () => {
  const answer = (code: string) => {
    const { unmount } = shown(report({ ...RAW, code }));
    const said = items()[0]?.textContent;
    unmount();
    return said;
  };
  expect(answer("design-power")).toMatch(/review-panel.*Open the tool bind/);
  // What it says of the whole code goes first, also where that is that nothing answers it.
  expect(answer("design-known")).toMatch(/analysis-plan/);
  expect(answer("design-asks-nothing")).not.toMatch(/review-panel|Open the tool/);
});

test("what the engine says answers this finding goes before what it says of its code", () => {
  const route = { skill: "paper-audit", command: null, who: "author" };
  shown(report({ ...RAW, route }));
  expect(items()[0]).toHaveTextContent("paper-audit");
  expect(items()[0]).toHaveTextContent("for a person to settle");
  expect(items()[0]).not.toHaveTextContent(/results-binding|Open the tool|AI agent/);
});

// The engine gives a script run where the data is held the author, and one run here an agent.
test("two findings of one code with two answers are each told their own", () => {
  const route = { skill: "results-binding", command: null, who: "agent" };
  shown(report({ ...RAW, route }, { ...RAW, key: "b", route: { ...route, who: "author" } }));
  expect(items()[0]).toHaveTextContent("For this finding, an AI agent has the skill: results-bind");
  expect(items()[1]).toHaveTextContent("This finding is for a person to settle.");
  for (const one of items()) expect(one).not.toHaveTextContent("this kind");
});

test("a finding that the engine says nothing answers, as in a paper sent in confidence, names nobody", () => {
  shown(report({ ...RAW, route: null }));
  expect(items()[0]).toHaveTextContent(RAW.message);
  expect(items()[0]).not.toHaveTextContent(/AI agent|skill|Open the tool/);
});

test("it says for which stage a paper was checked, and how much was read", async () => {
  const json = { ok: true, findings: [], stage: "drafting", counts: { numbers: 41200 } };
  const { user } = shown(readReport(json) ?? undefined);
  expect(screen.getByText("drafting")).toHaveAttribute("data-from", "engine");
  await user.click(screen.getByText("What was counted"));
  expect(screen.getByText("numbers").closest("li")).toHaveTextContent("numbers: 41,200");
});

test("what the engine always says of a package is not headed as what it found there", () => {
  const says = "Every file is the one the package's own manifest lists.";
  const read = readReport({ ok: false, findings: [RAW], package_said: says });
  shown(read ?? undefined);
  expect(screen.getByRole("region", { name: /^What it is worth that/ })).toHaveTextContent(says);
});

test("what only a person may settle is not said to be for an AI agent", () => {
  shown(report({ ...RAW, code: "unsigned" }));
  expect(items()[0]).toHaveTextContent("for a person to settle");
  expect(items()[0]).not.toHaveTextContent("AI agent");
});

test("the tool that is open is not offered again", () => {
  shown(report({ ...RAW, code: "stale" }));
  expect(items()[0]).toHaveTextContent("guide");
  expect(within(items()[0] as HTMLElement).queryByRole("button")).not.toBeInTheDocument();
});

test("that no number was compared is said, and each verdict with what it is about", () => {
  const verdict = "Matches carry real information in this project.";
  const json = { ok: true, compared: false, findings: [], what_a_match_is_worth: null };
  const read = readReport({ ...json, what_an_abstract_match_is_worth: { verdict } });
  shown(read ?? undefined);
  expect(screen.getByText(/no number was compared with the analysis/)).toBeInTheDocument();
  expect(screen.getByRole("region", { name: /Abstract is in the Results/ })).toHaveTextContent(
    verdict,
  );
});

test("findings are narrowed by how grave they are and by gate", async () => {
  const { user } = shown();
  await user.click(screen.getByRole("radio", { name: "To look at (1)" }));
  expect(messages()).toEqual([WARNED.message]);
  await user.click(screen.getByRole("button", { name: /^All of them/ }));
  await user.click(await screen.findByRole("option", { name: "G14" }));
  expect(screen.queryByRole("list", { name: "What it found" })).not.toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent("None of the findings is both.");
  await user.click(screen.getByRole("radio", { name: "All (3)" }));
  expect(messages()).toEqual([ABBREVIATION.message]);
});

test("after another run it says what is new and what is gone", () => {
  shown(report(RAW, WARNED), report(RAW, ABBREVIATION));
  expect(items()[0]).not.toHaveTextContent("New");
  expect(items()[1]).toHaveTextContent("New since the last run");
  const gone = screen
    .getByText("1 thing the run before found is gone or has changed")
    .closest("details");
  expect(gone).toHaveTextContent(ABBREVIATION.message);
  expect(gone).toHaveTextContent(/sentence has changed, or whose file has another name/);
});

test("a finding is not new because it shares its key with one that is", () => {
  const twice = { ...RAW, line: 9 };
  shown(report(RAW, twice), report(RAW));
  expect(screen.getAllByText("New since the last run")).toHaveLength(1);
});

test("it says why a finding nobody touched can be new", () => {
  const { unmount } = shown(report(RAW, WARNED), report(RAW));
  expect(screen.getByText(/whose sentence has changed/)).toBeInTheDocument();
  unmount();
  shown(report(RAW), report(RAW));
  expect(screen.queryByText(/whose sentence has changed/)).not.toBeInTheDocument();
});

test("what an audit does not count is still something to fix now", () => {
  // A reference that cannot be found is one: the audit says `ok`, and gives it as a failure.
  const read = readReport({ ok: true, findings: [{ ...RAW, counted: false }] });
  shown(read ?? undefined);
  expect(screen.getByText("The engine found something that must be fixed now.")).toBeVisible();
  expect(screen.queryByText(/nothing that must be fixed now/)).not.toBeInTheDocument();
});

test("each finding says which check it comes from, in words", async () => {
  const { user } = shown(
    report(RAW, { ...ABBREVIATION, section: "Language (G14)" }, { ...WARNED, gate: "check" }),
  );
  expect(items()[0]).toHaveTextContent("G3: figure sources");
  expect(items()[2]).toHaveTextContent("Language (G14)");
  await user.click(screen.getByRole("button", { name: /^All of them/ }));
  expect(await screen.findByRole("option", { name: "G3: figure sources" })).toBeInTheDocument();
  // A command's own findings carry its name for a gate, of which the engine says nothing.
  expect(screen.getByRole("option", { name: "The checks of check itself" })).toBeInTheDocument();
  expect(screen.getByRole("option", { name: "G14" })).toBeInTheDocument();
});

test("on a first run nothing is said to be new or gone", () => {
  shown();
  expect(screen.queryByText(/^New/)).not.toBeInTheDocument();
  expect(screen.queryByText(/is gone|are gone/)).not.toBeInTheDocument();
});

test("it never says that a paper is right, and shows the engine's statement of what it checked", () => {
  const nothing = readReport({ ok: true, findings: [], assurance: STATEMENT });
  shown(nothing ?? undefined);
  expect(screen.getByText(/nothing that must be fixed now/)).toHaveTextContent(
    "That does not say that the paper is right.",
  );
  expect(
    screen.getByRole("region", { name: /What was checked, and what was not/ }),
  ).toHaveTextContent("not checked: whether it is right");
  expect(screen.queryByRole("radio")).not.toBeInTheDocument();
});

test("it can be used with a screen reader, and says nothing outside the catalogue", async () => {
  const before = report({ ...RAW, key: "gone" });
  const { unmount } = shown(undefined, before);
  const { violations } = await axe.run(document.body, {
    rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
  });
  expect(violations.map((one) => [one.id, one.nodes.map((node) => node.html)])).toEqual([]);
  unmount();
  await i18n.changeLanguage(INVENTED);
  shown(undefined, before);
  expect(notTranslated(document.body)).toEqual([]);
});
