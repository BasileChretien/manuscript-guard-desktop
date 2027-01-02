// The figures of a paper: where each stands, followed as the files change, and what a person sees in one,
// which is filed on their own word of what they were shown.

import { expect, test } from "vitest";
import {
  canLook,
  type FiguresOf,
  FiguresOfPapers,
  figureAt,
  hiddenBy,
  isWhole,
  missingOf,
  standingOf,
} from "../../src/send/figures.ts";
import type { Begun } from "../../src/send/kept-figures.ts";
import { figuresOf, isDone } from "../../src/send/told-figures.ts";
import { done, engine, project, ROOT, settled } from "../support/ai-use.ts";
import {
  AGES,
  FIRST,
  FLOW,
  figure,
  filing,
  finding,
  looked,
  QUESTIONS,
  REVIEWS,
  reading,
  SECOND,
  says,
  told,
} from "../support/figures.ts";
import { StandInStore } from "../support/letters.ts";
import { DOCUMENT } from "../support/shell.ts";

const READ = { command: "review", values: { figures: true, json: true }, folder: ROOT };
const FILE = AGES.file;
const picture = async () => new ArrayBuffer(0);

/** The page of a paper, once the engine has said this. */
async function read(figures: object[] = [AGES], store = new StandInStore()) {
  const one = engine();
  const files = filing();
  const open = project();
  const papers = new FiguresOfPapers(one.turns, { text: files.text, picture, store });
  const its = papers.of(ROOT);
  const leave = its.enter(open);
  const tells = (...now: object[]) => one.ends(says(...now));
  await tells(...figures);
  return { ...one, files, open, papers, its, leave, tells, store };
}
const at = (its: FiguresOf, file = FILE) => {
  const one = figureAt(its.state.told, file);
  if (!one) throw new Error(`${file} is not in the paper`);
  return one;
};
const sees = (its: FiguresOf, file = FILE) => its.lookingAt(at(its, file));

const ANSWERS = {
  "values-match-results": { ok: true, note: " 63.4, as in the results " },
  "readable-and-accessible": { ok: false, note: "the grey is too light" },
};
const FOUND = [
  { key: 1, severity: "warn", words: "The label is cut.", where: "at the right" },
  { key: 2, severity: "fail", words: "No unit.", where: " " },
] as const;
const WHOLE = { who: "Ada Example ", answers: ANSWERS, found: FOUND, verdict: "concerns" } as const;
/** What the engine is given of it. */
const FINISHED = {
  ...{ figure: FILE, content_sha256: FIRST, reader: "Ada Example", verdict: "concerns" },
  checks: [
    { id: "values-match-results", ok: true, note: "63.4, as in the results" },
    { id: "readable-and-accessible", ok: false, note: "the grey is too light" },
  ],
  findings: [
    { severity: "warn", message: "The label is cut.", where: "at the right" },
    { severity: "fail", message: "No unit." },
  ],
};
/** The same once the engine has filed it. */
const ITS = {
  ...{ by: "Ada Example", verdict: "concerns", content_sha256: FIRST },
  checks: FINISHED.checks,
  raised: [
    { ...FINISHED.findings[0], answer: null },
    { ...FINISHED.findings[1], where: null, answer: null },
  ],
};
const filed = (otherwise: object = {}) => looked("ages", ITS, { state: "concerns", ...otherwise });

/** They looked at it all, and were told where it would be filed. */
async function proposed(figures: object[] = [AGES], earlier: string | null = null) {
  const page = await read(figures);
  page.its.type(at(page.its), WHOLE);
  void page.its.propose(FILE);
  await page.files.gives(earlier);
  return page;
}

test("where each stands is read as the person comes, as the app's own, and nothing is filed", async () => {
  const { jobs, files, its } = await read([AGES, FLOW]);
  expect(jobs.map(({ job, own }) => [job, own])).toEqual([[READ, true]]);
  expect(files.asked).toEqual([]);
  expect(standingOf(its.state)).toEqual({ kind: "left", count: 2, left: 1 });
  expect(its.state.told?.questions).toEqual(QUESTIONS);
});

test("it is being read until the engine has answered, and not known where it could not be", async () => {
  const one = engine();
  const its = new FiguresOfPapers(one.turns, {
    ...{ text: filing().text, picture, store: new StandInStore() },
  }).of(ROOT);
  its.enter(project());
  expect(standingOf(its.state)).toEqual({ kind: "reading" });
  await one.ends(done(null, 2), "main.md cannot be read");
  expect(standingOf(its.state)).toEqual({ kind: "unknown" });
  expect(its.state.failed).toMatchObject({ said: "main.md cannot be read" });
});

test("a paper with no figure has nothing to look at", async () => {
  const { its } = await read([]);
  expect(standingOf(its.state)).toEqual({ kind: "none" });
});

