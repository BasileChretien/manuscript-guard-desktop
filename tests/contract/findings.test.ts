// The findings view reads what the pinned engine prints: an invented paper is audited, compared with
// its next version, and a new project is checked.

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type PinnedEngine, startPinnedEngine, startPython } from "../../scripts/pinned-engine.ts";
import { accept } from "../../src/engine/capabilities.ts";
import { ABOUT, readReport } from "../../src/findings/findings.ts";

const PAPER = `# An invented paper

## Abstract

Of 120 participants, 45 (37.5%) improved: 論文.

## Results

Of 120 participants, 46 (37.5%) improved, with an odds ratio of 1.82 (95% CI 1.10 to 3.01).
`;

/** One short form that is not defined, and two works whose kind cannot be told. */
const LISTS = `# Results

Of 120 participants, 45 improved [1,2], by RCT.

# References

1. Lee C. A report on trials. Technical report 12. 2017.
2. Roe B. Another report on trials. Technical report 14. 2018.
`;

/** What the reader reads, by where it stands. */
const READ = {
  report: [...Object.keys(ABOUT), "ok", "findings", "compared", "assurance", "package_said"],
  finding: ["gate", "code", "severity", "message", "path", "context", "hint", "key", "section"]
    .concat(["question", "mark", "forms", "entries"])
    .concat(["line", "page", "printed_line", "heading", "paragraph"]),
};
/** What it leaves out, and why the person loses nothing by it. */
const LEFT_OUT = {
  counts: "how many of each, which the findings show",
  abstract_compared: "where it was not, a finding says so",
  stage: "the person chose it",
  old: "the person chose it",
  new: "the person chose it",
  letter: "the person chose it",
  comments: "the person chose it",
  counted: "what `--strict` goes by",
  said: "the parts of the message, for whoever translates it",
  key_from: "how the key was made",
  col: "the line is enough to find it",
  form: "the message says it",
  entry: "the message says it",
  passed_over: "short forms that ask nothing of the author",
  passed_over_by: "short forms that ask nothing of the author",
};

let engine: PinnedEngine;
let folder: string;

beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), "manuscript-guard-desktop-"));
  writeFileSync(join(folder, "paper.md"), PAPER);
  writeFileSync(join(folder, "next.md"), PAPER.replace("1.82", "1.92"));
  writeFileSync(join(folder, "results.csv"), "group,n,improved\nall,120,46\n");
  engine = startPinnedEngine();
});
afterAll(async () => {
  await engine.stop();
  rmSync(folder, { recursive: true, force: true });
});

/** What a report says that the reader neither reads nor is known to leave out. */
function unknown(json: unknown): string[] {
  const report = json as { findings: Record<string, unknown>[] };
  const places = report.findings.flatMap((one) => [one.forms ?? [], one.entries ?? []].flat());
  const left = Object.keys(LEFT_OUT);
  const names = (all: object[], read: string[]) =>
    all.flatMap(Object.keys).filter((one) => !read.includes(one) && !left.includes(one));
  const found = [...report.findings, ...(places as object[])];
  return [...new Set([...names([report], READ.report), ...names(found, READ.finding)])];
}

/** What Python prints, as JSON, with the engine's packages at hand. */
async function printed(program: string): Promise<unknown> {
  const python = startPython(["-c", program]);
  python.stdin?.end();
  let said = "";
  for await (const chunk of python.stdout) said += chunk;
  return JSON.parse(said);
}

async function report(command: string, values: Record<string, unknown>, where = folder) {
  const { ended } = engine.client.run({ command, values, folder: where }, () => undefined);
  const outcome = await ended;
  if (outcome.kind !== "done") throw new Error(`${command}: ${JSON.stringify(outcome)}`);
  expect(unknown(outcome.json), command).toEqual([]);
  const read = readReport(outcome.json);
  expect(read, command).not.toBeNull();
  expect(read?.findings.length, command).toBeGreaterThan(0);
  return { read, exit: outcome.exit };
}

test("an audit's findings are read, with the verdict its exit status does not give", async () => {
  const values = { paper: ["paper.md"], against: ["results.csv"], json: true };
  const { read, exit } = await report("audit", values);
  expect(exit).toBe(0);
  expect(read?.ok).toBe(false);
  expect(read?.findings[0]).toMatchObject({
    severity: "fail",
    place: { line: 5 },
    path: "paper.md",
  });
}, 60_000);

test("a finding on several places keeps each of them", async () => {
  writeFileSync(join(folder, "lists.md"), LISTS);
  const { read } = await report("audit", { paper: ["lists.md"], json: true });
  const parts = (code: string) => read?.findings.find((one) => one.code === code)?.parts;
  expect(parts("reference-not-sorted")).toMatchObject([
    { message: expect.stringContaining("entry 1"), path: "lists.md", place: { line: 7 } },
    { message: expect.stringContaining("entry 2"), path: "lists.md", place: { line: 8 } },
  ]);
  expect(parts("abbreviation-undefined")).toMatchObject([
    { message: expect.stringContaining("RCT"), path: "lists.md", place: { line: 3 } },
  ]);
}, 60_000);

test("the engine says in words what each of its gates holds a paper to", async () => {
  const taken = accept(await engine.client.capabilities());
  if (taken.kind !== "accepted") throw new Error(taken.kind);
  for (const gate of taken.capabilities.gates) expect(gate.says, gate.id).toMatch(/\p{L}/u);
});

test("a page of a PDF and a paragraph of a Word file are given under the names that are read", async () => {
  const [page, paragraph] = (await printed(`
import json
from manuscript_guard.auditing.paragraphs import Paragraph
from manuscript_guard.auditing.pdf import Place
print(json.dumps([Place(3, 12, 145).as_dict(), Paragraph("Methods", 2).as_dict()]))`)) as object[];
  const at = { gate: "G14", code: "c", severity: "info", message: "m", key: "k", line: 40 };
  const read = readReport({
    ok: true,
    findings: [page, paragraph].map((one) => ({ ...at, ...one })),
  });
  expect(read?.findings.map((one) => one.place)).toEqual([
    { kind: "page", page: 3, line: 12, printed: 145 },
    { kind: "paragraph", heading: "Methods", paragraph: 2 },
  ]);
}, 30_000);

test("a thing the engine would say of a finding and the view would not is noticed", () => {
  const json = {
    ok: true,
    grade: 1,
    findings: [{ gate: "G3", doubt: "some", forms: [{ of: 1 }] }],
  };
  expect(unknown(json)).toEqual(["grade", "doubt", "of"]);
});

test("a comparison's findings are read, and which of them the new version brought", async () => {
  const { read } = await report("compare", { old: "paper.md", new: "next.md", json: true });
  const marks = new Set(read?.findings.map((one) => one.mark));
  expect(marks).toContain("stood in v1");
}, 60_000);

test("a check's findings are read", async () => {
  const { ended } = engine.client.run(
    { command: "init", values: { path: "project" }, folder },
    () => undefined,
  );
  expect(await ended).toMatchObject({ kind: "done", exit: 0 });
  await report("check", { json: true }, join(folder, "project"));
}, 90_000);
