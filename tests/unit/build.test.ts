import { expect, test, vi } from "vitest";
import {
  asShown,
  Builds,
  insteadOf,
  isApart,
  isUnfinished,
  onTheWeb,
  toldOf,
  wentHow,
} from "../../src/build/build.ts";
import { readTold } from "../../src/build/told.ts";
import { Desk, type Run } from "../../src/commands/desk.ts";
import type { JobEvent, Outcome } from "../../src/engine/client.ts";
import { readReport } from "../../src/findings/findings.ts";
import {
  FINDING,
  file,
  held,
  kept,
  NO_ZOTERO,
  PERHAPS_ZOTERO,
  REFUSED,
  said,
  stopped,
} from "../support/build.ts";
import { command } from "../support/shell.ts";

const BUILD = command("build", "produce the .docx");
const ROOT = "C:\\papers\\論文 1";
const WORD = `${ROOT}\\out\\manuscript.docx`;
const DRAFT = `${ROOT}\\out\\manuscript.UNCHECKED.docx`;

interface Ending {
  exit?: number;
  more?: object;
  step?: string | null;
  printed?: string;
  outcome?: Outcome;
}

/** A build that ended, in which the engine said this. */
const ended = (
  json: unknown,
  { exit = 0, more = {}, step = "look-over", printed = "", outcome }: Ending = {},
): Run => ({
  ...{ kind: "ended", folder: ROOT, more: { json: true, ...more }, printed, cut: false },
  step: step === null ? null : { step, done: 0, total: 0 },
  ...{ report: readReport(json), before: null },
  outcome: outcome ?? { kind: "done", exit, line: [], json },
});

test("what was built is listed by its kind, the paper first, each kind in the engine's order", () => {
  const all = [
    file(`${ROOT}\\out\\latex`, "latex-source"),
    file(`${ROOT}\\out\\checker-b.html`, "checker-page"),
    file(`${ROOT}\\out\\one of a later engine.docx`, "of a later engine"),
    file(`${ROOT}\\out\\checker-a.html`, "checker-page"),
    file(`${ROOT}\\out\\supplementary.docx`, "supplement", false),
    file(WORD),
  ];
  const told = readTold(said(WORD, { built: all }));
  const unknown = { ...all[2], kind: null };
  expect(told?.built).toEqual([all[5], all[4], all[0], all[1], all[3], unknown]);
});

test("each reason not to send it is said once, though the engine gives it two codes", () => {
  const says = "The supplement is not built.";
  const against = [
    { code: "supplement-not-built", says },
    { code: "stopped", says },
    { code: "names-author", says: "The document names an author." },
  ];
  expect(readTold(held(WORD, "", "", { not_sendable: against }))?.against).toEqual([
    says,
    "The document names an author.",
  ]);
});

test.each<[string, unknown]>([
  ["nothing", null],
  ["a list", []],
  ["a build that does not say whether it can be sent", said(WORD, { sendable: undefined })],
  ["one that can be sent with a reason not to", held(WORD, "x", "no", { sendable: true })],
  ["one that cannot, with no reason", said(WORD, { sendable: false })],
  ["a reason with no words", held(WORD, "unchecked", "")],
  ["files that are no list", said(WORD, { built: {} })],
  ["a file with no path", said(WORD, { built: [{ ...file(WORD), path: "" }] })],
  ["a file that may be checked", said(WORD, { built: [{ ...file(WORD), checked: null }] })],
  ["an engine that keeps no copy", said(WORD, { kept: undefined })],
  ["a copy with no path", said(WORD, { kept: [kept(ROOT, { copy: null })] })],
  ["a copy that may be read", said(WORD, { kept: [kept(ROOT, { importable: "yes" })] })],
  ["something to do with no words", said(WORD, { before_sending: [{ code: "x" }] })],
  ["an error left out", said(WORD, { error: undefined })],
  ["an error that says nothing of another way", stopped("build", "no", null as never)],
  ["another way with no words", stopped("build", "no", [{ says: "", values: { offline: true } }])],
  ["citations that are text for no reason said", said(WORD, { mode_why: 1 })],
  ["a stage left out", said(WORD, { stage: undefined })],
])("what cannot be read whole is not read at all: %s", (_, json) => {
  expect(readTold(json)).toBeNull();
  expect(wentHow(ended(json))).toBe("unread");
});