const raises = (severity: string) => ({
  raised: [{ severity, message: "The label is cut.", where: null, answer: null }],
});
test.each([
  ["nobody has looked", AGES, false],
  ["somebody has, and passes it", FLOW, true],
  ["they raise something to look at", looked("ages", raises("warn")), true],
  ["they raise something that must be put right", looked("ages", raises("fail")), false],
  ["they have concerns", looked("ages", { verdict: "concerns" }, { state: "concerns" }), false],
  ["one question is not so", looked("ages", { checks: [{ id: "a", ok: false, note: "" }] }), false],
  ["it was drawn again since", looked("ages", {}, { state: "stale" }), false],
  ["not every question was answered", looked("ages", {}, { state: "incomplete" }), false],
  ["the state is one the app does not know", looked("ages", {}, { state: "signed" }), false],
  [
    "a check stops it",
    looked("ages", {}, { findings: [finding("a", "b", { severity: "fail" })] }),
    false,
  ],
])("whether nothing of it is left to do: %s", (_, one, isIt) => {
  const figures = figuresOf(says(one))?.figures ?? [];
  expect(figures.map(isDone)).toEqual([isIt]);
});

test.each([
  ["another document", done({ ...told(AGES), schema: "manuscript-guard/check/1" })],
  ["a finding that cannot be read", says(figure("ages", { findings: [{ severity: "grave" }] }))],
  ["no document", done(null, 2)],
])("it takes nothing for the figures that is %s", (_, outcome) => {
  expect(figuresOf(outcome)).toBeNull();
});

test("what is missing is told before anything is asked of the engine", async () => {
  const { its, files } = await read();
  const missing = () => missingOf(sees(its), QUESTIONS);
  const ids = QUESTIONS.map(({ id }) => id);
  expect(missing()).toEqual({
    ...{ who: true, verdict: true, ok: ids, note: ids, severity: [], words: [] },
  });
  its.type(at(its), { ...WHOLE, found: [{ key: 4, severity: null, words: " ", where: "" }] });
  expect(missing()).toEqual({
    ...{ who: false, verdict: false, ok: [], note: [], severity: [4], words: [4] },
  });
  void its.propose(FILE);
  expect(files.asked).toEqual([]);
  its.type(at(its), WHOLE);
  expect(isWhole(missing())).toBe(true);
});

test("the engine first only says where it would be, and it is filed on the yes", async () => {
  const { its, files, jobs, tells } = await proposed();
  expect(files.asked).toEqual([
    {
      folder: ROOT,
      look: true,
      reading: { schema: "manuscript-guard/figure-reading/1", ...FINISHED },
    },
  ]);
  expect(its.state.last).toEqual({
    ...{ file: FILE, isLook: true },
    said: { kind: "given", value: { file: "figures/ages.review.yaml", earlier: null } },
  });
  void its.give(FILE);
  expect(its.state.doing).toBe("filing");
  // The paper is read once more first, as the person's own.
  expect(jobs.slice(1).map(({ job, own }) => [job, own])).toEqual([[READ, false]]);
  await tells(AGES);
  expect(files.asked.map(({ look }) => look)).toEqual([true, false]);
  expect(files.asked[1]?.reading).toEqual(files.asked[0]?.reading);
  await files.gives();
  await tells(filed());
  expect(its.state).toMatchObject({
    ...{ doing: null, last: null, begun: [] },
    filed: { figure: FILE, file: "figures/ages.review.yaml", earlier: null },
  });
  expect(at(its).reading?.by).toBe("Ada Example");
});

test("nothing is filed with no word of what was shown, nor twice", async () => {
  const { its, files, tells } = await read();
  its.type(at(its), WHOLE);
  void its.give(FILE);
  expect(files.asked).toEqual([]);
  void its.propose(FILE);
  void its.give(FILE);
  await files.gives();
  void its.give(FILE);
  void its.give(FILE);
  void its.propose(FILE);
  await tells(AGES);
  await files.gives();
  expect(files.asked.map(({ look }) => look)).toEqual([true, false]);
});

test("what is typed after the engine answered is not what it answered", async () => {
  const { its, files } = await proposed();
  its.type(at(its), { who: "Bo Sample" });
  expect(its.state.last).toBeNull();
  void its.give(FILE);
  expect(files.asked).toHaveLength(1);
  // Nor is what is typed while it looks.
  void its.propose(FILE);
  its.type(at(its), { who: "Cy Case" });
  await files.gives();
  expect(its.state.last).toBeNull();
});

