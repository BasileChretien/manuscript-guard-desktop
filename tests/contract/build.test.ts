// The page that builds a paper against the pinned engine: what it gives by name is there, and it reads
// what `build --json` says.

import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { type PinnedEngine, startPinnedEngine } from "../../scripts/pinned-engine.ts";
import { IMPORT } from "../../src/build/After.tsx";
import {
  Builds,
  insteadOf,
  KNOWN,
  onTheWeb,
  toldOf,
  type Wanted,
  wentHow,
} from "../../src/build/build.ts";
import { KINDS } from "../../src/build/told.ts";
import { Desk, type Run } from "../../src/commands/desk.ts";
import { fieldsOf } from "../../src/commands/form.ts";
import type { Capabilities, Command } from "../../src/engine/capabilities.ts";
import { file, kept, said } from "../support/build.ts";
import { HAS_PANDOC } from "../support/pandoc.ts";

const root = realpathSync.native(mkdtempSync(join(tmpdir(), "manuscript-guard-test-論文 1-")));
let engine: PinnedEngine;
let command: Command;
let importing: Command;

/** What this reads of a JSON Schema. */
interface Schema {
  required: string[];
  $defs: Record<string, { required?: string[]; properties?: Record<string, { enum?: string[] }> }>;
}
let schemas: Record<string, unknown>;

beforeAll(async () => {
  engine = startPinnedEngine();
  const document = (await engine.client.capabilities()) as Capabilities & {
    output_schemas: typeof schemas;
  };
  schemas = document.output_schemas;
  command = document.commands.find((one) => one.name === "build") as Command;
  importing = document.commands.find((one) => one.name === IMPORT.name) as Command;
  const { ended } = engine.client.run(
    { command: "init", values: { title: "An invented paper" }, folder: root },
    () => {},
  );
  expect(await ended).toMatchObject({ kind: "done", exit: 0 });
  // A project can have its paper built in a folder of another name.
  appendFileSync(join(root, "paper.yaml"), "\npaths:\n  build: out (2)\n");
});
afterAll(async () => {
  await engine.stop();
  rmSync(root, { recursive: true, force: true });
});

/** The paper, built as the page has it built, and how it went. */
async function built(wanted: Partial<Wanted> = {}) {
  const project = { built: vi.fn() };
  const documents = { open: async () => {}, show: async () => {} };
  const builds = new Builds(new Desk(engine.client), documents, project);
  await builds.start(command, root, { live: false, unchecked: false, ...wanted });
  const { run } = builds.desk.of(command);
  const told = run && toldOf(run);
  if (!told) throw new Error(`it cannot be read: ${JSON.stringify(run)}`);
  return { run, told, went: wentHow(run), project };
}

const isWord = (path: string) =>
  statSync(path).size > 0 && readFileSync(path).subarray(0, 2).toString() === "PK";
const inBuild = (name: string) => join(root, "out (2)", name);

test("the engine takes what the page gives it by name", () => {
  const switches = fieldsOf(command).filter((one) => one.kind === "switch");
  expect(switches.map((one) => one.name)).toEqual(expect.arrayContaining(Object.values(KNOWN)));
  const fields = fieldsOf(importing).map(({ name, kind }) => ({ name, kind }));
  expect(fields).toContainEqual({ name: IMPORT.document, kind: "path" });
  expect(fields).toContainEqual({ name: IMPORT.force, kind: "switch" });
});

test("the app has a word for each kind of file, and its tests say what the engine's schema does", () => {
  const { required, $defs } = schemas["build.schema.json"] as Schema;
  expect(Object.keys(said("")).toSorted()).toEqual(required.toSorted());
  expect($defs.file?.properties?.kind?.enum?.toSorted()).toEqual([...KINDS].toSorted());
  expect(Object.keys(file("")).toSorted()).toEqual($defs.file?.required?.toSorted());
  expect(Object.keys(kept("")).toSorted()).toEqual($defs.kept?.required?.toSorted());
});

test("the engine says what a build may do on the web, and the page asks before what is more", () => {
  expect(onTheWeb(command, { live: false, unchecked: false })).toEqual([]);
  const live = onTheWeb(command, { live: true, unchecked: false });
  expect(live).toHaveLength(2);
  expect(live.join(" ")).toMatch(/GitHub.*image.*web address/);
  expect(command.effects?.every((one) => one.kind === "sends")).toBe(true);
  expect(command.undeclared).toEqual([]);
});

test("a paper whose checks fail is refused with what they found, and a draft is offered", async () => {
  await withFailing(async () => {
    const refused = await built();
    expect(refused.went).toBe("not");
    expect(refused.run).toMatchObject({ outcome: { exit: 1 }, step: { step: "check" } });
    expect(refused.told).toMatchObject({ built: [], copied: [], sendable: false });
    expect(refused.told.against).toEqual([expect.stringMatching(/failing; not building/)]);
    expect(insteadOf(refused.run)).toEqual([
      { how: "draft", says: expect.any(String), wanted: { live: false, unchecked: true } },
    ]);
    const { report } = refused.run as Extract<Run, { kind: "ended" }>;
    expect(report?.findings.some((one) => one.severity === "fail")).toBe(true);
    expect(refused.project.built).not.toHaveBeenCalled();
  });
});

