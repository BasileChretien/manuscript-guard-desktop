import { expect, test } from "vitest";
import { inFolder } from "../../src/commands/paths.ts";
import type { Read, Reading } from "../../src/engine/live.ts";
import { type Finding, readDiagnostic, readReport } from "../../src/findings/findings.ts";
import { Lines } from "../../src/findings/lines.ts";
import { FoundInText } from "../../src/write/found-in-text.ts";
import { checkedIn, numbersIn } from "../support/live.ts";
import { MAIN, MORE, ROOT, StandInEditor } from "../support/writing.ts";

const PATH = inFolder(ROOT, MAIN);
const of = { project: ROOT, file: MAIN };

/** What the live checks find in this text: its numbers. */
const readingOf = (text: string): Reading => {
  const lines = new Lines(text);
  const findings = numbersIn(text).map((one) => readDiagnostic(one, PATH, lines));
  return { text, findings: findings.filter((one) => one !== null) };
};

/** What the check finds: these, as the engine's report has them. */
function report(...findings: object[]): readonly Finding[] {
  const read = readReport({ ok: false, stage: "draft", findings });
  if (!read) throw new Error("the report cannot be read");
  return read.findings;
}

const WHOLE = {
  ...{ gate: "G9", code: "no-abstract", severity: "warn", key: "whole", hint: null },
  message: "there is no abstract",
};
const inText = (line: number, more: object = {}) => ({ ...WHOLE, path: PATH, line, ...more });

function open(text: string) {
  let heard: Read["heard"] = () => {};
  const told: [string, string][] = [];
  const live = {
    follow: (read: Read) => {
      heard = read.heard;
      const now = (...both: [string, string]) => void told.push(both);
      return { now, saved: () => {}, end: () => {} };
    },
  };
  const found = new FoundInText(of, "markdown", live);
  found.now(text, text);
  const editor = new StandInEditor({
    ...{ text, format: "markdown", label: "", typed: () => {}, save: () => {} },
    at: (mark) => found.at(mark),
    names: () => {},
    offers: async () => null,
    offersLabel: "",
  });
  found.shows(editor);
  /** What each says, and the words it stands at. */
  const listed = () =>
    found.state.findings.map(({ finding, places }) => [
      finding.message.replace(/ is not.*/, ""),
      ...places.map(({ mark }) => editor.marked.text.slice(mark.from, mark.to)),
    ]);
  const reads = (of: string) => heard(readingOf(of));
  return { found, editor, listed, reads, told, ends: () => heard(null) };
}

test("what is found as the text is typed is underlined and listed, in the order of the text", () => {
  const { editor, listed, reads, found } = open("Of 45 and 120.\n");
  expect(found.state).toMatchObject({ findings: [], checked: false });
  reads("Of 45 and 120.\n");
  expect(listed()).toEqual([
    ["'45'", "45"],
    ["'120'", "120"],
  ]);
  expect(editor.underlined).toEqual(["45", "120"]);
  expect(found.state.checked).toBe(false);
});

test("what both checks find is shown once, and the rest of the paper's check beside it", () => {
  const text = "Of 45.\n\nAnd 45 more.\n";
  const { listed, reads, found } = open(text);
  reads(text);
  const checked = [...checkedIn(text, PATH), inText(3, { col: 5, last_col: 11 }), WHOLE];
  found.checked(report(...checked, { ...WHOLE, path: PATH, message: "too long" }), text);
  expect(listed()).toEqual([
    ["'45'", "45"],
    ["there is no abstract", "45 more"],
    ["'45'", "45"],
    ["too long"],
  ]);
  expect(found.state.checked).toBe(true);
});

test("a number the check found and the person has bound since is gone at once, before a new check", () => {
  const { listed, reads, found } = open("Of 45 and 120.\n");
  reads("Of 45 and 120.\n");
  found.checked(report(...checkedIn("Of 45 and 120.\n", PATH), inText(1)), "Of 45 and 120.\n");
  found.now("Of {{n}} and 120.\n", "Of 45 and 120.\n");
  reads("Of {{n}} and 120.\n");
  expect(listed()).toEqual([
    ["there is no abstract", "Of {{n}} and 120."],
    ["'120'", "120"],
  ]);
});

test("what the check found counts as checked only of the text that is in the file now", () => {
  const { found } = open("Of the many.\n");
  found.checked(report(), "Of the many.\n");
  expect(found.state.checked).toBe(true);
  found.now("Of all.\n", "Of the many.\n");
  expect(found.state.checked).toBe(true);
  // It is saved, and no check has read it.
  found.now("Of all.\n", "Of all.\n");
  expect(found.state.checked).toBe(false);
  found.checked(report(), "Of all.\n");
  expect(found.state.checked).toBe(true);
});

