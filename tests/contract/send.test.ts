// The pack that the page "Send it" has made, against the pinned engine: what the page gives by name is
// there, it reads what `submit --json` says, and an old pack is not taken for one of the paper as it is.

import { spawn } from "node:child_process";
import { once } from "node:events";
import {
  mkdtempSync,
  readdirSync,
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
import { Desk } from "../../src/commands/desk.ts";
import { askedOf } from "../../src/commands/effects.ts";
import { fieldsOf } from "../../src/commands/form.ts";
import type { Capabilities, Command } from "../../src/engine/capabilities.ts";
import { readReport } from "../../src/findings/findings.ts";
import { CLOSED } from "../../src/project/project.ts";
import {
  givenFor,
  KNOWN,
  make,
  paperOf,
  STALE,
  standing,
  toldOf,
  wentHow,
} from "../../src/send/pack.ts";
import { KINDS } from "../../src/send/told.ts";
import { HAS_PANDOC } from "../support/pandoc.ts";
import { readyPaper, SENTENCE } from "../support/ready-paper.ts";
import { packed, said } from "../support/send.ts";

const root = realpathSync.native(mkdtempSync(join(tmpdir(), "manuscript-guard-test-論文 2-")));
const text = join(root, "manuscript", "main.md");
const folder = join(root, "build", "submission");
let engine: PinnedEngine;
let document: Capabilities & { output_schemas: Record<string, unknown> };
let command: Command;

/** What this reads of a JSON Schema. */
interface Schema {
  required: string[];
  properties: Record<string, object>;
  $defs: Record<string, { required?: string[]; properties?: Record<string, { enum?: string[] }> }>;
}

beforeAll(async () => {
  engine = startPinnedEngine();
  document = (await engine.client.capabilities()) as typeof document;
  command = document.commands.find((one) => one.name === "submit") as Command;
  await readyPaper(root);
});
afterAll(async () => {
  await engine.stop();
  rmSync(root, { recursive: true, force: true });
});

/** A pack, made as the page has it made, and how it went. */
async function pack() {
  const steps: string[] = [];
  const project = { built: vi.fn() };
  const desk = new Desk(engine.client);
  const stop = desk.subscribe(() => {
    const step = desk.of(command).run?.step?.step;
    if (step && steps.at(-1) !== step) steps.push(step);
  });
  await make(desk, project, command, root, false);
  stop();
  const { run } = desk.of(command);
  const told = run && toldOf(run);
  if (!told) throw new Error(`it cannot be read: ${JSON.stringify(run)}`);
  return { run, told, went: wentHow(run), steps, project };
}

/** What a check of the project finds now, as the app has it then. */
async function checked() {
  const { ended } = engine.client.run(
    { command: "check", values: { json: true }, folder: root },
    () => {},
  );
  const outcome = await ended;
  const report = readReport(outcome.kind === "done" ? outcome.json : null);
  if (!report) throw new Error(`the project cannot be checked: ${JSON.stringify(outcome)}`);
  return { ...CLOSED, folder: root, report };
}

/** Each file in the folder of the pack, by its name there. */
const inFolder = () =>
  readdirSync(folder, { recursive: true, encoding: "utf8" })
    .filter((one) => statSync(join(folder, one)).isFile())
    .map((one) => one.replaceAll("\\", "/"))
    .toSorted();

const change = (from: string, to: string) =>
  writeFileSync(text, readFileSync(text, "utf8").replace(from, to));

test("the engine takes what the page gives it by name, and a yes is asked for what is more", () => {
  const switches = fieldsOf(command).filter((one) => one.kind === "switch");
  expect(switches.map((one) => one.name)).toEqual(expect.arrayContaining(Object.values(KNOWN)));
  expect(askedOf(command, givenFor(false))).toBeNull();
  const live = askedOf(command, givenFor(true));
  expect(live?.unsaid).toEqual([]);
  expect(live?.effects.map((one) => one.kind)).toEqual(["sends", "sends"]);
});

test("the app has a word for each kind of file, and its tests say what the engine's schema does", () => {
  const { required, $defs } = document.output_schemas["submit.schema.json"] as Schema;
  expect(Object.keys(said()).toSorted()).toEqual(required.toSorted());
  expect($defs.file?.properties?.kind?.enum?.toSorted()).toEqual([...KINDS].toSorted());
  expect(Object.keys(packed("a", "b")).toSorted()).toEqual($defs.file?.required?.toSorted());
  expect(Object.keys(said().pack).toSorted()).toEqual($defs.pack?.required?.toSorted());
});

test("the engine knows the finding by which the page tells an old pack", () => {
  expect(document.codes.map((one) => one.code)).toContain(STALE);
});

test("a rule that is broken makes no pack, and the page says which", async () => {
  const stray = `${SENTENCE} A stray 7.31 level.`;
  change(SENTENCE, stray);
  const { run, told, went, project } = await pack();
  change(stray, SENTENCE);
  expect(went).toBe("not");
  expect(told).toMatchObject({ isOk: false, pack: null, earlier: null });
  expect(told.error).toMatch(/failing/);
  const report = run.kind === "ended" ? run.report : null;
  expect(report?.stage).toBe("submission");
  expect(report?.findings.map((one) => `${one.severity} ${one.code}`)).toContain(
    "fail unclassified-number",
  );
  expect(standing(run, await checked())).toEqual({ kind: "none" });
  expect(project.built).not.toHaveBeenCalled();
});

test.skipIf(!HAS_PANDOC)(
  "a pack is made from the app alone, and once a word is changed it is of an earlier version",
  async () => {
    const { run, told, went, steps, project } = await pack();
    expect(went, JSON.stringify(told)).toBe("made");
    // Its list of files is the folder's.
    expect(told.pack?.files.map((one) => one.name).toSorted()).toEqual(inFolder());
    expect(told.pack?.folder).toBe(folder);
    expect(told.pack?.files.every((one) => one.kind !== null)).toBe(true);
    expect(paperOf(told.pack)).toBe(join(folder, "manuscript.docx"));
    expect(steps).toEqual(["check", "write", "look-over", "pack"]);
    // An author's approval and the covering letter are a person's, and are said.
    expect(told.before.join()).toMatch(/Ada Example has not approved.*covering letter/);
    expect(project.built).toHaveBeenCalledExactlyOnceWith(root);
    expect(standing(run, await checked())).toEqual({ kind: "done" });

    change(SENTENCE, "They are not very old.");
    const old = {
      ...{ kind: "old", says: expect.stringMatching(/the manuscript's text/), folder },
      hint: expect.stringMatching(/makes it again, in place of this one/),
    };
    expect(standing(run, await checked())).toEqual(old);
    // Nobody has read it since, so that none is made, and the one of before is still there.
    const refused = await pack();
    expect(refused.went).toBe("not");
    expect(refused.told.earlier).toBe(folder);
    expect(standing(refused.run, await checked())).toEqual(old);
    // And as it was, it is of this paper again.
    change("They are not very old.", SENTENCE);
    expect(standing(run, await checked())).toEqual({ kind: "done" });

    // Windows takes no folder away in which a program works, and the files in it are gone by then.
    if (process.platform !== "win32") return;
    const works = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { cwd: folder });
    try {
      await once(works, "spawn");
      const failed = await pack();
      expect(failed.went).toBe("not");
      expect(failed.told.error).toMatch(/PermissionError/);
      expect(readdirSync(folder)).toEqual([]);
      expect(standing(failed.run, await checked())).toEqual({ kind: "part" });
    } finally {
      const gone = once(works, "exit");
      works.kill();
      await gone;
    }
  },
  // It is made once, fails once, is refused once, and is checked five times.
  400_000,
);
