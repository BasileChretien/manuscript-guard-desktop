// The audit screen against the pinned engine: what it asks for by name is there, an invented paper is
// audited as the screen has it audited, and the files it can save are written.

import { once } from "node:events";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { text } from "node:stream/consumers";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type PinnedEngine, startPinnedEngine, startPython } from "../../scripts/pinned-engine.ts";
import {
  Audit,
  asked,
  filesOf,
  KNOWN,
  lookedUp,
  OPTION,
  parted,
  type Said,
  STEPS,
  STUDIES,
  WHOSE,
} from "../../src/audit/audit.ts";
import { Desk } from "../../src/commands/desk.ts";
import { type Entry, fieldsOf } from "../../src/commands/form.ts";
import type { Capabilities, Command } from "../../src/engine/capabilities.ts";
import { FILES, THEIR_FOLDER } from "../support/shell.ts";
import { wordsOf } from "../support/word.ts";

/** Says the engine's steps, and writes a Word file with one number that is in no result. */
const PREPARE = `
import json, sys, zipfile
from manuscript_guard.auditing.progress import STEPS
W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
OFFICE = "http://schemas.openxmlformats.org"
TYPES = f"""<Types xmlns="{OFFICE}/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>"""
RELS = f"""<Relationships xmlns="{OFFICE}/package/2006/relationships"><Relationship Id="rId1"
Type="{OFFICE}/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>"""
said = "".join(f"<w:p><w:r><w:t>{one}</w:t></w:r></w:p>" for one in ("Results", "Of 120 participants, 45 improved."))
with zipfile.ZipFile(sys.argv[1], "w") as word:
    word.writestr("[Content_Types].xml", TYPES)
    word.writestr("_rels/.rels", RELS)
    word.writestr("word/document.xml", f'<w:document xmlns:w="{W}"><w:body>{said}</w:body></w:document>')
print(json.dumps(list(STEPS)))
`;

const home = mkdtempSync(join(tmpdir(), "manuscript-guard-test-論文-"));
const paper = join(home, "論文 1.docx");
let engine: PinnedEngine;
let command: Command;
let steps: string[];

beforeAll(async () => {
  writeFileSync(join(home, "results.csv"), "group,n,improved\nall,120,46\n");
  const python = startPython(["-c", PREPARE, paper]);
  const [said, log] = await Promise.all([text(python.stdout), text(python.stderr)]);
  if (python.exitCode === null) await once(python, "close");
  expect(log).toBe("");
  steps = JSON.parse(said);
  engine = startPinnedEngine();
  const { commands } = (await engine.client.capabilities()) as Capabilities;
  command = commands.find((one) => one.name === "audit") as Command;
});
afterAll(async () => {
  await engine.stop();
  rmSync(home, { recursive: true, force: true });
});

/** The audit of the paper, as the screen makes it, and how it went. */
async function audited(
  during: (folder: string) => void = () => {},
  also: Record<string, Entry> = {},
  said: Said = { whose: "mine", cites: false, held: null },
) {
  const desk = new Desk(engine.client);
  const folder = mkdtempSync(join(home, "files-"));
  const places = {
    ...{ report: join(folder, "audit.pdf"), commented: join(folder, "audit.docx") },
    ...{ cited: join(folder, "audit.html"), draft: join(folder, "draft.docx") },
  };
  const audit = new Audit(desk, { ...FILES, make: async () => places }, THEIR_FOLDER);
  desk.fill(command, "paper", [paper]);
  desk.fill(command, "against", [join(home, "results.csv")]);
  for (const [name, value] of Object.entries(also)) desk.fill(command, name, value);
  const seen = new Set<string>();
  const { promise, resolve } = Promise.withResolvers<void>();
  desk.subscribe(() => {
    const { run } = desk.of(command);
    if (run?.kind === "running" && run.step && !seen.has(run.step.step)) {
      seen.add(run.step.step);
      if (seen.size === 1) during(folder);
    }
    if (run?.kind === "ended") resolve();
  });
  const { audit: wanted } = asked(command, desk, said);
  if (!wanted) throw new Error("the form does not stand");
  await audit.start(command, wanted);
  await promise;
  const { run } = desk.of(command);
  if (run?.kind !== "ended") throw new Error("it has not ended");
  return { run, places, wanted, seen: [...seen] };
}

