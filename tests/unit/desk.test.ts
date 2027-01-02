import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Desk, PRINTED_KEPT, TOLD_EVERY } from "../../src/commands/desk.ts";
import type { Command } from "../../src/engine/capabilities.ts";
import type { Job, JobEvent, Outcome } from "../../src/engine/client.ts";
import { DOCUMENT } from "../support/shell.ts";

const [CHECK, AUDIT] = DOCUMENT.commands as [Command, Command];

/** An engine whose jobs say and end as the test makes them. */
function runner() {
  const jobs: { job: Job; say: (event: JobEvent) => void; end: (how: Outcome) => void }[] = [];
  const stopped: string[] = [];
  const run = (job: Job, say: (event: JobEvent) => void) => {
    const { promise, resolve } = Promise.withResolvers<Outcome>();
    jobs.push({ job, say, end: resolve });
    return { ended: promise, stop: () => stopped.push(job.command) };
  };
  return { run, jobs, stopped };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const DONE: Outcome = { kind: "done", exit: 0, line: ["check", "p.docx"], json: null };

test("what is filled in for a command is kept, each command its own", () => {
  const desk = new Desk(runner());
  desk.fill(CHECK, "paper", "p.docx");
  desk.fill(AUDIT, "json", true);
  expect(desk.of(CHECK).entries).toEqual({ paper: "p.docx", stage: "", json: false });
  expect(desk.of(AUDIT).entries).toEqual({ paper: "", stage: "", json: true });
});

test("the folder is one for every command, as a person works on one paper at a time", () => {
  const desk = new Desk(runner());
  desk.setFolder("C:/papers/論文");
  expect(desk.folder).toBe("C:/papers/論文");
});

test("a form that is begun anew has what it is given, and nothing of before", () => {
  const desk = new Desk(runner());
  desk.fill(CHECK, "stage", "draft");
  desk.refill(CHECK, { paper: "C:/p.docx" });
  expect(desk.of(CHECK).entries).toEqual({ paper: "C:/p.docx", stage: "", json: false });
});

test("how a run went can be forgotten, and one that goes on is not", async () => {
  const engine = runner();
  const desk = new Desk(engine);
  desk.fill(CHECK, "paper", "p.docx");
  const ended = desk.run(CHECK, { folder: "C:/papers", values: {}, more: {} });
  desk.forget(CHECK);
  expect(desk.of(CHECK).run?.kind).toBe("running");
  engine.jobs[0]?.end(DONE);
  await ended;
  desk.forget(CHECK);
  expect(desk.of(CHECK)).toEqual({
    entries: { paper: "p.docx", stage: "", json: false },
    run: null,
  });
});

test("all of it can be forgotten, what was found before too, but for a run that goes on", async () => {
  const engine = runner();
  const desk = new Desk(engine);
  desk.setFolder("C:/papers");
  desk.fill(CHECK, "paper", "p.docx");
  const found = { ...DONE, json: { ok: true, findings: [] } } as Outcome;
  const run = async (at: number) => {
    const ended = desk.run(CHECK, { folder: "C:/papers", values: {}, more: {} });
    engine.jobs[at]?.end(found);
    await ended;
  };
  await run(0);
  void desk.run(AUDIT, { folder: "C:/papers", values: {}, more: {} });
  desk.clear();
  expect(desk.folder).toBe("");
  expect(desk.of(CHECK)).toEqual({ entries: { paper: "", stage: "", json: false }, run: null });
  expect(desk.of(AUDIT).run?.kind).toBe("running");
  // The next run has none before it to be set beside.
  await run(2);
  expect(desk.of(CHECK).run).toMatchObject({ kind: "ended", before: null });
});

test("a command is run with the values of its form, in the folder", () => {
  const engine = runner();
  const desk = new Desk(engine);
  desk.setFolder(" C:/papers/one ");
  desk.fill(CHECK, "paper", "p.docx");
  desk.run(CHECK);
  expect(engine.jobs.map((one) => one.job)).toEqual([
    { command: "check", values: { paper: "p.docx" }, folder: "C:/papers/one" },
  ]);
  expect(desk.of(CHECK).run).toMatchObject({ kind: "running", stopping: false });
});

test("a screen of its own says what runs, whatever the form holds by then", async () => {
  const engine = runner();
  const desk = new Desk(engine);
  desk.fill(CHECK, "paper", "C:/papers/other.docx");
  const values = { paper: "C:/papers/p.docx" };
  const run = async (report: string) => {
    desk.run(CHECK, { folder: "C:/papers", values, more: { json: true, report } });
    engine.jobs.at(-1)?.end(found(FOUND));
    await vi.runAllTimersAsync();
  };
  await run("C:/temp/1.pdf");
  await run("C:/temp/2.pdf");
  expect(engine.jobs[0]?.job).toEqual({
    command: "check",
    values: { paper: "C:/papers/p.docx", json: true, report: "C:/temp/1.pdf" },
    folder: "C:/papers",
  });
  expect(desk.folder).toBe("");
  // It is the same run to the person, so the one before is the one it is compared with.
  expect(desk.of(CHECK).run).toMatchObject({
    folder: "C:/papers",
    more: { json: true, report: "C:/temp/2.pdf" },
    before: { ok: false },
  });
});

test("the folder is read without the quotation marks it was copied with", () => {
  const engine = runner();
  const desk = new Desk(engine);
  desk.setFolder('"C:\\papers\\one"');
  desk.fill(CHECK, "paper", "p.docx");
  desk.run(CHECK);
  expect(engine.jobs[0]?.job.folder).toBe("C:\\papers\\one");
});

test("nothing runs while the engine would refuse the form, or no folder is named", () => {
  const engine = runner();
  const desk = new Desk(engine);
  desk.setFolder("C:/papers/one");
  desk.run(CHECK);
  desk.fill(CHECK, "paper", "p.docx");
  desk.setFolder("  ");
  desk.run(CHECK);
  expect(engine.jobs).toEqual([]);
  expect(desk.of(CHECK).run).toBeNull();
});

/** A desk with `check` running. */
function running() {
  const engine = runner();
  const desk = new Desk(engine);
  desk.setFolder("C:/papers/one");
  desk.fill(CHECK, "paper", "p.docx");
  desk.run(CHECK);
  const [job] = engine.jobs;
  if (!job) throw new Error("the job was not started");
  return { engine, desk, job };
}

test("what a job prints is kept in order, with the step it is at, and then how it ended", async () => {
  const { desk, job } = running();
  job.say({ kind: "output", stream: "stdout", text: "one\n" });
  job.say({ kind: "output", stream: "stderr", text: "two\n" });
  job.say({ kind: "step", step: "lookup", done: 2, total: 9 });
  vi.advanceTimersByTime(TOLD_EVERY);
  expect(desk.of(CHECK).run).toEqual({
    kind: "running",
    folder: "C:/papers/one",
    more: {},
    stopping: false,
    waitsFor: null,
    printed: "one\ntwo\n",
    cut: false,
    step: { step: "lookup", done: 2, total: 9 },
  });
  // It ran where it ran, whatever is filled in since.
  desk.setFolder("C:/papers/two");
  job.end(DONE);
  await Promise.resolve();
  expect(desk.of(CHECK).run).toEqual({
    kind: "ended",
    outcome: DONE,
    folder: "C:/papers/one",
    more: {},
    printed: "one\ntwo\n",
    cut: false,
    step: { step: "lookup", done: 2, total: 9 },
    report: null,
    before: null,
  });
});

test("of a job that prints without end the last part is kept, and that is said", () => {
  const { desk, job } = running();
  job.say({ kind: "output", stream: "stdout", text: "x".repeat(PRINTED_KEPT) });
  vi.advanceTimersByTime(TOLD_EVERY);
  expect(desk.of(CHECK).run).toMatchObject({ cut: false });
  job.say({ kind: "output", stream: "stdout", text: "the end" });
  vi.advanceTimersByTime(TOLD_EVERY);
  const { run } = desk.of(CHECK);
  expect(run).toMatchObject({ cut: true });
  expect(run?.printed).toHaveLength(PRINTED_KEPT);
  expect(run?.printed.endsWith("xthe end")).toBe(true);
});

test("thousands of lines are told a few times, and all of them are there at the end", async () => {
  const { desk, job } = running();
  const told = vi.fn();
  desk.subscribe(told);
  const lines = Array.from({ length: 4000 }, (_, n) => `${n}\n`);
  for (const [n, text] of lines.entries()) {
    job.say({ kind: "output", stream: "stdout", text });
    if (n % 1000 === 999) vi.advanceTimersByTime(TOLD_EVERY);
  }
  job.say({ kind: "output", stream: "stdout", text: "the end" });
  expect(told).toHaveBeenCalledTimes(4);
  job.end(DONE);
  await Promise.resolve();
  expect(desk.of(CHECK).run).toMatchObject({ kind: "ended", printed: `${lines.join("")}the end` });
  // Nothing is left to be told after the end.
  vi.advanceTimersByTime(10 * TOLD_EVERY);
  expect(told).toHaveBeenCalledTimes(5);
});

test("what two commands print is told together, to each its own", () => {
  const { engine, desk, job } = running();
  desk.fill(AUDIT, "paper", "p.docx");
  desk.run(AUDIT);
  const told = vi.fn();
  desk.subscribe(told);
  job.say({ kind: "output", stream: "stdout", text: "checked" });
  engine.jobs[1]?.say({ kind: "output", stream: "stdout", text: "audited" });
  vi.advanceTimersByTime(TOLD_EVERY);
  expect(told).toHaveBeenCalledTimes(1);
  expect(desk.of(CHECK).run?.printed).toBe("checked");
  expect(desk.of(AUDIT).run?.printed).toBe("audited");
});

test("a step and a stop are told at once, whatever has just been printed", () => {
  const { desk, job } = running();
  job.say({ kind: "output", stream: "stdout", text: "one" });
  job.say({ kind: "step", step: "lookup", done: 2, total: 9 });
  expect(desk.of(CHECK).run).toMatchObject({ step: { step: "lookup" } });
  desk.stop(CHECK);
  expect(desk.of(CHECK).run).toMatchObject({ stopping: true });
  vi.advanceTimersByTime(TOLD_EVERY);
  expect(desk.of(CHECK).run).toMatchObject({ printed: "one", stopping: true });
});

test("a job that waits for an agent's tool is said to, until it has begun", () => {
  const { desk, job } = running();
  expect(desk.of(CHECK).run).toMatchObject({ kind: "running", waitsFor: null });
  job.say({ kind: "waiting", command: "bind" });
  expect(desk.of(CHECK).run).toMatchObject({ kind: "running", waitsFor: "bind", printed: "" });
  job.say({ kind: "begun" });
  expect(desk.of(CHECK).run).toMatchObject({ kind: "running", waitsFor: null, printed: "" });
});

test("a command that runs is not started a second time", () => {
  const { engine, desk } = running();
  desk.run(CHECK);
  expect(engine.jobs).toHaveLength(1);
});

const FOUND = {
  gate: "G3",
  code: "unclassified-number",
  severity: "fail",
  message: "45 is bound to nothing",
  key: "G3|45",
};
const found = (...findings: object[]) => ({
  ...DONE,
  json: { ok: false, findings },
});

test("what a run found is read, beside what the same run found the time before", async () => {
  const { engine, desk, job } = running();
  job.end(found(FOUND));
  await Promise.resolve();
  expect(desk.of(CHECK).run).toMatchObject({ report: { findings: [FOUND] }, before: null });
  // Another paper in between is no earlier run of this one.
  for (const [paper, key] of [
    ["other.docx", "G3|7"],
    ["p.docx", "G3|46"],
  ]) {
    desk.fill(CHECK, "paper", paper ?? "");
    desk.run(CHECK);
    engine.jobs.at(-1)?.end(found({ ...FOUND, key }));
    await Promise.resolve();
    expect(desk.of(CHECK).run).toMatchObject({
      report: { findings: [{ key }] },
      before: paper === "p.docx" ? { findings: [FOUND] } : null,
    });
  }
});

test("a run that gives no findings that can be read has none", async () => {
  const { desk, job } = running();
  job.end({ ...DONE, json: { ok: true } });
  await Promise.resolve();
  expect(desk.of(CHECK).run).toMatchObject({ report: null, before: null });
});

test("stopped, a job is still running until the engine says that it has ended", async () => {
  const { engine, desk, job } = running();
  desk.stop(CHECK);
  expect(engine.stopped).toEqual(["check"]);
  expect(desk.of(CHECK).run).toMatchObject({ kind: "running", stopping: true });
  desk.stop(CHECK);
  expect(engine.stopped).toEqual(["check"]);
  job.end({ kind: "stopped" });
  await Promise.resolve();
  expect(desk.of(CHECK).run).toMatchObject({ kind: "ended", outcome: { kind: "stopped" } });
});

test("whoever watches is told of each change, and of none after", () => {
  const desk = new Desk(runner());
  let told = 0;
  const leave = desk.subscribe(() => told++);
  const before = desk.state;
  desk.fill(CHECK, "paper", "p.docx");
  expect(told).toBe(1);
  expect(desk.state).not.toBe(before);
  leave();
  desk.setFolder("C:/papers/one");
  expect(told).toBe(1);
});
