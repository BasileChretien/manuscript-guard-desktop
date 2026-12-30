import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { type PinnedEngine, startPinnedEngine } from "../../scripts/pinned-engine.ts";
import type { JobEvent, Outcome } from "../../src/engine/client.ts";
import { inUse } from "../support/in-use.ts";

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
  const call = { command: "palettes", values: { kind: "sequential", json: true } };
  const { ended } = engine.client.run({ ...call, folder }, () => {});
  const line = expect.arrayContaining(["palettes", "--kind=sequential", "--json"]);
  const written = await engine.client.line(call);
  expect(written).toEqual({ line });
  expect(await ended).toMatchObject({ kind: "done", ...written });
});

test("a line the engine would not run is refused, with its words", async () => {
  const wrong = { command: "palettes", values: { kind: "論文" } };
  expect(await engine.client.line(wrong)).toEqual({ said: expect.stringContaining("論文") });
});

test("a second job in the folder is refused, and a job that is stopped ends", async () => {
  const first = engine.client.run({ command: "stages", values: {}, folder }, () => {});
  const second = engine.client.run({ command: "palettes", values: {}, folder }, () => {});
  expect(await second.ended).toEqual({ kind: "busy", command: "stages", isElsewhere: false });
  first.stop();
  expect(await first.ended).toEqual({ kind: "stopped" });
});

describe("in a paper that another program works in", () => {
  const paper = mkdtempSync(join(tmpdir(), "manuscript-guard-test-論文-"));
  afterAll(() => rmSync(paper, { recursive: true, force: true }));

  /** A job there, and what is told of it until it waits or has ended. */
  async function started() {
    const events: JobEvent[] = [];
    let ended: Outcome | null = null;
    const job = engine.client.run({ command: "stages", values: {}, folder: paper }, (one) =>
      events.push(one),
    );
    void job.ended.then((how) => {
      ended = how;
    });
    await vi.waitFor(() => expect(ended ?? events.at(-1)).toBeTruthy(), 30_000);
    return { job, events };
  }

  test("a job waits for an agent's tool, says for which, and goes once that has ended", async () => {
    const free = await inUse(paper, { command: "bind", by: "agent" });
    const { job, events } = await started();
    expect(events).toEqual([{ kind: "waiting", command: "bind" }]);
    await free();
    expect(await job.ended).toMatchObject({ kind: "done", exit: 0 });
    expect(events.slice(0, 2).map((one) => one.kind)).toEqual(["waiting", "begun"]);
    expect(events.slice(2).every((one) => one.kind === "output")).toBe(true);
  }, 60_000);

  test("a job that waits can be stopped", async () => {
    const free = await inUse(paper, { command: "bind", by: "agent" });
    const { job, events } = await started();
    job.stop();
    expect(await job.ended).toEqual({ kind: "stopped", isUnbegun: true });
    expect(events).toHaveLength(1);
    await free();
  }, 60_000);

  test("one of another window's is said to be there", async () => {
    const free = await inUse(paper, { command: "build", by: "person" });
    const { job, events } = await started();
    expect(await job.ended).toEqual({ kind: "busy", command: "build", isElsewhere: true });
    expect(events).toEqual([]);
    await free();
  }, 60_000);
});

test("values the engine's description does not have are refused, with its words", async () => {
  const job = engine.client.run({ command: "stages", values: { odd: 1 }, folder }, () => {});
  expect(await job.ended).toMatchObject({ kind: "refused", said: expect.stringContaining("odd") });
});
