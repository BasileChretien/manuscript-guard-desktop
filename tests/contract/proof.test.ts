// The publisher's proof against the pinned engine: what the page gives by name is there, and it reads what
// `proof --json` says of one with something wrong, of one with nothing wrong, and of a file that is none.

import { mkdtempSync, readdirSync, realpathSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type PinnedEngine, startPinnedEngine } from "../../scripts/pinned-engine.ts";
import { askedOf } from "../../src/commands/effects.ts";
import type { Capabilities, Command } from "../../src/engine/capabilities.ts";
import { CLOSED } from "../../src/project/project.ts";
import type { Heard } from "../../src/project/since.ts";
import { Turns } from "../../src/project/turns.ts";
import { asksOf, KINDS, NOT_SENT } from "../../src/send/compared.ts";
import {
  commandFor,
  type Filled,
  KNOWN,
  type ProofOf,
  Proofs,
  standingOf,
  toldOf,
} from "../../src/send/proof.ts";
import { DIGIT, refused, report } from "../support/proof.ts";
import { sentPaper } from "../support/sent-paper.ts";

const root = realpathSync.native(mkdtempSync(join(tmpdir(), "manuscript-guard-test-論文 5-")));
const away = realpathSync.native(mkdtempSync(join(tmpdir(), "manuscript-guard-test-校正-")));
let engine: PinnedEngine;
let document: Capabilities & { output_schemas: Record<string, unknown> };
let command: Command;
let files: Awaited<ReturnType<typeof sentPaper>>;
let one: ProofOf;

/** What this reads of a JSON Schema. */
interface Schema {
  $defs: Record<string, { required: string[]; properties: Record<string, { enum?: string[] }> }>;
}

beforeAll(async () => {
  engine = startPinnedEngine();
  document = (await engine.client.capabilities()) as typeof document;
  command = commandFor(document) as Command;
  one = new Proofs(new Turns(engine.client)).of(root);
  files = await sentPaper(root, away);
});
afterAll(async () => {
  await engine.stop();
  for (const folder of [root, away]) rmSync(folder, { recursive: true, force: true });
});

const project = { state: { ...CLOSED, folder: root }, subscribe: () => () => {} } as Heard;
/** What the page says once this is compared. */
async function compared(filled: Partial<Filled>) {
  one.fill({ proof: files.wrong, isOther: true, against: files.sent, ...filled });
  await one.compare(command, project);
  const { run } = one.desk.of(command);
  return { told: toldOf(run), stands: standingOf(run), run };
}
/** Each file of the paper, with when it was written. */
const inFolder = () =>
  readdirSync(root, { recursive: true, encoding: "utf8" })
    .filter((name) => statSync(join(root, name)).isFile())
    .map((name) => `${name} ${statSync(join(root, name)).mtimeMs}`);

test("the engine takes what the page gives it by name, and sends nothing for it", () => {
  expect(command).not.toBeNull();
  const every = Object.fromEntries(Object.values(KNOWN).map((name) => [name, true]));
  expect(askedOf(command, every)).toBeNull();
});

test("the tests of the page say what the engine's schema does", () => {
  const { $defs } = document.output_schemas["proof.schema.json"] as Schema;
  expect(Object.keys(report()).toSorted()).toEqual($defs.report?.required.toSorted());
  expect(Object.keys(DIGIT).toSorted()).toEqual($defs.change?.required.toSorted());
  expect(Object.keys(refused("a", "b")).toSorted()).toEqual($defs.refused?.required.toSorted());
  expect($defs.change?.properties.kind?.enum).toEqual([...KINDS]);
  expect($defs.refused?.properties.code?.enum).toContain(NOT_SENT);
});

test("what is wrong in a proof is read, and nothing is written for it", async () => {
  const before = inFolder();
  const { told, stands } = await compared({});
  if (told?.kind !== "report") throw new Error(`it cannot be read: ${JSON.stringify(told)}`);
  const asks = asksOf(told).map(({ ask }) => ask);
  expect(asks).toContainEqual(expect.stringMatching(/replace "64\.3" with "63\.4"/));
  expect(asks).toContainEqual(expect.stringMatching(/restore "Ada Example"/));
  expect(stands).toEqual({ kind: "asks", count: asks.length });
  const words = told.changes.filter(({ kind }) => kind === "copy-edit");
  expect(words).toMatchObject([{ sent: "was", printed: "is", ask: null }]);
  expect(told.proof).toBe(files.wrong);
  expect(told.document).toBe(files.sent);
  expect(inFolder()).toEqual(before);
});

test("one with nothing wrong says so, and what was not compared with it", async () => {
  const { told, stands } = await compared({ proof: files.clean });
  expect(stands).toEqual({ kind: "clean" });
  expect(told).toMatchObject({ kind: "report", changes: [] });
  expect(told?.kind === "report" && told.neverCompared.length).toBeGreaterThan(0);
});

test("a file that is no proof of it, and one that is not there, are refused with why", async () => {
  const other = await compared({ proof: files.other });
  expect(other.stands).toEqual({ kind: "not" });
  expect(other.told).toMatchObject({ kind: "refused", code: "another-document" });
  const gone = await compared({ proof: join(away, "gone.pdf") });
  expect(gone.told).toMatchObject({ kind: "refused", code: "no-proof" });
});

test("where no pack was made, the engine says so by the code that the page knows", async () => {
  const { told } = await compared({ isOther: false });
  expect(told).toMatchObject({ kind: "refused", code: NOT_SENT });
});