test.skipIf(!HAS_PANDOC)(
  "a picture on the web is not fetched: the paper is not built, and the picture is named",
  async () => {
    const text = join(root, "manuscript", "main.md");
    const before = readFileSync(text);
    appendFileSync(text, "\n\n![A picture](https://example.org/a.png)\n");
    const { told, went } = await built({ unchecked: true });
    writeFileSync(text, before);
    expect(went).toBe("not");
    expect(told.against.join()).toMatch(/picture from the web \(https:\/\/example\.org\/a\.png\)/);
    expect(told.instead).toEqual([]);
  },
);

test("a project that cannot be read is said so, and no check is said to have passed", async () => {
  const paper = readFileSync(join(root, "paper.yaml"));
  writeFileSync(join(root, "paper.yaml"), "title: [");
  const { run, told, went } = await built();
  writeFileSync(join(root, "paper.yaml"), paper);
  expect(went).toBe("not");
  expect(told).toMatchObject({ isChecked: false, instead: [] });
  expect(told.against.join()).toMatch(/paper\.yaml/);
  expect(run).toMatchObject({ report: null, outcome: { exit: 2 } });
});

test.skipIf(!HAS_PANDOC)(
  "a paper is built, kept where it was changed since, and then built as a draft",
  async () => {
    const steps: string[] = [];
    const first = await built();
    expect(first.run).toMatchObject({ step: { step: "look-over" } });
    expect(first.told).toMatchObject({ copied: [], plain: null, sendable: true });
    const word = inBuild("manuscript.docx");
    expect(first.told.built).toEqual([
      { path: word, kind: "manuscript", format: "docx", checked: true },
    ]);
    expect(isWord(word)).toBe(true);
    expect(first.went).toBe("sendable");
    expect(first.project.built).toHaveBeenCalledExactlyOnceWith(root);

    // Nobody touched it: there is nothing to keep.
    expect((await built()).told.copied).toEqual([]);
    // A program saved it since. What is after the end of the archive leaves it one that is read.
    appendFileSync(word, " ");
    const changed = readFileSync(word);
    const [copy, ...others] = (await built()).told.copied;
    expect(others).toEqual([]);
    expect(copy).toMatchObject({ importable: true, force: false });
    expect(readFileSync(copy?.path ?? "")).toEqual(changed);
    expect(readFileSync(word)).not.toEqual(changed);
    // What the page fills in for it is what the engine takes.
    const { ended } = engine.client.run(
      { command: IMPORT.name, values: { [IMPORT.document]: copy?.path }, folder: root },
      ({ kind, ...said }) => steps.push(kind + JSON.stringify(said)),
    );
    expect(await ended, steps.join("")).toMatchObject({ kind: "done", exit: 0 });
    // One that is no Word document any more is kept as well, and is not to be read.
    writeFileSync(word, "changed by something else");
    expect((await built()).told.copied).toMatchObject([{ importable: false, force: false }]);

    await withFailing(async () => {
      // Supplementary material keeps its name in a draft, as the page says.
      mkdirSync(join(root, "manuscript", "supplementary"));
      writeFileSync(join(root, "manuscript", "supplementary", "s1.md"), "# More\n\nMore of it.\n");
      const draft = await built({ unchecked: true });
      expect(draft.went).toBe("held");
      expect(draft.told.built.map(({ path, checked }) => ({ path, checked }))).toEqual([
        { path: inBuild("manuscript.UNCHECKED.docx"), checked: false },
        { path: inBuild("supplementary.docx"), checked: false },
      ]);
      expect(draft.told.built.every(({ path }) => isWord(path))).toBe(true);
    });

    // Once the checks pass again, at the stage before, the draft is removed, not replaced, as the page says.
    expect((await built()).went).toBe("sendable");
    expect(existsSync(inBuild("manuscript.UNCHECKED.docx"))).toBe(false);
  },
  // It builds seven times: in under two minutes, and in more than three where other work fills the computer.
  600_000,
);

/** Does this while a number is bound to nothing, at a stage that is held to its numbers. */
async function withFailing(what: () => Promise<void>) {
  const paper = join(root, "paper.yaml");
  const early = readFileSync(paper, "utf8");
  writeFileSync(paper, early.replace(/^stage: design$/m, "stage: drafting"));
  const main = join(root, "manuscript", "main.md");
  const checked = readFileSync(main);
  appendFileSync(main, "\n\nOf 120 patients, 45 improved.\n");
  await what();
  writeFileSync(main, checked);
  writeFileSync(paper, early);
}