test("a finding the app cannot read is not passed over", () => {
  const run = ended(said(WORD, { findings: [{ severity: "fail" }] }));
  expect(run).toMatchObject({ report: null });
  expect(wentHow(run)).toBe("unread");
  // Before the checks are made there is none.
  expect(wentHow(ended({ ...stopped("project", "no"), stage: null }, { exit: 2 }))).toBe("not");
});

test.each([
  ["sendable", said(WORD), 0],
  // An unchecked paper ends with 0, and is not one to send.
  ["held", held(DRAFT, "unchecked", "1 check(s) were failing", { ok: true }), 0],
  ["held", held(WORD, "names-author", "The document names an author."), 1],
  ["not", REFUSED, 1],
  ["not", stopped("held-open", "it is probably open in Word"), 2],
  // The paper is what the page is about, whatever else was made.
  ["not", held("", "stopped", "no", { built: [file(`${ROOT}\\a.html`, "code-links")] }), 2],
] as const)("a build that went so is said to be %s", (how, json, exit) => {
  expect(wentHow(ended(json, { exit }))).toBe(how);
});

test.each<Outcome>([
  { kind: "stopped" },
  { kind: "lost" },
  { kind: "busy", command: "check", isElsewhere: false },
])("one that did not run to its end is said as any other: %s", (outcome) => {
  const run = ended(null, { outcome });
  expect(wentHow(run)).toBeNull();
  expect(toldOf(run)).toBeNull();
});

const LIVE = { live: true, unchecked: false };
test.each([
  ["a draft, as it was asked for", REFUSED, {}, [["draft", { ...LIVE, unchecked: true }]]],
  [
    "a draft, with the citations as text",
    REFUSED,
    { offline: true },
    [["draft", { live: false, unchecked: true }]],
  ],
  ["the citations as text", NO_ZOTERO, {}, [["plain", { ...LIVE, live: false }]]],
  [
    "a draft still, with the citations as text",
    NO_ZOTERO,
    { skip_checks: true },
    [["plain", { live: false, unchecked: true }]],
  ],
  ["nothing where the engine knows of nothing", stopped("latex", "! Undefined"), {}, []],
  [
    "nothing the page has no words for",
    stopped("options", "no", [{ says: "Give --marked-up as well.", values: { marked_up: true } }]),
    {},
    [],
  ],
  [
    "nothing where more than that is needed",
    stopped("options", "no", [{ says: "x", values: { offline: true, latex: false } }]),
    {},
    [],
  ],
  ["nothing of a paper that was built", said(WORD), {}, []],
] as const)("what can be built instead is %s", (_, json, more, ways) => {
  const found = insteadOf(ended(json, { exit: 1, more }));
  expect(found.map(({ how, wanted }) => [how, wanted])).toEqual(ways);
});

test("another way is said as the engine says it, with the case it holds in", () => {
  const [way] = insteadOf(ended(PERHAPS_ZOTERO, { exit: 2 }));
  expect(way?.says).toMatch(/^If Zotero is not running/);
});

test.each<[boolean, string | null, string, Outcome]>([
  [true, "write", "", { kind: "stopped" }],
  [true, "look-over", "a warning\n", { kind: "late" }],
  [true, "supplement", "", { kind: "lost" }],
  // It failed over it halfway.
  [true, "write", "", { kind: "refused", said: "an error of its own" }],
  // An engine that says no step.
  [true, null, "built something\n", { kind: "stopped" }],
  // The engine checks the project before it writes anything.
  [false, "check", "", { kind: "stopped" }],
  [false, "check", "", { kind: "lost" }],
  // It never began: it waited for another job, or the engine would not run it.
  [false, null, "", { kind: "stopped" }],
  [false, null, "", { kind: "busy", command: "check", isElsewhere: false }],
  [false, null, "", { kind: "refused", said: "the folder is not a folder" }],
])("whether it may have left a document half made is %s: at %s", (is, step, printed, outcome) => {
  expect(isUnfinished(ended(null, { step, printed, outcome }))).toBe(is);
});

test.each([
  [true, stopped("latex", "LaTeX stopped")],
  [true, held(WORD, "names-author", "The document names an author.")],
  [false, REFUSED],
  [false, held(DRAFT, "unchecked", "1 failing", { ok: true, findings: [FINDING] })],
  [false, said(WORD)],
  [false, { ok: true }],
])("what stands against a paper is no finding's: %s", (is, json) => {
  expect(isApart(ended(json, { exit: 1 }))).toBe(is);
});