test("what the screen asks for by name is an argument of the audit, of the kind it takes", () => {
  const kinds = Object.fromEntries(fieldsOf(command).map((one) => [one.name, one.kind]));
  expect(kinds).toMatchObject({ paper: "list", against: "list", lookup: "switch" });
  expect(kinds).toMatchObject({ json: "switch", pdf: "path", commented: "path" });
  expect(kinds).toMatchObject({ [KNOWN.dry]: "switch" });
  const { first, others } = parted(command, { whose: "mine", held: null, cites: false });
  expect(first.map((one) => one.name)).toEqual(KNOWN.first);
  // Each argument is asked for, or given by the screen: none is lost.
  expect(first.length + others.length + KNOWN.given.length).toBe(Object.keys(kinds).length);
  // What a person agrees to when they turn the lookup on.
  expect(first.at(-1)?.argument.description).toMatch(/nothing is sent without it/);
});

test("each argument is asked for or given once, whosever the paper is", () => {
  const every = fieldsOf(command).map((one) => one.name);
  for (const whose of WHOSE) {
    const { first, others } = parted(command, { whose, held: null, cites: false });
    const theirs = whose === "theirs" ? [KNOWN.dry, OPTION.draft] : [];
    const all = [...first, ...others].map((one) => one.name);
    expect([...all, ...KNOWN.given, ...theirs].sort()).toEqual(every.toSorted());
  }
});

test("the app has words for each kind of study the engine knows", () => {
  const { properties } = command.arguments;
  expect(properties[KNOWN.kind]?.enum?.toSorted()).toEqual(STUDIES.toSorted());
});

const REVIEWED = `# Abstract

Of 120 participants, 45 improved. The exposure causes improvement.

# Methods

It is registered as NCT01234567.

# Results

Of 120 participants, 45 improved, as others found [1].

# References

1. Smith A. An invented title. J Invent. 2020;1:1-2. doi:10.1000/invented.1
`;
/** The audit of an invented paper that a journal sent, as the screen makes it. */
async function reviewed(also: Record<string, Entry> = {}, cites = false) {
  const itself = join(mkdtempSync(join(home, "theirs-")), "paper.md");
  writeFileSync(itself, REVIEWED);
  const more = { paper: [itself], against: [], ...also };
  const said: Said = { whose: "theirs", cites, held: null };
  return { itself, ...(await audited(undefined, more, said)) };
}
const codes = (run: Awaited<ReturnType<typeof reviewed>>["run"]) =>
  run.report?.findings.map((one) => one.code);

test("a study that only observes has a claim of cause pointed out, and another has not", async () => {
  const { run: told } = await reviewed({ [KNOWN.kind]: "observational" });
  expect(codes(told)).toContain("causal-word-observational");
  const { run } = await reviewed();
  expect(codes(run)).not.toContain("causal-word-observational");
});

test("each citation is beside its sentence in a file to save, with what it does not list", async () => {
  const { run, places } = await reviewed({}, true);
  expect(filesOf(run)).toEqual({ written: ["report", "cited", "draft"], missing: [] });
  const page = readFileSync(places.cited, "utf-8");
  expect(page).toMatch(/^<!doctype html>/i);
  expect(page).toMatch(/<td>Of 120 participants, 45 improved, as others found \[1\]\.<\/td>/);
  expect(page).toMatch(/not listed/);
  // The last column is the person's to fill.
  expect(page).toMatch(/<td><\/td><\/tr>/);
  expect(readFileSync(places.report).subarray(0, 5).toString()).toBe("%PDF-");
});

test("the start of a reviewer's report is written, and names no agent's skill or judgement", async () => {
  const { run, places } = await reviewed();
  const draft = wordsOf(places.draft);
  // What the page says is in it.
  expect(draft).toMatch(/^What was read$/m);
  expect(draft).toMatch(/the judgement is yours/);
  for (const one of run.report?.findings.filter((each) => each.severity === "warn") ?? []) {
    expect(draft).toContain(one.message);
  }
  // The paper may have been sent in confidence, so nothing is said to have a skill for a finding.
  expect(new Set(run.report?.findings.map((one) => one.route))).toEqual(new Set([null]));
});

test("a lookup of somebody else's paper first says all it would send, and sends nothing", async () => {
  const { run, wanted, itself } = await reviewed({ lookup: true }, true);
  expect(wanted).toMatchObject({ tells: true, sends: false });
  expect(run.more).toMatchObject({ dry_run: true });
  const would = run.report?.findings.filter((one) => /would ask/.test(one.message)) ?? [];
  const said = would.map((one) => one.message).join("\n");
  // The reference at the registries, its abstract for the file of citations, and the trial's number.
  expect(said).toMatch(/Crossref.*10\.1000\/invented\.1/);
  expect(said).toMatch(/Europe PMC.*10\.1000\/invented\.1/);
  expect(said).toMatch(/NCT01234567.*ClinicalTrials\.gov/);
  // The page says that they are under "To know".
  expect(new Set(would.map((one) => one.severity))).toEqual(new Set(["info"]));
  // Nothing was asked, so nothing is said to have been answered.
  expect(codes(run)).not.toContain("looked-up");
  expect(lookedUp(wanted)).toMatchObject({ paper: itself, tells: false, sends: true });
});