test("while it is filed, nothing of it can be changed or thrown away", async () => {
  const { its, files, tells } = await proposed();
  void its.give(FILE);
  its.type(at(its), { who: "Bo Sample" });
  its.drop(FILE);
  expect(sees(its).who).toBe("Ada Example ");
  await tells(AGES);
  expect(files.asked[1]?.reading.reader).toBe("Ada Example");
});

test.each([
  ["it was drawn again", { content_sha256: SECOND }],
  ["its caption is another", { legend: null }],
  ["its text for blind readers is another", { alt: "Ages." }],
  ["somebody else has looked", { state: "passed", reading: reading() }],
  ["it is taken from outside the paper's folder", { outside: true }],
])("where %s since, nothing is filed and it is shown as it is now", async (_, now) => {
  const { its, files, tells } = await proposed();
  void its.give(FILE);
  await tells(figure("ages", now));
  expect(files.asked).toHaveLength(1);
  expect(its.state).toMatchObject({ doing: null, last: { said: { kind: "changed" } } });
  expect(at(its)).toMatchObject(now);
});

test("where another picture has its name since, nothing is filed", async () => {
  const { its, files, tells } = await proposed();
  void its.give(FILE);
  await tells(AGES, figure("b", { file: FILE }));
  expect(files.asked).toHaveLength(1);
  expect(its.state.last).toMatchObject({ said: { kind: "changed" } });
});

test("nothing is asked of a picture that the person cannot be shown", async () => {
  const { its, files, open, tells } = await read();
  its.type(at(its), WHOLE);
  await open.becomes({ changes: 1 });
  await tells(figure("ages", { outside: true }));
  await its.propose(FILE);
  expect(files.asked).toEqual([]);
  // What they wrote is still theirs.
  expect(its.state.begun).toHaveLength(1);
});

test("the same is found while the question is open", async () => {
  const { its, files, open, tells } = await proposed();
  await open.becomes({ changes: 1 });
  await tells(figure("ages", { content_sha256: SECOND }));
  expect(its.state.last).toMatchObject({ said: { kind: "changed" } });
  void its.give(FILE);
  expect(files.asked).toHaveLength(1);
});

test("another figure that changed is nothing to this one", async () => {
  const { its, files, tells } = await proposed([AGES, FLOW]);
  void its.give(FILE);
  await tells(AGES, looked("flow", {}, { content_sha256: SECOND, state: "stale" }));
  expect(files.asked).toHaveLength(2);
});

test("of a figure drawn again each question is open again, and what was written stays", async () => {
  const { its, open, tells } = await read();
  its.type(at(its), WHOLE);
  await open.becomes({ changes: 1 });
  await tells(figure("ages", { content_sha256: SECOND }));
  expect(sees(its)).toEqual({
    ...{ file: FILE, who: "Ada Example ", found: FOUND, verdict: null, again: "picture" },
    shown: { digest: SECOND, legend: AGES.legend.text, alt: null },
    answers: {
      "values-match-results": { ok: null, note: " 63.4, as in the results " },
      "readable-and-accessible": { ok: null, note: "the grey is too light" },
    },
  });
  // The words beside it change after that. That it was drawn again is still said.
  await open.becomes({ changes: 2 });
  await tells(figure("ages", { content_sha256: SECOND, legend: null }));
  expect(sees(its)).toMatchObject({ again: "picture", shown: { legend: null } });
});

test("of one whose caption alone changed, that is said", async () => {
  const { its, open, tells } = await read();
  its.type(at(its), WHOLE);
  await open.becomes({ changes: 1 });
  await tells(figure("ages", { legend: null }));
  expect(sees(its)).toMatchObject({ again: "words", verdict: null });
});

test.each([
  ["drawn again since", -32003, { kind: "changed" }],
  ["held by another program", -32004, { kind: "held", said: "a fault" }],
  ["refused", -32602, { kind: "refused", said: "a fault" }],
])("the engine files none that is %s, and what was typed stays", async (_, code, said) => {
  const { its, files, tells } = await proposed();
  void its.give(FILE);
  await tells(AGES);
  await files.refuses(code, `${code === -32602 ? "figure/finish: " : ""}a fault`);
  await tells(AGES);
  expect(its.state).toMatchObject({ doing: null, filed: null, last: { isLook: false, said } });
  expect(sees(its)).toMatchObject(WHOLE);
});

test("with no answer, the paper says whether it was filed", async () => {
  const before = await proposed();
  void before.its.give(FILE);
  await before.tells(AGES);
  await before.files.answers({ kind: "lost" });
  await before.tells(filed({ earlier: [{ file: "review/figures/ages.1.yaml", reading: null }] }));
  expect(before.its.state).toMatchObject({
    ...{ last: null, begun: [] },
    filed: {
      ...{ figure: FILE, file: "figures/ages.review.yaml" },
      earlier: "review/figures/ages.1.yaml",
    },
  });
  const other = await proposed();
  void other.its.give(FILE);
  await other.tells(AGES);
  await other.files.answers({ kind: "lost" });
  await other.tells(AGES);
  expect(other.its.state).toMatchObject({ filed: null, last: { said: { kind: "lost" } } });
  expect(sees(other.its)).toMatchObject(WHOLE);
});

