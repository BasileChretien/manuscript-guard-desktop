import { expect, test } from "vitest";
import {
  compared,
  type Finding,
  filtered,
  placed,
  readReport,
} from "../../src/findings/findings.ts";

const RAW = {
  gate: "G3",
  code: "unclassified-number",
  severity: "fail",
  message: "45 is bound to nothing: 論文",
  path: "paper.md",
  line: 5,
  context: "Of 120 participants, 45 improved.",
  hint: "bind it",
  key: "G3|unclassified-number|45|161a",
};
const raw = (over: object = {}) => ({ ...RAW, ...over });
const read = (...findings: object[]) => readReport({ ok: false, findings });

test("a report is read with what every command gives, and what only some give", () => {
  const audit = { section: "Numbers", question: true, counted: false, said: {}, mark: null };
  expect(read(raw(), raw({ key: "b", ...audit }))).toEqual({
    ok: false,
    findings: [
      { ...RAW, section: null, question: false, parts: [] },
      { ...RAW, key: "b", section: "Numbers", question: true, parts: [] },
    ],
    statement: [],
  });
});

test("a finding on several places has each of them", () => {
  const forms = [
    { form: "CI", message: "CI is used once", path: "paper.md", line: 5, context: "95% CI" },
    { form: "OR", message: "OR is used twice", path: null, line: null, context: null },
  ];
  expect(read(raw({ forms }))?.findings[0]?.parts).toEqual([
    { message: "CI is used once", path: "paper.md", line: 5, context: "95% CI" },
    { message: "OR is used twice", path: null, line: null, context: null },
  ]);
  // An audit gives a paper's references it could not look up in another list.
  const entries = [{ entry: "3", message: "a book", path: "paper.md", line: 40 }];
  expect(read(raw({ entries }))?.findings[0]?.parts).toEqual([
    { message: "a book", path: "paper.md", line: 40, context: null },
  ]);
  expect(read(raw({ passed_over: ["DNA"] }))?.findings[0]?.parts).toEqual([]);
  expect(read(raw({ forms: [{ form: "CI" }] }))).toBeNull();
});

test("the engine's own statement of what it checked is kept, a check's or an audit's", () => {
  const assurance = ["What was checked, by what:", "", "  not checked: whether it is right"];
  expect(readReport({ ok: true, findings: [], assurance })?.statement).toEqual(assurance);
  expect(readReport({ ok: true, findings: [], assurance: "all of it" })).toBeNull();
  const worth = { verdict: "Matches carry real information." };
  const other = { verdict: "Matches carry little." };
  const audit = { ok: true, findings: [], what_a_match_is_worth: worth };
  expect(readReport({ ...audit, what_an_abstract_match_is_worth: worth })?.statement).toEqual([
    "Matches carry real information.",
  ]);
  expect(readReport({ ...audit, what_an_abstract_match_is_worth: other })?.statement).toHaveLength(
    2,
  );
  expect(readReport({ ...audit, what_a_match_is_worth: null })?.statement).toEqual([]);
});

test("what a finding does not say is nothing, and not a fault", () => {
  const bare = raw({ path: null, line: null, context: null, hint: null });
  expect(read(bare)?.findings[0]).toMatchObject({ path: null, line: null, hint: null });
});

test.each([
  ["no object", []],
  ["no findings", { ok: true }],
  ["no verdict", { findings: [] }],
  ["a finding that says nothing", { ok: true, findings: [raw({ message: undefined })] }],
  ["a severity nobody knows", { ok: true, findings: [raw({ severity: "fatal" })] }],
  ["a finding with no key", { ok: true, findings: [raw({ key: null })] }],
])("a report that cannot be read whole is not read in part: %s", (_, json) => {
  expect(readReport(json)).toBeNull();
});

const some = (key: string, over: Partial<Finding> = {}): Finding => ({
  ...(RAW as Finding),
  section: null,
  question: false,
  parts: [],
  key,
  ...over,
});

test("what must be fixed comes first, and the engine's order is kept within", () => {
  const all = [
    some("a", { severity: "info" }),
    some("b"),
    some("c", { severity: "warn" }),
    some("d"),
  ];
  expect(filtered(all, { gate: null, severity: null }).map((one) => one.key)).toEqual([
    "b",
    "d",
    "c",
    "a",
  ]);
});

test("findings are narrowed by gate and by severity", () => {
  const all = [some("a", { gate: "G7" }), some("b"), some("c", { severity: "warn" })];
  expect(filtered(all, { gate: "G3", severity: null }).map((one) => one.key)).toEqual(["b", "c"]);
  expect(filtered(all, { gate: "G3", severity: "warn" }).map((one) => one.key)).toEqual(["c"]);
});

test("from one run to the next a finding is known by its key, wherever it has moved", () => {
  const before = [some("a", { line: 5 }), some("b")];
  const now = [some("a", { line: 9 }), some("c")];
  expect(compared(before, now)).toEqual({ fresh: new Set([now[1]]), gone: [before[1]] });
});

test("one of two alike that is put right is gone, and the other is not new", () => {
  const twice = [some("a"), some("a")];
  expect(compared(twice, [some("a")]).gone).toHaveLength(1);
  expect([...compared([some("a")], twice).fresh]).toEqual([twice[1]]);
});

test.each([
  ["C:\\papers\\one\\design\\plan.md", "C:\\papers\\one", "design\\plan.md"],
  ["C:\\papers\\one\\論文.md", "c:/papers/one/", "論文.md"],
  ["C:\\papers\\one-more\\a.md", "C:\\papers\\one", "C:\\papers\\one-more\\a.md"],
  ["paper/paper.md", "C:\\papers\\one", "paper/paper.md"],
])("%s, from %s, is %s", (path, folder, said) => {
  expect(placed(path, folder)).toBe(said);
});