test("of a paper with nothing to look up, no finding says that something would be asked", async () => {
  const { itself, ...first } = await reviewed({ lookup: true });
  expect(first.run.report?.findings.some((one) => /would ask/.test(one.message))).toBe(true);
  writeFileSync(itself, "# Results\n\nOf 120 participants, 45 improved.\n");
  const { run } = await audited(
    undefined,
    { paper: [itself], against: [], lookup: true },
    { whose: "theirs", cites: true, held: null },
  );
  expect(run.outcome).toMatchObject({ kind: "done", exit: 0 });
  expect(run.report?.findings.filter((one) => /would ask/.test(one.message))).toEqual([]);
});

test("the app has words for each step of an audit", () => {
  expect(steps).toEqual(STEPS);
});

test("a Word file is audited, and its report and its copy with comments are written", async () => {
  const { run, places, seen } = await audited();
  expect(run.report?.findings.map((one) => one.message).join()).toMatch(/45/);
  expect(readFileSync(places.report).subarray(0, 5).toString()).toBe("%PDF-");
  expect(readFileSync(places.commented).subarray(0, 2).toString()).toBe("PK");
  expect(steps).toEqual(expect.arrayContaining(seen));
  expect(seen).toContain("numbers");
});

// The engine 0.2.573 read a paper in the folder of its results as one of them, found each number of the
// paper in the paper, and said that all was well.
test.each([
  ["Markdown", "paper.md"],
  ["Word", basename(paper)],
])(
  "a number of a %s paper that its results lack is named, with both in one folder",
  async (_, name) => {
    const folder = mkdtempSync(join(home, "one-folder-"));
    const itself = join(folder, name);
    if (name === basename(paper)) copyFileSync(paper, itself);
    else writeFileSync(itself, "# Results\n\nOf 120 participants, 45 improved.\n");
    const missing = async (improved: number) => {
      writeFileSync(join(folder, "results.csv"), `group,n,improved\nall,120,${improved}\n`);
      const { run } = await audited(undefined, { paper: [itself], against: [folder] });
      // An audit without a report gives no list, not an empty one.
      return run.report?.findings
        .filter((one) => one.code === "not-found")
        .map((one) => one.message);
    };
    expect(await missing(46)).toEqual([expect.stringMatching(/45/)]);
    expect(await missing(45)).toEqual([]);
    // A report the app left here would be read as a result by the next audit.
    expect(readdirSync(folder).sort()).toEqual([name, "results.csv"].sort());
  },
);

// A bare name puts the file beside the paper, whose numbers it holds. The engine 0.2.574 read it as a
// result in the next audit of the folder, and said that all was well.
test.each([
  ["cited", "kept.md", {}],
  ["report_draft", "kept.md", {}],
  ["report_draft", "kept.docx", {}],
  ["letter", "kept.md", { editor: true }],
])(
  "a file that `%s` left beside the paper as %s is no result of it",
  async (option, name, also) => {
    const folder = mkdtempSync(join(home, "kept-"));
    const itself = join(folder, "paper.md");
    writeFileSync(
      itself,
      "# Results\n\nOf 120 participants, 45 improved [1].\n\n# References\n\n1. A trial.\n",
    );
    writeFileSync(join(folder, "results.csv"), "group,n,improved\nall,120,46\n");
    const missing = async (more: Record<string, Entry>) => {
      const { run } = await audited(undefined, { paper: [itself], against: [folder], ...more });
      return run.report?.findings
        .filter((one) => one.code === "not-found")
        .map((one) => one.message);
    };
    const named = [expect.stringMatching(/45/)];
    expect(await missing({ ...also, [option]: name })).toEqual(named);
    const left = join(folder, name);
    expect(name.endsWith(".docx") ? wordsOf(left) : readFileSync(left, "utf-8")).toMatch(/45/);
    expect(await missing({})).toEqual(named);
  },
);

// The engine 0.2.574 gave none.
test("an audit that cannot write one of its files gives its findings all the same", async () => {
  const { run } = await audited((folder) => rmSync(folder, { recursive: true }));
  expect(run.printed).toMatch(/--(pdf|commented)/);
  expect(run.report?.findings.map((one) => one.message).join()).toMatch(/45/);
});

test("so does one that cannot write a file the person asked for, and it says which it was", async () => {
  const folder = join(home, "cited");
  mkdirSync(folder);
  const gone = () => rmSync(folder, { recursive: true });
  const { run } = await audited(gone, { cited: join(folder, "cited.md") });
  expect(run.printed).toMatch(/--cited/);
  expect(run.report?.findings.map((one) => one.message).join()).toMatch(/45/);
});