test("where the paper cannot be read before it is filed, nothing is", async () => {
  const { its, files, ends } = await proposed();
  void its.give(FILE);
  await ends(done(null, 2), "main.md cannot be read");
  expect(files.asked).toHaveLength(1);
  expect(its.state).toMatchObject({
    ...{ doing: null, last: { isLook: true, said: { kind: "unread" } } },
    failed: { said: "main.md cannot be read" },
  });
});

test("one that is being filed as they leave and come again is filed all the same", async () => {
  const { its, files, open, leave, jobs } = await proposed();
  void its.give(FILE);
  leave();
  its.enter(open);
  jobs[1]?.end(says(AGES));
  await settled();
  expect(files.asked.map(({ look }) => look)).toEqual([true, false]);
});

test("how the last one went is not said again to who comes back", async () => {
  const { its, leave, open } = await proposed();
  leave();
  its.enter(open);
  expect(its.state.last).toBeNull();
  expect(sees(its)).toMatchObject(WHOLE);
});

test("who looked is proposed for the next figure, and nothing else is", async () => {
  const { its } = await read([AGES, figure("flow")]);
  its.type(at(its), WHOLE);
  expect(sees(its, "figures/flow.svg")).toMatchObject({
    ...{ who: "Ada Example ", answers: {}, found: [], verdict: null },
  });
});

const kept = (store: StandInStore): Begun[] => JSON.parse(store.kept.get(ROOT) ?? '{"all":[]}').all;

test("what they saw is on this computer until it is filed, and comes back after the app was closed", async () => {
  const store = new StandInStore();
  const before = await read([AGES], store);
  before.its.type(at(before.its), { who: "Ada Example" });
  await before.papers.keepNow();
  expect(kept(store)).toEqual([]);
  before.its.type(at(before.its), WHOLE);
  await before.papers.keepNow();
  const { again: _, ...one } = sees(before.its);
  expect(kept(store)).toEqual([one]);
  const after = await read([AGES], store);
  expect(sees(after.its)).toEqual({ ...one, again: null });
  after.its.drop(FILE);
  await after.papers.keepNow();
  expect(store.kept.size).toBe(0);
});

test("what comes back is asked again where the figure was drawn again meanwhile", async () => {
  const store = new StandInStore();
  const before = await read([AGES], store);
  before.its.type(at(before.its), WHOLE);
  await before.papers.keepNow();
  const after = await read([figure("ages", { content_sha256: SECOND })], store);
  await settled();
  expect(sees(after.its)).toMatchObject({ again: "picture", verdict: null });
});

test("what is kept and cannot be read is said, and goes as the person says so", async () => {
  const store = new StandInStore();
  store.kept.set(ROOT, '{"all":[{"file":"figures/ages.svg"}]}');
  const { its, papers } = await read([AGES], store);
  expect(its.onDisk.unread).toEqual({ said: null });
  its.discard();
  await papers.keepNow();
  expect(its.onDisk.unread).toBeNull();
  expect(store.kept.size).toBe(0);
});

test("a picture that its name does not lead to is told from one that it does", () => {
  const away = { file: "away.png" };
  const why = (...all: object[]) => {
    const figures = figuresOf(says(...all));
    return figures?.figures.map((one) => hiddenBy(figures, one));
  };
  // Beside the paper, where the name of a picture has no folder either.
  expect(why(figure("a", away), FLOW)).toEqual([null, null]);
  expect(why(figure("a", { ...away, outside: true }), FLOW)).toEqual(["outside", null]);
  expect(why(figure("a", away), figure("b", away), FLOW)).toEqual(["same_name", "same_name", null]);
  expect(why(figure("a", { ...away, outside: true }), figure("b", away))).toEqual([
    ...["outside", "same_name"],
  ]);
});

test("an engine that does not say where a picture is, is not understood", () => {
  const { outside: _outside, ...unsaid } = AGES;
  expect(figuresOf(says(unsaid))).toBeNull();
});

test("there is a line for them where the engine can say which there are", () => {
  const having = (...commands: object[]) =>
    canLook({ ...DOCUMENT, commands } as Parameters<typeof canLook>[0]);
  expect(having(REVIEWS)).toBe(true);
  expect(having()).toBe(false);
  const { json } = REVIEWS.arguments.properties;
  expect(having({ ...REVIEWS, arguments: { ...REVIEWS.arguments, properties: { json } } })).toBe(
    false,
  );
});
