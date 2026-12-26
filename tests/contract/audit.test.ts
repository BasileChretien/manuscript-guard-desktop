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
import { Audit, asked, KNOWN, parted, STEPS } from "../../src/audit/audit.ts";
import { Desk } from "../../src/commands/desk.ts";
import { type Entry, fieldsOf } from "../../src/commands/form.ts";
import type { Capabilities, Command } from "../../src/engine/capabilities.ts";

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
) {
  const desk = new Desk(engine.client);
  const folder = mkdtempSync(join(home, "files-"));
  const places = { report: join(folder, "audit.pdf"), commented: join(folder, "audit.docx") };
  const audit = new Audit(desk, { make: async () => places, save: async () => false });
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
  const { audit: wanted } = asked(command, desk);
  if (!wanted) throw new Error("the form does not stand");
  await audit.start(command, { ...wanted, withFiles: true });
  await promise;
  const { run } = desk.of(command);
  if (run?.kind !== "ended") throw new Error("it has not ended");
  return { run, places, seen: [...seen] };
}

test("what the screen asks for by name is an argument of the audit, of the kind it takes", () => {
  const kinds = Object.fromEntries(fieldsOf(command).map((one) => [one.name, one.kind]));
  expect(kinds).toMatchObject({ paper: "list", against: "list", lookup: "switch" });
  expect(kinds).toMatchObject({ json: "switch", pdf: "path", commented: "path" });
  expect(kinds).toMatchObject({ [KNOWN.dry]: "switch" });
  const { first, others } = parted(command);
  expect(first.map((one) => one.name)).toEqual(KNOWN.first);
  // Each argument is asked for, or given by the screen: none is lost.
  expect(first.length + others.length + KNOWN.given.length).toBe(Object.keys(kinds).length);
  // What a person agrees to when they turn the lookup on.
  expect(first.at(-1)?.argument.description).toMatch(/nothing is sent without it/);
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
  ["cited", {}],
  ["report_draft", {}],
  ["letter", { editor: true }],
])("a file that `%s` left beside the paper is no result of it", async (option, also) => {
  const folder = mkdtempSync(join(home, "kept-"));
  const itself = join(folder, "paper.md");
  writeFileSync(
    itself,
    "# Results\n\nOf 120 participants, 45 improved [1].\n\n# References\n\n1. A trial.\n",
  );
  writeFileSync(join(folder, "results.csv"), "group,n,improved\nall,120,46\n");
  const missing = async (more: Record<string, Entry>) => {
    const { run } = await audited(undefined, { paper: [itself], against: [folder], ...more });
    return run.report?.findings.filter((one) => one.code === "not-found").map((one) => one.message);
  };
  const named = [expect.stringMatching(/45/)];
  expect(await missing({ ...also, [option]: "kept.md" })).toEqual(named);
  expect(readFileSync(join(folder, "kept.md"), "utf-8")).toMatch(/45/);
  expect(await missing({})).toEqual(named);
});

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