test("what cannot be read whole is shown as what was printed alone", () => {
  const run = ended(stopped("held-open", "it is probably open in Word"), { exit: 2 });
  expect(asShown(run)).toBe(run);
  const unread = ended({ ...stopped("latex", "no"), kept: null }, { exit: 2, printed: "all" });
  expect(unread).toMatchObject({ report: { ok: false } });
  expect(asShown(unread)).toMatchObject({
    ...{ report: null, printed: "all", outcome: { kind: "done", exit: 2, json: null } },
  });
  const running = { ...run, kind: "running", stopping: false } as Run;
  expect(asShown(running)).toBe(running);
  const lost = ended(null, { outcome: { kind: "lost" } });
  expect(asShown(lost)).toBe(lost);
});

test("another way still makes the copy with the changes marked, where one was asked for", () => {
  const more = { offline: true, marked_up: true, since: "D:\\sent.docx" };
  const [draft] = insteadOf(ended(REFUSED, { exit: 1, more }));
  expect(draft?.wanted).toEqual({
    ...{ live: false, unchecked: true },
    marked: { since: "D:\\sent.docx", inColour: false },
  });
});

test("what the build may fetch from the web is what the engine says of it", () => {
  const sends = (says: string, unless: { argument: string }[]) => ({
    ...{ kind: "sends", says, when: [], unless, yes: null, keys: false },
  });
  const { arguments: takes, ...other } = BUILD;
  const flag = { type: "boolean", "x-argv": { option: "--offline", sets: true } } as const;
  const build = {
    ...other,
    arguments: { ...takes, properties: { ...takes.properties, offline: flag } },
    effects: [sends("the filter", [{ argument: "offline" }]), sends("an image", [])],
    undeclared: [],
  };
  expect(onTheWeb(build, { live: false, unchecked: false })).toEqual(["an image"]);
  expect(onTheWeb(build, LIVE)).toEqual(["the filter", "an image"]);
});

/** Builds whose engine says what the test has it say. */
function building() {
  const jobs: { asked: object; on: (event: JobEvent) => void; end: (outcome: Outcome) => void }[] =
    [];
  const engine = {
    run: (asked: object, on: (event: JobEvent) => void) => {
      const { promise, resolve } = Promise.withResolvers<Outcome>();
      jobs.push({ asked, on, end: resolve });
      return { ended: promise, stop: () => resolve({ kind: "stopped" }) };
    },
  };
  const project = { built: vi.fn() };
  const documents = { open: vi.fn(async () => {}), show: vi.fn(async () => {}) };
  return { builds: new Builds(new Desk(engine), documents, project), jobs, project };
}

test.each([
  [{ live: false, unchecked: false }, { offline: true }],
  [
    { live: false, unchecked: true },
    { offline: true, skip_checks: true },
  ],
  [{ live: true, unchecked: false }, {}],
  [
    { live: false, unchecked: false, marked: { since: null, inColour: false } },
    { offline: true, marked_up: true },
  ],
  [
    { live: false, unchecked: false, marked: { since: "D:\\sent.docx", inColour: true } },
    { offline: true, marked_up: true, since: "D:\\sent.docx", highlight: true },
  ],
])("asked for %o, the engine is given %o", (wanted, values) => {
  const { builds, jobs } = building();
  void builds.start(BUILD, ROOT, wanted);
  expect(jobs.map((one) => one.asked)).toEqual([
    { command: "build", values: { json: true, ...values }, folder: ROOT },
  ]);
});

const done = (json: unknown, exit = 0): Outcome => ({ kind: "done", exit, line: [], json });
test.each<[boolean, string, string[], Outcome]>([
  [false, "its checks refused it", ["check"], done(REFUSED, 1)],
  [true, "it was built", ["check", "write", "look-over"], done(said(WORD))],
  // On a text pandoc reads otherwise than the checks, the engine removes the document it had made.
  [true, "it stopped with none", ["check", "write"], done(stopped("misread", "otherwise"), 1)],
  [true, "it was stopped as it wrote", ["check", "write"], { kind: "stopped" }],
  [false, "it was stopped as it checked", ["check"], { kind: "stopped" }],
  [false, "it never began", [], { kind: "refused", said: "no such folder" }],
])("that the project is looked at again is %s where %s", async (is, _, steps, outcome) => {
  const { builds, jobs, project } = building();
  const all = builds.start(BUILD, ROOT, { live: false, unchecked: false });
  for (const step of steps) jobs[0]?.on({ kind: "step", step, done: 0, total: 0 });
  jobs[0]?.end(outcome);
  await all;
  expect(project.built.mock.calls).toEqual(is ? [[ROOT]] : []);
});
