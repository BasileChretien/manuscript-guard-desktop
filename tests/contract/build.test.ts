// The page that builds a paper against the pinned engine: what it gives by name is there, and it finds
// the documents in what the engine says.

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
import { Builds, builtIn, canBeDraft, KNOWN, type Wanted, wentHow } from "../../src/build/build.ts";
import { Desk } from "../../src/commands/desk.ts";
import { fieldsOf } from "../../src/commands/form.ts";
import type { Capabilities, Command } from "../../src/engine/capabilities.ts";
import { HAS_PANDOC } from "../support/pandoc.ts";

const root = realpathSync.native(mkdtempSync(join(tmpdir(), "manuscript-guard-test-論文 1-")));
let engine: PinnedEngine;
let command: Command;

beforeAll(async () => {
  engine = startPinnedEngine();
  const { commands } = (await engine.client.capabilities()) as Capabilities;
  command = commands.find((one) => one.name === "build") as Command;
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
  if (run?.kind !== "ended") throw new Error("it did not run");
  return { run, project };
}

const isWord = (path: string) =>
  statSync(path).size > 0 && readFileSync(path).subarray(0, 2).toString() === "PK";

test("the engine takes what the page gives it by name", () => {
  const switches = fieldsOf(command).filter((one) => one.kind === "switch");
  expect(switches.map((one) => one.name)).toEqual(
    expect.arrayContaining([KNOWN.offline, KNOWN.unchecked]),
  );
});

test.skipIf(!HAS_PANDOC)(
  "a paper is built, is refused once a check fails, and is then built as a draft",
  async () => {
    const first = await built();
    expect(first.run.printed).toMatch(/^built /m);
    expect(builtIn(first.run)).toEqual([join(root, "out (2)", "manuscript.docx")]);
    expect(builtIn(first.run).every(isWord)).toBe(true);
    expect(wentHow(first.run)).toBe("built");
    expect(first.project.built).toHaveBeenCalledExactlyOnceWith(root);

    // What was changed in a document since is lost, and nothing is said of it: the page says so.
    const [word = ""] = builtIn(first.run);
    writeFileSync(word, "changed in Word");
    expect(wentHow((await built()).run)).toBe("built");
    expect(isWord(word)).toBe(true);

    // A number that is bound to nothing, at a stage that is held to its numbers.
    const paper = join(root, "paper.yaml");
    const early = readFileSync(paper, "utf8");
    writeFileSync(paper, early.replace(/^stage: design$/m, "stage: drafting"));
    const main = join(root, "manuscript", "main.md");
    const checked = readFileSync(main);
    appendFileSync(main, "\n\nOf 120 patients, 45 improved.\n");
    const refused = await built();
    expect(wentHow(refused.run)).toBe("not");
    expect(canBeDraft(refused.run)).toBe(true);
    expect(refused.project.built).not.toHaveBeenCalled();

    // Supplementary material keeps its name in a draft, as the page says.
    mkdirSync(join(root, "manuscript", "supplementary"));
    writeFileSync(join(root, "manuscript", "supplementary", "s1.md"), "# More\n\nMore of it.\n");
    const draft = await built({ unchecked: true });
    expect(wentHow(draft.run)).toBe("draft");
    expect(builtIn(draft.run)).toEqual([
      join(root, "out (2)", "manuscript.UNCHECKED.docx"),
      join(root, "out (2)", "supplementary.docx"),
    ]);
    expect(builtIn(draft.run).every(isWord)).toBe(true);

    // Once the checks pass again, at the stage before, the draft is removed, not replaced, as the page says.
    writeFileSync(main, checked);
    writeFileSync(paper, early);
    expect(wentHow((await built()).run)).toBe("built");
    expect(existsSync(builtIn(draft.run)[0] ?? root)).toBe(false);
  },
  180_000,
);
