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
/** What is read of it, with the line it stands at as a place. */
const { line: _, ...SAME } = RAW;
const AT = { ...SAME, place: { kind: "line", line: RAW.line, first: null, last: null } } as const;
const read = (...findings: object[]) => readReport({ ok: false, findings });

test("a report is read with what every command gives, and what only some give", () => {
  const audit = { section: "Numbers", question: true, counted: false, said: {}, mark: null };
  expect(read(raw(), raw({ key: "b", ...audit }))).toEqual({
    ok: false,
    findings: [
      { ...AT, section: null, question: false, mark: null, parts: [] },
      { ...AT, key: "b", section: "Numbers", question: true, mark: null, parts: [] },
    ],
    stage: null,
    counts: [],
    uncompared: false,
    statements: [],
  });
});

test("a finding on several places has each of them", () => {
  const forms = [
    { form: "CI", message: "CI is used once", path: "a.pdf", page: 2, line: 5, context: "95% CI" },
    { form: "OR", message: "OR is used twice", path: null, line: null, context: null, key: "OR" },
  ];
  const place = { kind: "page", page: 2, line: 5, printed: null };
  expect(read(raw({ forms }))?.findings[0]?.parts).toEqual([
    { message: "CI is used once", path: "a.pdf", place, context: "95% CI", key: null },
    { message: "OR is used twice", path: null, place: null, context: null, key: "OR" },
  ]);
  // An audit gives a paper's references it could not look up in another list.
  const entries = [{ entry: "3", message: "a book", path: "paper.md", line: 40 }];
  expect(read(raw({ entries }))?.findings[0]?.parts).toMatchObject([{ message: "a book" }]);
  expect(read(raw({ passed_over: ["DNA"] }))?.findings[0]?.parts).toEqual([]);
  expect(read(raw({ forms: [{ form: "CI" }] }))).toBeNull();
});

test("what answers a finding is read, and that nothing does is kept apart from nothing said", () => {
  const route = (over: object) => read(raw(over))?.findings[0]?.route;
  const own = { skill: "paper-audit", command: null, who: "author" };
  expect(route({ route: own })).toEqual(own);
  expect(route({ route: { ...own, command: ["journal", "--check"] } })).toMatchObject({
    command: ["journal", "--check"],
  });
  expect(route({ route: null })).toBeNull();
  expect(route({})).toBeUndefined();
  // Not `undefined`, on which the view would say what answers the code elsewhere.
  for (const odd of [
    "paper-audit",
    {},
    { ...own, skill: 1 },
    { ...own, who: 1 },
    { ...own, command: "bind" },
  ]) {
    expect(route({ route: odd }), JSON.stringify(odd)).toBeNull();
  }
});

test("where it stands is a line, a page and its line, or a paragraph of a section", () => {
  const place = (over: object) => read(raw(over))?.findings[0]?.place;
  expect(place({ line: 12 })).toEqual({ kind: "line", line: 12, first: null, last: null });
  const words = { line: 12, first: 4, last: 6 };
  expect(place({ line: 12, col: 4, last_col: 6 })).toEqual({ kind: "line", ...words });
  const page = { page: 3, line: 12 };
  expect(place({ ...page, printed_line: null })).toEqual({ kind: "page", ...page, printed: null });
  expect(place({ ...page, printed_line: 145 })).toEqual({ kind: "page", ...page, printed: 145 });
  // A Word file has no lines: the engine gives that of the text it made of it as well.
  const paragraph = { heading: "Methods", paragraph: 3 };
  expect(place({ line: 40, ...paragraph })).toEqual({ kind: "paragraph", ...paragraph });
  expect(place({ line: null })).toBeNull();
});

test("the stage a paper was checked for and how much was read are kept", () => {
  const counts = { numbers: 412, not_compared: 3 };
  expect(readReport({ ok: true, findings: [], stage: "drafting", counts })).toMatchObject({
    stage: "drafting",
    counts: [
      ["numbers", 412],
      ["not_compared", 3],
    ],
  });
  expect(readReport({ ok: true, findings: [], counts: { numbers: "many" } })).toBeNull();
});

test("a build that stopped before its checks found nothing, and not nothing wrong", () => {
  const stopped = { ok: false, stage: null, counts: {}, findings: [] };
  expect(readReport(stopped)).toBeNull();
  expect(readReport({ ...stopped, stage: "design" })).toMatchObject({ findings: [] });
});

test("a comparison's mark is kept", () => {
  expect(read(raw({ mark: "stood in v1" }))?.findings[0]?.mark).toBe("stood in v1");
});

