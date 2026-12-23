import { tmpdir } from "node:os";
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
