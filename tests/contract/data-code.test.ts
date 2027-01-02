// The file with the data and the code against the pinned engine: what the page gives by name is there, what
// it reads of `package --json`, which inputs the engine takes in a list, what it writes of the four things
// the authors say, and a file that is made. The paper and its data are invented.

import {
  existsSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type PinnedEngine, startPinnedEngine } from "../../scripts/pinned-engine.ts";
import { Desk } from "../../src/commands/desk.ts";
import { askedOf } from "../../src/commands/effects.ts";
import type { Capabilities } from "../../src/engine/capabilities.ts";
import type { Followed } from "../../src/project/of-paper.ts";
import { Turns } from "../../src/project/turns.ts";
import {
  commandsFor,
  DataCodeOf,
  isToGo,
  keyOf,
  type Setting,
  standingOf,
  wentWith,
} from "../../src/send/data-code.ts";
import { input, planned } from "../support/data-code.ts";
import { paperWithData } from "../support/data-paper.ts";

const root = realpathSync.native(mkdtempSync(join(tmpdir(), "manuscript-guard-test-論文 4-")));
const paper = join(root, "paper.yaml");
let engine: PinnedEngine;
let document: Capabilities & { output_schemas: Record<string, unknown> };
let files: DataCodeOf;
let desk: Desk;

beforeAll(async () => {
  engine = startPinnedEngine();
  document = (await engine.client.capabilities()) as typeof document;
  const turns = new Turns(engine.client);
  files = new DataCodeOf(turns, root);
  desk = new Desk(turns);
  await paperWithData(root);
  const state = { folder: root, changes: 0, changing: false, unwatched: null };
  files.enter({ state, subscribe: () => () => {} } as unknown as Followed);
  await files.look();
});
afterAll(async () => {
  await engine.stop();
  rmSync(root, { recursive: true, force: true });
});

/** What this reads of a JSON Schema. */
interface Schema {
  required: string[];
  $defs: Record<string, { required?: string[] }>;
}
const commands = () => {
  const both = commandsFor(document);
  if (!both) throw new Error("the engine has not what the page needs");
  return both;
};
const told = () => {
  const { told, failed } = files.state;
  if (!told || failed) throw new Error(`it cannot be read: ${JSON.stringify(failed)}`);
  return told;
};
const codes = () => told().stops.map(({ code }) => code);
const inputs = () => Object.fromEntries(told().inputs.map((one) => [one.path, one]));
const write = async (setting: Setting) => {
  await files.write(setting);
  return files.state.last;
};

test("the engine has both commands with what the page gives them, and says whose it is to say", () => {
  expect(commandsFor(document)).not.toBeNull();
  for (const one of ["share", "licence", "doi"] as const) {
    expect(askedOf(commands().set, { key: keyOf(one) })?.effects).toMatchObject([{ kind: "act" }]);
  }
  // It makes the file and asks nobody, and sends nothing.
  expect(askedOf(commands().make, { json: true })).toBeNull();
});

test("the tests of the page say what the engine's schema does", () => {
  const { required, $defs } = document.output_schemas["packaging.schema.json"] as Schema;
  expect(Object.keys(planned()).toSorted()).toEqual(required.toSorted());
  expect(Object.keys(input()).toSorted()).toEqual($defs.input?.required?.toSorted());
});

test("nobody is asked about what is invented or restricted, and about the rest they are", () => {
  expect(inputs()).toMatchObject({
    "data/ages.csv": { isAskable: true, isIn: false, isShared: false },
    "data/codes.txt": { isAskable: true, isIn: false, isShared: false },
    "data/made-up.csv": { isAskable: false, isIn: true, code: "synthetic" },
    "data/register.csv": { isAskable: false, isIn: false, code: "restricted" },
  });
  expect(codes()).toEqual(expect.arrayContaining(["package-request-missing"]));
});

