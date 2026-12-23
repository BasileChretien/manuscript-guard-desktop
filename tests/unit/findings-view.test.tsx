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
  commands: [command("bind", "bind a number")],
  gates: [{ id: "G3", says: "figure sources" }, { id: "G14" }],
  codes: [
    { code: RAW.code, route: { skill: "results-binding", command: ["bind"], who: "agent" } },
    {
      code: ABBREVIATION.code,
      route: { skill: "manuscript-writing", command: null, who: "agent" },
    },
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
  expect(items()[1]).toHaveTextContent("New");
  const gone = screen.getByText("1 finding of the run before is gone").closest("details");
  expect(gone).toHaveTextContent(ABBREVIATION.message);
});

test("a finding is not new because it shares its key with one that is", () => {
  const twice = { ...RAW, line: 9 };
  shown(report(RAW, twice), report(RAW));
  expect(screen.getAllByText("New")).toHaveLength(1);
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
  const { user } = shown(report(RAW, { ...ABBREVIATION, section: "Language (G14)" }));
  expect(items()[0]).toHaveTextContent("G3: figure sources");
  expect(items()[1]).toHaveTextContent("Language (G14)");
  await user.click(screen.getByRole("button", { name: /^All of them/ }));
  expect(await screen.findByRole("option", { name: "G3: figure sources" })).toBeInTheDocument();
  // The engine says nothing more of this one.
  expect(screen.getByRole("option", { name: "G14" })).toBeInTheDocument();
});

test("on a first run nothing is said to be new or gone", () => {
  shown();
  expect(screen.queryByText("New")).not.toBeInTheDocument();
  expect(screen.queryByText(/is gone|are gone/)).not.toBeInTheDocument();
});

test("it never says that a paper is right, and shows the engine's statement of what it checked", () => {
  const nothing = readReport({ ok: true, findings: [], assurance: STATEMENT });
  shown(nothing ?? undefined);
  expect(screen.getByText(/nothing that must be fixed now/)).toHaveTextContent(
    "That does not say that the paper is right.",
  );
  expect(
    screen.getByRole("region", { name: /What the engine says of its checks/ }),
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