test("what the engine says of its checks is kept, each with what it is about", () => {
  const report = { ok: true, findings: [] };
  const says = (json: object) => readReport({ ...report, ...json })?.statements;
  const assurance = ["What was checked:", "", "  not checked: whether it is right"];
  expect(says({ assurance })).toEqual([{ about: "checked", says: assurance.join("\n") }]);
  const worth = { verdict: "Matches carry real information." };
  expect(
    says({
      what_a_match_is_worth: null,
      what_a_rounding_is_worth: worth,
      what_a_percentage_is_worth: worth,
      what_an_abstract_match_is_worth: worth,
      package_said: "Each file was compared.",
    }),
  ).toEqual([
    { about: "rounding", says: worth.verdict },
    { about: "percentage", says: worth.verdict },
    { about: "abstract", says: worth.verdict },
    { about: "package", says: "Each file was compared." },
  ]);
  expect(says({ what_a_match_is_worth: worth })).toEqual([{ about: "match", says: worth.verdict }]);
  expect(readReport({ ...report, assurance: "all of it" })).toBeNull();
  expect(readReport({ ...report, what_a_match_is_worth: { said: "much" } })).toBeNull();
});

test("an audit that compared no number says so", () => {
  expect(readReport({ ok: true, findings: [], compared: false })?.uncompared).toBe(true);
  expect(readReport({ ok: true, findings: [], compared: true })?.uncompared).toBe(false);
  expect(readReport({ ok: true, findings: [] })?.uncompared).toBe(false);
});

test("what a finding does not say is nothing, and not a fault", () => {
  const bare = raw({ path: null, line: null, context: null, hint: null });
  expect(read(bare)?.findings[0]).toMatchObject({ path: null, place: null, hint: null });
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
  ...(AT as Omit<Finding, "section" | "question" | "mark" | "parts">),
  section: null,
  question: false,
  mark: null,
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
  const before = [some("a"), some("b")];
  const now = [some("a", { place: { kind: "line", line: 9, first: null, last: null } }), some("c")];
  expect(compared(before, now)).toEqual({ fresh: new Set([now[1]]), gone: [before[1]] });
});

test("one of two alike that is put right is gone, and the other is not new", () => {
  const twice = [some("a"), some("a")];
  expect(compared(twice, [some("a")]).gone).toHaveLength(1);
  expect([...compared([some("a")], twice).fresh]).toEqual([twice[1]]);
});

test("two alike in one sentence are numbered, and the one left when one is put right is not", () => {
  const twice = [some("G3|unbound|45#1|161a"), some("G3|unbound|45#2|161a")];
  const once = [some("G3|unbound|45|161a")];
  expect(compared(twice, once)).toEqual({ fresh: new Set(), gone: [twice[1]] });
  expect(compared(once, twice)).toEqual({ fresh: new Set([twice[1]]), gone: [] });
});

test("of two papers that share a key, the one put right is gone, and never the other", () => {
  const at = (path: string) => ({ ...some("RCT"), path });
  const [a, b] = [at("a.md"), at("b.md")];
  const forms = (path: string, part: Finding) => some("forms", { path, parts: [part] });
  const both = [forms("a.md", a), forms("b.md", b)];
  const left = [forms("b.md", b)];
  // By its places, and by the finding they are of.
  expect(compared([some("x", { parts: [a, b] })], [some("x", { parts: [b] })]).gone).toEqual([a]);
  expect(compared([some("x", { parts: [b] })], [some("x", { parts: [a, b] })]).fresh).toEqual(
    new Set([a]),
  );
  expect(compared(both, left)).toEqual({ fresh: new Set(), gone: [both[0]] });
  expect(compared(left, both)).toEqual({ fresh: new Set([both[0]]), gone: [] });
});

test("put right in one paper and newly made in another, a finding is gone and new", () => {
  const at = (key: string, path: string) => some(key, { path });
  const [was, is] = [at("colour|-", "a.md"), at("colour|-", "b.md")];
  expect(compared([was], [is])).toEqual({ fresh: new Set([is]), gone: [was] });
  const kept = [at("other", "a.md"), at("other", "b.md")];
  expect(compared([...kept, was], [...kept, is])).toEqual({ fresh: new Set([is]), gone: [was] });
});

test("the places of a finding are new and gone by themselves, where they have a key", () => {
  const at = (key: string | null) => ({ ...some("x"), key });
  const [ci, or, rr] = [at("CI"), at("OR"), at("RR")];
  const before = [some("forms", { parts: [ci, or, at(null)] })];
  const now = [some("forms", { parts: [ci, rr, at(null)] })];
  expect(compared(before, now)).toEqual({ fresh: new Set([rr]), gone: [or] });
  // Of a finding that is new or gone whole, its places are not said a second time.
  expect(compared([], now)).toEqual({ fresh: new Set(now), gone: [] });
  expect(compared(before, [])).toEqual({ fresh: new Set(), gone: before });
});

test.each([
  ["C:\\papers\\one\\design\\plan.md", "C:\\papers\\one", "design\\plan.md"],
  ["C:\\papers\\one\\論文.md", "c:/papers/one/", "論文.md"],
  ["C:\\papers\\one-more\\a.md", "C:\\papers\\one", "C:\\papers\\one-more\\a.md"],
  ["paper/paper.md", "C:\\papers\\one", "paper/paper.md"],
])("%s, from %s, is %s", (path, folder, said) => {
  expect(placed(path, folder)).toBe(said);
});