test("the text of the file, read again for the check, brings back nothing that was bound since", () => {
  const { listed, reads, found } = open("Of 45.\n");
  reads("Of 45.\n");
  found.checked(report(...checkedIn("Of 45.\n", PATH)), "Of 45.\n");
  found.now("Of {{n}}.\n", "Of 45.\n");
  reads("Of {{n}}.\n");
  expect(listed()).toEqual([]);
  reads("Of 45.\n");
  expect(listed()).toEqual([]);
});

test("the check's come with their words when text is typed before them", () => {
  const { listed, reads, found, editor } = open("Of the many.\n");
  found.checked(report(inText(1, { col: 4, last_col: 6 })), "Of the many.\n");
  expect(listed()).toEqual([["there is no abstract", "the"]]);
  found.now("New.\n\nOf all the many.\n", "Of the many.\n");
  reads("New.\n\nOf all the many.\n");
  expect(listed()).toEqual([["there is no abstract", "the"]]);
  expect(editor.marked.text).toBe("New.\n\nOf all the many.\n");
});

test("of two that the check cannot tell apart, the live checks take one each", () => {
  const { listed, reads, found } = open("Of 45.\n");
  reads("Of 45.\n");
  const [one] = checkedIn("Of 45.\n", PATH);
  found.checked(report({ ...one }, { ...one, message: "the other" }), "Of 45.\n");
  expect(listed()).toHaveLength(2);
});

test("a check that comes before its text was read as it is typed is joined once it was", () => {
  const { listed, reads, found } = open("Of 45.\n");
  found.checked(report(...checkedIn("Of 45.\n", PATH)), "Of 45.\n");
  // The live checks have said nothing yet, and the check is not kept back for them.
  expect(listed()).toEqual([["'45'", "45"]]);
  reads("Of 45.\n");
  expect(listed()).toEqual([["'45'", "45"]]);
});

test("when the live checks stop, all the check found is there, and nothing of theirs", () => {
  const { listed, reads, found, ends } = open("Of 45.\n");
  reads("Of 45.\n");
  found.checked(report(...checkedIn("Of 45.\n", PATH)), "Of 45.\n");
  found.now("Of 45 and 99.\n", "Of 45.\n");
  reads("Of 45 and 99.\n");
  expect(listed()).toHaveLength(2);
  ends();
  expect(listed()).toEqual([["'45'", "45"]]);
});

test("what is said of another file is not said of this one, and one place in it is enough", () => {
  const { listed, found } = open("Of the MRI.\n\nThe CT.\n");
  const other = inFolder(ROOT, MORE);
  const short = (path: string, line: number, col: number, last_col: number) => ({
    ...{ message: `line ${line}`, path, line, col, last_col, key: null },
  });
  const forms = [short(PATH, 1, 8, 10), short(other, 1, 1, 3), short(PATH, 3, 5, 6)];
  found.checked(
    report(inText(1, { path: other }), { ...WHOLE, path: null }, { ...WHOLE, path: other, forms }),
    "Of the MRI.\n\nThe CT.\n",
  );
  expect(listed()).toEqual([["there is no abstract", "MRI", "CT"]]);
});

test("a path the engine gives from the project's folder is of this file too", () => {
  const { listed, found } = open("Of the MRI.\n");
  found.checked(report(inText(1, { path: MAIN })), "Of the MRI.\n");
  expect(listed()).toHaveLength(1);
});

test("an editor that is made later has them at their words, also where the text changed before", () => {
  const { found, reads } = open("Of 45.\n");
  reads("Of 45.\n");
  found.now("More. Of 45.\n", "Of 45.\n");
  const later = new StandInEditor({
    ...{ text: "More. Of 45.\n", format: "markdown", label: "" },
    ...{ typed: () => {}, save: () => {}, at: () => {}, names: () => {} },
    ...{ offers: async () => null, offersLabel: "" },
  });
  found.shows(later);
  // It is given them with the text they are of, and finds where they are now.
  expect(later.underlined).toEqual(["45"]);
});

test("the person is led from one to the next, and told which it is and what it says", () => {
  const text = "Of 45 and 120.\n";
  const { found, reads } = open(text);
  found.lead(false);
  expect(found.state.led).toEqual({ to: null, times: 1 });
  reads(text);
  found.lead(false);
  expect(found.state.led).toMatchObject({
    to: { number: 1, of: 2, says: "'45' is not bound to any source" },
    times: 2,
  });
  expect(found.state.at).toBe(found.state.marks[0]);
  found.lead(false);
  expect(found.state.led).toMatchObject({ to: { number: 2, of: 2 }, times: 3 });
  found.lead(true);
  expect(found.state.led?.to?.number).toBe(1);
  // They were found again: it stays said until the person types.
  reads(text);
  expect(found.state.led?.to?.number).toBe(1);
  found.now(`${text}M`, text);
  expect(found.state.led).toBeNull();
});
