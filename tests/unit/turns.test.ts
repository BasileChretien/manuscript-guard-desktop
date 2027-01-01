import { expect, test } from "vitest";
import type { Job, JobEvent, Outcome } from "../../src/engine/client.ts";
import { Turns } from "../../src/project/turns.ts";

const job = (command: string): Job => ({ command, values: {}, folder: "C:/papers/one" });
const DONE: Outcome = { kind: "done", exit: 0, line: [], json: null };
const nothing = () => {};
/** Lets what waits for a promise go on. */
const settled = () => new Promise((resolve) => setTimeout(resolve));

/** An engine that says it stopped a job only when the test makes it. */
function engine() {
  const jobs: { command: string; end: (how: Outcome) => void }[] = [];
  const stopped: string[] = [];
  const run = ({ command }: Job) => {
    const { promise, resolve } = Promise.withResolvers<Outcome>();
    jobs.push({ command, end: resolve });
    return { ended: promise, stop: () => stopped.push(command) };
  };
  const end = (command: string, how: Outcome = DONE) => {
    jobs.findLast((one) => one.command === command)?.end(how);
    return settled();
  };
  return { run, end, stopped, started: () => jobs.map((one) => one.command) };
}

test("what the person starts stops the app's own, and goes once it has ended", async () => {
  const one = engine();
  const turns = new Turns(one);
  const own = turns.own(job("check"), nothing, nothing);
  const theirs = turns.run(job("build"), nothing);
  await settled();
  expect(one.stopped).toEqual(["check"]);
  expect(one.started()).toEqual(["check"]);
  await one.end("check", { kind: "stopped" });
  expect(one.started()).toEqual(["check", "build"]);
  await one.end("build");
  expect(await own.ended).toEqual({ kind: "stopped" });
  expect(await theirs.ended).toEqual(DONE);
});

test("the app's own waits until nothing of the person's runs, whatever began meanwhile", async () => {
  const one = engine();
  const turns = new Turns(one);
  turns.run(job("build"), nothing);
  turns.own(job("check"), nothing, nothing);
  turns.run(job("audit"), nothing);
  await one.end("build");
  expect(one.started()).toEqual(["build", "audit"]);
  expect(one.stopped).toEqual([]);
  await one.end("audit");
  expect(one.started()).toEqual(["build", "audit", "check"]);
});

test("where an agent's tool has the paper, the app's own begins again once it no longer has", async () => {
  const heard: string[] = [];
  let say: (event: JobEvent) => void = nothing;
  const run = (_: Job, on: (event: JobEvent) => void) => {
    say = on;
    return { ended: new Promise<Outcome>(nothing), stop: nothing };
  };
  const tell = (event: JobEvent) => heard.push(event.kind);
  new Turns({ run }).own(job("check"), tell, () => heard.push("read from now"));
  say({ kind: "waiting", command: "bind" });
  say({ kind: "begun" });
  expect(heard).toEqual(["read from now", "waiting", "read from now", "begun"]);
});

test("two of the person's run side by side, as the engine lets them", () => {
  const one = engine();
  const turns = new Turns(one);
  turns.run(job("build"), nothing);
  turns.run(job("audit"), nothing);
  expect(one.started()).toEqual(["build", "audit"]);
});

test("what a page reads goes one after the other, and what the person then starts goes after it", async () => {
  const one = engine();
  const turns = new Turns(one);
  turns.own(job("check"), nothing, nothing);
  turns.look(job("approve"), nothing);
  const second = turns.look(job("submit"), nothing);
  turns.run(job("build"), nothing);
  await settled();
  // The app's own gives way to a reading too.
  expect(one.stopped).toEqual(["check", "check", "check"]);
  await one.end("check", { kind: "stopped" });
  expect(one.started()).toEqual(["check", "approve"]);
  await one.end("approve");
  expect(one.started()).toEqual(["check", "approve", "submit"]);
  await one.end("submit");
  expect(await second.ended).toEqual(DONE);
  expect(one.started()).toEqual(["check", "approve", "submit", "build"]);
});

test("of several things a page reads, each goes after the one before it", async () => {
  const one = engine();
  const turns = new Turns(one);
  for (const command of ["approve", "submit", "respond"]) turns.look(job(command), nothing);
  await one.end("approve");
  await settled();
  expect(one.started()).toEqual(["approve", "submit"]);
  await one.end("submit");
  expect(one.started()).toEqual(["approve", "submit", "respond"]);
});

test("the app's own waits for what a page reads", async () => {
  const one = engine();
  const turns = new Turns(one);
  turns.look(job("approve"), nothing);
  turns.own(job("check"), nothing, nothing);
  expect(one.started()).toEqual(["approve"]);
  await one.end("approve");
  expect(one.started()).toEqual(["approve", "check"]);
});

test("a reading does not wait for what the person runs: the engine says what that is", () => {
  const one = engine();
  const turns = new Turns(one);
  turns.run(job("panel"), nothing);
  turns.look(job("approve"), nothing);
  expect(one.started()).toEqual(["panel", "approve"]);
});

test("one stopped before its turn never starts, and ends at once", async () => {
  const one = engine();
  const turns = new Turns(one);
  turns.own(job("check"), nothing, nothing);
  const theirs = turns.run(job("build"), nothing);
  theirs.stop();
  expect(await theirs.ended).toEqual({ kind: "stopped" });
  await one.end("check", { kind: "stopped" });
  const own = turns.own(job("next"), nothing, nothing);
  await settled();
  expect(one.started()).toEqual(["check", "next"]);
  own.stop();
  expect(one.stopped).toEqual(["check", "next"]);
});

test("the app's own, stopped while it waits, never starts", async () => {
  const one = engine();
  const turns = new Turns(one);
  turns.run(job("build"), nothing);
  const own = turns.own(job("check"), nothing, nothing);
  own.stop();
  expect(await own.ended).toEqual({ kind: "stopped" });
  await one.end("build");
  expect(one.started()).toEqual(["build"]);
});

test("the app's own waits for one of its own that is still being stopped, and can then be stopped", async () => {
  const one = engine();
  const turns = new Turns(one);
  turns.own(job("check"), nothing, nothing).stop();
  turns.own(job("next"), nothing, nothing);
  await settled();
  expect(one.started()).toEqual(["check"]);
  await one.end("check", { kind: "stopped" });
  expect(one.started()).toEqual(["check", "next"]);
  turns.run(job("build"), nothing);
  expect(one.stopped).toEqual(["check", "next"]);
  await one.end("next", { kind: "stopped" });
  expect(one.started()).toEqual(["check", "next", "build"]);
});

test("the app's own says when it begins", async () => {
  const one = engine();
  const turns = new Turns(one);
  const begun: string[] = [];
  turns.run(job("build"), nothing);
  turns.own(job("check"), nothing, () => begun.push("check"));
  await settled();
  expect(begun).toEqual([]);
  await one.end("build");
  expect(begun).toEqual(["check"]);
});