test("the list is taken as the page writes it, and one that is taken off is off", async () => {
  files.fill("share", { "data/ages.csv": true, "data/codes.txt": true });
  expect(await write("share")).toEqual({ of: "share", kind: "written" });
  expect(inputs()).toMatchObject({
    "data/ages.csv": { isIn: true, isShared: true, code: "shared" },
    "data/codes.txt": { isIn: true, isShared: true },
  });
  files.fill("share", { "data/codes.txt": false });
  expect(await write("share")).toEqual({ of: "share", kind: "written" });
  expect(inputs()).toMatchObject({
    "data/ages.csv": { isShared: true },
    "data/codes.txt": { isShared: false, isIn: false },
  });
  // Nothing of it is filled in any longer.
  expect(files.state.drafts.share).toEqual({});
});

test("what was put in the list by hand and never goes is left out of it, or the engine takes none", async () => {
  const now = readFileSync(paper, "utf8");
  // As a list on one line, or with a line for each.
  const other = now
    .replace(/^(\s*- )(['"]?)data\/ages\.csv\2/m, "$1data/register.csv\n$1data/made-up.csv")
    .replace(/(\[)(['"]?)data\/ages\.csv\2(\])/, "$1data/register.csv, data/made-up.csv$3");
  expect(other).not.toBe(now);
  writeFileSync(paper, other);
  await files.look();
  expect(inputs()).toMatchObject({
    "data/made-up.csv": { isShared: true, isAskable: false },
    "data/register.csv": { isShared: true, isIn: false },
  });
  expect(
    told()
      .inputs.filter(isToGo)
      .map(({ path }) => path),
  ).toEqual(["data/register.csv"]);
  files.fill("share", { "data/ages.csv": true });
  expect(await write("share")).toEqual({ of: "share", kind: "written" });
  expect(
    told()
      .inputs.filter((one) => one.isShared)
      .map(({ path }) => path),
  ).toEqual(["data/ages.csv", "data/made-up.csv"]);
});

test("the other three are written as they are read again, and nothing that says nothing is", async () => {
  files.fill("request", "Write to the register.\nIt takes a month.");
  expect(await write("request")).toEqual({ of: "request", kind: "written" });
  expect(told().request).toBe("Write to the register. It takes a month.");
  files.fill("licence", { 0: "mit", 1: "CC-BY-4.0" });
  expect(await write("licence")).toEqual({ of: "licence", kind: "written" });
  expect(told().licence).toEqual(["MIT", "CC-BY-4.0"]);
  files.fill("doi", "https://doi.org/10.5281/zenodo.1234567");
  expect(await write("doi")).toEqual({ of: "doi", kind: "written" });
  expect(told().doi).toBe("10.5281/zenodo.1234567");
  const before = readFileSync(paper, "utf8");
  files.fill("licence", { 0: "MITT" });
  expect(await write("licence")).toMatchObject({
    kind: "not",
    said: expect.stringMatching(/MITT/),
  });
  files.fill("doi", "10.1");
  expect(await write("doi")).toMatchObject({ kind: "not", said: expect.stringMatching(/DOI/) });
  files.fill("request", "-");
  expect(await write("request")).toMatchObject({
    kind: "not",
    said: expect.stringMatching(/says nothing/),
  });
  expect(readFileSync(paper, "utf8")).toBe(before);
});

test("no file is made while the project has no licence file, and then one is, where it is said to be", async () => {
  const { make } = commands();
  const went = async () => {
    await files.make(desk, make, null);
    const { run } = desk.of(make);
    return { went: run && wentWith(run), stands: standingOf(files.state, run) };
  };
  expect(codes()).toEqual(["package-licence-missing"]);
  const none = await went();
  expect(none).toMatchObject({ went: { went: "not" }, stands: { kind: "left", count: 1 } });
  expect(existsSync(none.went?.told?.archive ?? "")).toBe(false);
  writeFileSync(join(root, "LICENSE"), "An invented licence.\n");
  const one = await went();
  expect(one).toMatchObject({ went: { went: "made" }, stands: { kind: "made" } });
  const archive = one.went?.told?.archive ?? "";
  expect(archive).toMatch(/\.zip$/);
  expect(existsSync(archive)).toBe(true);
  const names = one.went?.told?.files.map(({ path }) => path);
  expect(names).toEqual(expect.arrayContaining(["data/ages.csv", "data/made-up.csv"]));
  expect(names).not.toContain("data/register.csv");
  await files.look();
  expect(standingOf(files.state, null)).toEqual({ kind: "ready" });
});
