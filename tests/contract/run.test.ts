import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type PinnedEngine, startPinnedEngine } from "../../scripts/pinned-engine.ts";
import type { JobEvent } from "../../src/engine/client.ts";

let engine: PinnedEngine;
const folder = tmpdir();

beforeAll(() => {
  engine = startPinnedEngine();
});
afterAll(() => engine.stop());

test("a command runs, and what it prints comes with its end", async () => {
  const events: JobEvent[] = [];
  const job = engine.client.run({ command: "stages", values: {}, folder }, (one) =>
    events.push(one),
  );
  expect(await job.ended).toEqual({ kind: "done", exit: 0, line: expect.anything(), json: null });
  const printed = events.map((one) => (one.kind === "output" ? one.text : "")).join("");
  expect(printed).toContain("submission");
});

test("the line of a job is the one it then runs, and is written while a job runs there", async () => {
  const job = { command: "palettes", values: { kind: "sequential", json: true }, folder };
  const { ended } = engine.client.run(job, () => {});
  const line = expect.arrayContaining(["palettes", "--kind=sequential", "--json"]);
  const written = await engine.client.line(job);
  expect(written).toEqual({ line });
  expect(await ended).toMatchObject({ kind: "done", ...written });
});

test("a line for a folder that is not there is refused, with the engine's words", async () => {
  const job = { command: "stages", values: {}, folder: join(folder, "論文 none") };
  expect(await engine.client.line(job)).toEqual({ said: expect.stringContaining("論文 none") });
});

test("a second job in the folder is refused, and a job that is stopped ends", async () => {
  const first = engine.client.run({ command: "stages", values: {}, folder }, () => {});
  const second = engine.client.run({ command: "palettes", values: {}, folder }, () => {});
  expect(await second.ended).toEqual({ kind: "busy", command: "stages" });
  first.stop();
  expect(await first.ended).toEqual({ kind: "stopped" });
});

test("values the engine's description does not have are refused, with its words", async () => {
  const job = engine.client.run({ command: "stages", values: { odd: 1 }, folder }, () => {});
  expect(await job.ended).toMatchObject({ kind: "refused", said: expect.stringContaining("odd") });
});
