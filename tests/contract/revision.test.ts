// The revised version of a paper against the pinned engine: what the page asks for by name is there, the
// engine's parts and steps are those the app has words for, and two versions of an invented paper are
// compared as the page has them compared.

import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { text } from "node:stream/consumers";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type PinnedEngine, startPinnedEngine, startPython } from "../../scripts/pinned-engine.ts";
import { Audit, filesOf, STEPS } from "../../src/audit/audit.ts";
import {
  askedAgain,
  COMPARE_STEPS,
  COMPARED,
  PARTS,
  type Part,
  partedAgain,
  partsOf,
  STOOD,
} from "../../src/audit/revision.ts";
import { Desk } from "../../src/commands/desk.ts";
import { fieldsOf } from "../../src/commands/form.ts";
import type { Capabilities, Command } from "../../src/engine/capabilities.ts";

const NAMES = `
import json
from manuscript_guard.auditing.progress import COMPARE_STEPS
from manuscript_guard.comparing.report import ORDER, STOOD_IN_V1
print(json.dumps([list(ORDER), STOOD_IN_V1, list(COMPARE_STEPS)]))
`;

const paper = (others: number, says: string) => `# Abstract

Of 120 participants, 45 fell.

# Methods

We counted falls.

# Results

Of 120 participants, 45 fell (Table 1).

Table 1. Falls by arm.

| Arm | Falls |
|---|---|
| Treated | 20 |
| Others | ${others} |

# Discussion

${says}
`;
const LETTER = `We thank the reviewer.

We now write "Falls were counted at each visit by one nurse".
`;
const MINE = `1. Table 1: the rows do not add up to the total.

2. You write "The treatment prevents falls in everyone", which goes too far.

3. The paper is long.
`;

const home = mkdtempSync(join(tmpdir(), "manuscript-guard-test-論文-"));
const at = (name: string) => join(home, name);
let engine: PinnedEngine;
let command: Command;
let names: [string[], string, string[]];

beforeAll(async () => {
  writeFileSync(at("v1.md"), paper(24, "The treatment prevents falls in everyone."));
  writeFileSync(at("論文 v2.md"), paper(25, "Falls were counted at each visit by one nurse."));
  writeFileSync(at("letter.md"), LETTER);
  writeFileSync(at("mine.txt"), MINE);
  const python = startPython(["-c", NAMES]);
  const [said, log] = await Promise.all([text(python.stdout), text(python.stderr)]);
  expect(log).toBe("");
  names = JSON.parse(said);
  engine = startPinnedEngine();
  const { commands } = (await engine.client.capabilities()) as Capabilities;
  command = commands.find((one) => one.name === "compare") as Command;
});
afterAll(async () => {
  await engine.stop();
  rmSync(home, { recursive: true, force: true });
});

/** The comparison as the page makes it, once it has ended. */
async function compared(form: Record<string, string>) {
  const desk = new Desk(engine.client);
  const folder = mkdtempSync(join(tmpdir(), "manuscript-guard-test-files-"));
  const names = { report: "a.pdf", commented: "a.docx", cited: "a.html", draft: "draft.md" };
  const places = Object.fromEntries(
    Object.entries(names).map(([one, name]) => [one, join(folder, name)]),
  ) as typeof names;
  const audit = new Audit(desk, { make: async () => places, save: async () => false });
  for (const [name, value] of Object.entries(form)) desk.fill(command, name, value);
  const { audit: wanted } = askedAgain(command, desk, at("論文 v2.md"));
  if (!wanted) throw new Error("the form does not stand");
  const seen = new Set<string>();
  const { promise, resolve } = Promise.withResolvers<void>();
  desk.subscribe(() => {
    const { run } = desk.of(command);
    if (run?.kind === "running" && run.step) seen.add(run.step.step);
    if (run?.kind === "ended") resolve();
  });
  await audit.start(command, wanted);
  await promise;
  const { run } = desk.of(command);
  if (run?.kind !== "ended") throw new Error("it has not ended");
  const draft = existsSync(places.draft) ? readFileSync(places.draft, "utf-8") : null;
  rmSync(folder, { recursive: true });
  return { run, draft, seen: [...seen] };
}

test("each argument of a comparison is asked for, given, left out, or among the others", () => {
  const every = fieldsOf(command);
  const { first, others } = partedAgain(command);
  expect(first.map((one) => one.name)).toEqual(COMPARED.first);
  expect(new Set(first.map((one) => one.kind))).toEqual(new Set(["path"]));
  const all = [...first, ...others].map((one) => one.name);
  expect([...all, ...COMPARED.given, ...COMPARED.left].sort()).toEqual(
    every.map((one) => one.name).sort(),
  );
});

test("the engine's parts, its mark and its steps are those the app has words for", () => {
  const [order, stood, steps] = names;
  expect(order.toSorted()).toEqual(Object.values(PARTS).toSorted());
  expect(stood).toBe(STOOD);
  expect(steps).toEqual(COMPARE_STEPS);
});

test("a revision is set beside the version before it, with the letter and the comments", async () => {
  const before = readdirSync(home).sort();
  const { run, draft, seen } = await compared({
    old: at("v1.md"),
    response: at("letter.md"),
    comments: at("mine.txt"),
  });
  expect(run.outcome).toMatchObject({ kind: "done", exit: 0 });
  if (!run.report) throw new Error("it has no report");
  const parts = partsOf(run.report);
  // Every finding is in one part, and once.
  const all = parts.flatMap(({ found, stood, same }) => [...found, ...stood, ...same]);
  expect(all).toHaveLength(run.report.findings.length);
  expect(new Set(all)).toEqual(new Set(run.report.findings));
  expect(parts.every((one) => one.id !== null)).toBe(true);
  const says = (id: Part["id"]) =>
    parts.find((one) => one.id === id)?.found.map((one) => one.message);
  expect(says("comments")).toEqual([
    expect.stringMatching(/^comment 1: it names Table 1/),
    expect.stringMatching(/^comment 2: the passage it quotes changed/),
    expect.stringMatching(/^comment 3: not matched/),
  ]);
  expect(says("letter")?.join()).toMatch(/new as quoted/);
  expect(says("tables")?.join()).toMatch(/'24' in v1, '25' in v2/);
  const sections = parts.find((one) => one.id === "sections");
  expect(sections?.same.length).toBeGreaterThan(0);
  expect(sections?.found.every((one) => !/the same in both/.test(one.message))).toBe(true);
  // What it wrote is where the app makes a copy from, and nothing is beside the papers.
  expect(filesOf(run)).toEqual({ written: ["draft"], missing: [] });
  expect(draft).toMatch(/## What was read/);
  expect(readdirSync(home).sort()).toEqual(before);
  // It audits each version, and says the steps of that as well.
  expect([...COMPARE_STEPS, ...STEPS]).toEqual(expect.arrayContaining(seen));
  expect(seen).toEqual(expect.arrayContaining(["before", "after", "comments"]));
});

test("a version that is not there is said, and there is no report of it", async () => {
  const { run, draft } = await compared({ old: at("gone.md") });
  expect(run.outcome).toMatchObject({ kind: "done", exit: 2 });
  expect(run.report).toBeNull();
  expect(JSON.stringify(run.outcome)).toMatch(/gone\.md does not exist/);
  expect(draft).toBeNull();
});
