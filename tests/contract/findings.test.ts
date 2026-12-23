// The findings view reads what the pinned engine prints: an invented paper is audited, compared with
// its next version, and a new project is checked.

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type PinnedEngine, startPinnedEngine } from "../../scripts/pinned-engine.ts";
import { accept } from "../../src/engine/capabilities.ts";
import { readReport } from "../../src/findings/findings.ts";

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

async function report(command: string, values: Record<string, unknown>, where = folder) {
  const { ended } = engine.client.run({ command, values, folder: where }, () => undefined);
  const outcome = await ended;
  if (outcome.kind !== "done") throw new Error(`${command}: ${JSON.stringify(outcome)}`);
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
  expect(read?.findings[0]).toMatchObject({ severity: "fail", line: 5, path: "paper.md" });
}, 60_000);

test("a finding on several places keeps each of them", async () => {
  writeFileSync(join(folder, "lists.md"), LISTS);
  const { read } = await report("audit", { paper: ["lists.md"], json: true });
  const parts = (code: string) => read?.findings.find((one) => one.code === code)?.parts;
  expect(parts("reference-not-sorted")).toMatchObject([
    { message: expect.stringContaining("entry 1"), path: "lists.md", line: 7 },
    { message: expect.stringContaining("entry 2"), path: "lists.md", line: 8 },
  ]);
  expect(parts("abbreviation-undefined")).toMatchObject([
    { message: expect.stringContaining("RCT"), path: "lists.md", line: 3 },
  ]);
}, 60_000);

test("the engine says in words what each gate a finding can name holds a paper to", async () => {
  const taken = accept(await engine.client.capabilities());
  if (taken.kind !== "accepted") throw new Error(taken.kind);
  for (const gate of taken.capabilities.gates) expect(gate.says, gate.id).toMatch(/\p{L}/u);
});

test("a comparison's findings are read", async () => {
  await report("compare", { old: "paper.md", new: "next.md", json: true });
}, 60_000);

test("a check's findings are read", async () => {
  const { ended } = engine.client.run(
    { command: "init", values: { path: "project" }, folder },
    () => undefined,
  );
  expect(await ended).toMatchObject({ kind: "done", exit: 0 });
  await report("check", { json: true }, join(folder, "project"));
}, 90_000);
