// An audit that cannot write a file it is asked for, against the pinned engine: what it found is there,
// and the screen can say which file is not.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type PinnedEngine, startPinnedEngine } from "../../scripts/pinned-engine.ts";
import { Audit, asked, filesOf, type Whose, WRITTEN } from "../../src/audit/audit.ts";
import { Desk } from "../../src/commands/desk.ts";
import type { Capabilities, Command } from "../../src/engine/capabilities.ts";
import { FILES, THEIR_FOLDER } from "../support/shell.ts";

const home = mkdtempSync(join(tmpdir(), "manuscript-guard-test-論文-"));
const paper = join(home, "paper.md");
let engine: PinnedEngine;
let command: Command;

beforeAll(async () => {
  writeFileSync(paper, "# Results\n\nOf 120 participants, 45 improved.\n");
  mkdirSync(join(home, "results"));
  writeFileSync(join(home, "results", "results.csv"), "group,n,improved\nall,120,46\n");
  engine = startPinnedEngine();
  const { commands } = (await engine.client.capabilities()) as Capabilities;
  command = commands.find((one) => one.name === "audit") as Command;
});
afterAll(async () => {
  await engine.stop();
  rmSync(home, { recursive: true, force: true });
});

/** The audit of the paper as the screen makes it, with its files in this folder, once it has ended. */
async function audited(folder: string, cited = "", whose: Whose = "mine") {
  const desk = new Desk(engine.client);
  const places = {
    ...{ report: join(folder, "audit.pdf"), commented: join(folder, "audit.docx") },
    ...{ cited: join(folder, "audit.html"), draft: join(folder, "draft.md") },
  };
  const audit = new Audit(desk, { ...FILES, make: async () => places }, THEIR_FOLDER);
  desk.fill(command, "paper", [paper]);
  desk.fill(command, "against", [join(home, "results")]);
  desk.fill(command, "cited", cited);
  const { audit: wanted } = asked(command, desk, { whose, cites: false, held: null });
  if (!wanted) throw new Error("the form does not stand");
  const { promise, resolve } = Promise.withResolvers<void>();
  desk.subscribe(() => desk.of(command).run?.kind === "ended" && resolve());
  await audit.start(command, wanted);
  await promise;
  const { run } = desk.of(command);
  if (run?.kind !== "ended") throw new Error("it has not ended");
  return run;
}

const messages = (run: Awaited<ReturnType<typeof audited>>) =>
  run.report?.findings.map((one) => one.message).join();

test("an audit that writes its files says of none that it is missing", async () => {
  const run = await audited(mkdtempSync(join(home, "files-")));
  expect(run.outcome).toMatchObject({ kind: "done", exit: 0 });
  expect(messages(run)).toMatch(/45/);
  expect(filesOf(run)).toEqual({ written: ["report"], missing: [] });
});

test("a report that cannot be written is missing, and what was found is not", async () => {
  const run = await audited(join(home, "a folder that is not there"));
  expect(run.outcome).toMatchObject({ kind: "done", exit: 2 });
  expect(messages(run)).toMatch(/45/);
  expect(filesOf(run)).toEqual({
    written: [],
    missing: [{ file: "report", why: expect.stringContaining("a folder that is not there") }],
  });
});

test("so is the start of a report on somebody else's paper", async () => {
  const run = await audited(join(home, "a folder that is not there"), "", "theirs");
  const { written, missing } = filesOf(run) ?? {};
  expect(written).toEqual([]);
  expect(missing?.map((one) => one.file).sort()).toEqual(["draft", "report"]);
});

test("so is a file the person asked for, and the report can be saved", async () => {
  const cited = join(home, "nowhere", "cited.md");
  const run = await audited(mkdtempSync(join(home, "files-")), cited);
  expect(messages(run)).toMatch(/45/);
  expect(filesOf(run)).toEqual({
    written: ["report"],
    missing: [{ file: null, why: expect.stringContaining("--cited") }],
  });
});

/** What this reads of a JSON Schema. */
interface Schemas {
  output_schemas: Record<
    string,
    { $defs: Record<string, { items: { properties: Record<string, { enum: string[] }> } }> }
  >;
}

test("the engine names the files that can be saved as the screen does", async () => {
  const { output_schemas } = (await engine.client.capabilities()) as Schemas;
  const { not_written } = output_schemas["audit.schema.json"]?.$defs ?? {};
  const options = not_written?.items.properties.option?.enum;
  expect(options).toEqual(expect.arrayContaining(Object.values(WRITTEN)));
});
