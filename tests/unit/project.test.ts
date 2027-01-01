import { describe, expect, test, vi } from "vitest";
import type { Job, JobEvent, Outcome } from "../../src/engine/client.ts";
import { CLOSED, Project, RETRIED, rootOf, type Said } from "../../src/project/project.ts";

const FRESH = { next: false, check: false };
const settled = () => new Promise((resolve) => setTimeout(resolve));
const done = (json: unknown, exit = 0): Outcome => ({ kind: "done", exit, line: [], json });
const next = (kind = "project", title = "Name the study design") => ({
  schema: "manuscript-guard/next/2",
  root: "C:/papers/one",
  project: { kind, error: null },
  stage: { current: kind === "project" ? "design" : null, description: null },
  notes: [],
  actions: [{ id: "a", title, why: "w", who: "author", findings: [] }],
});
const found = (...keys: string[]) => ({
  ok: keys.length === 0,
  findings: keys.map((key) => ({ gate: "G1", code: "c", severity: "fail", message: key, key })),
});

/** A project whose jobs begin and end, and whose files change, as the test makes them. */
async function opened(
  folder = "C:/papers/one",
  { held = false, watching = Promise.resolve(), leaving = Promise.resolve(), joins = false } = {},
) {
  const jobs: { job: Job; say: (event: JobEvent) => void; end: (how: Outcome) => void }[] = [];
  const begins: (() => void)[] = [];
  const stopped: string[] = [];
  const watched: { folder: string; whole: boolean; says: (said: Said) => void }[] = [];
  let refuse: unknown = null;
  let left = 0;
  const project = new Project(
    {
      own: (job, say, begun) => {
        const { promise, resolve } = Promise.withResolvers<Outcome>();
        jobs.push({ job, say, end: resolve });
        if (held) begins.push(begun);
        else begun();
        return { ended: promise, stop: () => stopped.push(job.command) };
      },
    },
    {
      watch: async (one, whole, says) => {
        await watching;
        if (refuse) throw refuse;
        watched.push({ folder: one, whole, says });
      },
      leave: async () => {
        left += 1;
        await leaving;
      },
    },
    () => joins,
  );
  const end = async (command: string, how: Outcome) => {
    const last = jobs.at(-1);
    expect(last?.job.command).toBe(command);
    last?.end(how);
    await settled();
  };
  /** A file that changes, and what the app makes of it. */
  const changed = async () => {
    watched.at(-1)?.says("changing");
    watched.at(-1)?.says("still");
    await settled();
  };
  project.open(folder);
  await settled();
  return {
    ...{ project, jobs, begins, stopped, watched, end, changed },
    says: (said: Said) => watched.at(-1)?.says(said),
    ran: () => jobs.map((one) => one.job.command),
    left: () => left,
    refuse: (why: unknown) => {
      refuse = why;
    },
  };
}

/** One that has been looked at whole. */
async function looked(...keys: string[]) {
  const one = await opened();
  await one.end("next", done(next()));
  await one.end("check", done(found(...keys), 1));
  return one;
}

test("a project that is opened says what to do, and then what is found in it", async () => {
  const one = await opened();
  expect(one.jobs[0]?.job).toEqual({
    command: "next",
    values: { json: true },
    folder: "C:/papers/one",
  });
  expect(one.project.state).toMatchObject({ folder: "C:/papers/one", doing: "next", next: null });
  await one.end("next", done(next()));
  expect(one.project.state).toMatchObject({ doing: "check", next: { kind: "project" } });
  await one.end("check", done(found("a"), 1));
  expect(one.project.state).toMatchObject({ doing: null, old: FRESH, before: null });
  expect(one.project.state.report?.findings.map((each) => each.key)).toEqual(["a"]);
  expect(one.ran()).toEqual(["next", "check"]);
});

test("the folder is watched before anything is read, so that no change is missed", async () => {
  const one = await opened();
  expect(one.watched).toMatchObject([{ folder: "C:/papers/one", whole: true }]);
  // A file is saved after the engine has read it.
  await one.changed();
  await one.end("next", done(next()));
  expect(one.project.state.old.next).toBe(true);
  await one.end("check", done(found()));
  await one.end("next", done(next()));
  expect(one.project.state).toMatchObject({ doing: null, old: FRESH });
  expect(one.watched).toHaveLength(1);
});

test("a project above the folder named is watched whole, and what was read before that again", async () => {
  const one = await opened("C:/papers/one/manuscript");
  await one.end("next", done(next()));
  expect(one.watched.at(-1)).toMatchObject({ folder: "C:\\papers\\one", whole: true });
  await one.end("check", done(found()));
  await one.end("next", done(next()));
  expect(one.ran()).toEqual(["next", "check", "next"]);
  expect(one.watched).toHaveLength(2);
  expect(one.project.state).toMatchObject({ doing: null, old: FRESH });
});

test("a folder that is long to watch is read all the same, and again once it is watched", async () => {
  vi.useFakeTimers();
  const { promise, resolve } = Promise.withResolvers<void>();
  const opening = opened("C:/papers/one", { watching: promise });
  await vi.advanceTimersByTimeAsync(1);
  const one = await opening;
  expect(one.ran()).toEqual([]);
  expect(one.project.state.doing).toBe("next");
  await vi.advanceTimersByTimeAsync(2000);
  vi.useRealTimers();
  expect(one.ran()).toEqual(["next"]);
  await one.end("next", done(next()));
  await vi.waitFor(() => expect(one.ran()).toEqual(["next", "check"]), 5000);
  await one.end("check", done(found()));
  expect(one.project.state.doing).toBeNull();
  resolve();
  await settled();
  await one.end("check", done(found()));
  await one.end("next", done(next()));
  expect(one.project.state).toMatchObject({ doing: null, old: FRESH });
});

test("of a folder that is no project only what comes and goes is told, and it is looked at then", async () => {
  const one = await opened();
  await one.end("next", done(next("none")));
  expect(one.watched.at(-1)).toMatchObject({ folder: "C:\\papers\\one", whole: false });
  await one.end("next", done(next("none")));
  expect(one.project.state).toMatchObject({ doing: null, next: { kind: "none" }, report: null });
  await one.changed();
  await one.end("next", done(next()));
  expect(one.watched.at(-1)?.whole).toBe(true);
  await one.end("check", done(found()));
  await one.end("next", done(next()));
  expect(one.project.state).toMatchObject({ doing: null, next: { kind: "project" } });
  expect(one.watched).toHaveLength(3);
});

test("while files are changing what was found is old, and it is looked at once they are still", async () => {
  const one = await looked("a");
  one.says("changing");
  await settled();
  expect(one.project.state).toMatchObject({
    ...{ changing: true, doing: null },
    old: { next: true, check: true },
  });
  // The person does not wait for that. What is read while files change is old as well.
  one.project.look();
  await settled();
  await one.end("check", done(found("a"), 1));
  await one.end("next", done(next()));
  expect(one.project.state).toMatchObject({ doing: null, old: { next: true, check: true } });
  one.says("still");
  await settled();
  expect(one.project.state).toMatchObject({ changing: false, doing: "check" });
  await one.end("check", done(found("a"), 1));
  await one.end("next", done(next()));
  expect(one.project.state.old).toEqual(FRESH);
});

test("a folder that went and came back is watched again", async () => {
  const one = await looked();
  one.says("lost");
  await settled();
  expect(one.watched).toHaveLength(2);
  await one.end("check", done(found()));
  await one.end("next", done(next()));
  await one.changed();
  expect(one.project.state.doing).toBe("check");
});

test("a change is checked, with what was there marked as from before it until then", async () => {
  const one = await looked("a", "b");
  await one.changed();
  expect(one.project.state).toMatchObject({ old: { next: true, check: true }, doing: "check" });
  expect(one.project.state.report?.findings).toHaveLength(2);
  await one.end("check", done(found("b"), 1));
  expect(one.project.state.report?.findings).toHaveLength(1);
  expect(one.project.state.before?.findings).toHaveLength(2);
  // What to do is asked for after what was found, and is the old one until then.
  expect(one.project.state.old).toEqual({ next: true, check: false });
  await one.end("next", done(next("project", "Something else")));
  expect(one.project.state).toMatchObject({ old: FRESH, doing: null });
  expect(one.project.state.next?.actions[0]?.title).toBe("Something else");
});

test("a change during a check lets it end, and is checked after it", async () => {
  const one = await looked();
  await one.changed();
  await one.changed();
  await one.changed();
  await one.end("check", done(found()));
  await one.end("next", done(next()));
  expect(one.stopped).toEqual([]);
  // The check began before the last change, and what to do was asked for after it.
  expect(one.project.state.old).toEqual({ next: false, check: true });
  await one.end("check", done(found()));
  await one.end("next", done(next()));
  expect(one.project.state).toMatchObject({ old: FRESH, doing: null });
  expect(one.ran()).toEqual(["next", "check", "check", "next", "check", "next"]);
});

test("while the engine is at something else the app says that it waits, and then reads once", async () => {
  const one = await opened("C:/papers/one", { held: true });
  expect(one.project.state).toMatchObject({ doing: "next", waiting: true });
  // The person's command writes in the project: what is read after it holds that already.
  await one.changed();
  one.begins[0]?.();
  expect(one.project.state).toMatchObject({ doing: "next", waiting: false });
  await one.end("next", done(next()));
  expect(one.project.state).toMatchObject({ doing: "check", waiting: true, old: { next: false } });
  one.begins[1]?.();
  await one.end("check", done(found()));
  expect(one.project.state).toMatchObject({ doing: null, waiting: false });
  expect(one.ran()).toEqual(["next", "check"]);
});

test("while an agent's tool has the paper the app says that it waits, and then reads once", async () => {
  const one = await opened("C:/papers/one", { held: true });
  one.begins[0]?.();
  expect(one.project.state).toMatchObject({ doing: "next", waiting: false });
  one.jobs[0]?.say({ kind: "waiting", command: "bind" });
  expect(one.project.state).toMatchObject({ doing: "next", waiting: true });
  // The tool writes in the project: what is read after it holds that already.
  await one.changed();
  one.begins[0]?.();
  expect(one.project.state).toMatchObject({ doing: "next", waiting: false });
  await one.end("next", done(next()));
  expect(one.project.state).toMatchObject({ doing: "check", old: { next: false } });
  one.begins[1]?.();
  await one.end("check", done(found()));
  expect(one.ran()).toEqual(["next", "check"]);
});

test("one that gave way to a command of the person's is made again", async () => {
  const one = await opened();
  await one.end("next", done(next()));
  await one.end("check", { kind: "stopped" });
  await one.end("check", done(found("a"), 1));
  await one.end("next", done(next()));
  expect(one.project.state).toMatchObject({ doing: null, old: FRESH, failed: null });
});

test("a project left, or another opened, hears no more of the first", async () => {
  const one = await opened();
  one.project.open("C:/papers/two");
  await settled();
  expect(one.stopped).toEqual(["next"]);
  one.jobs[0]?.end(done(next("none")));
  await settled();
  expect(one.project.state).toMatchObject({ folder: "C:/papers/two", next: null });
  await one.end("next", done({ ...next(), root: "C:/papers/two" }));
  one.project.leave();
  expect(one.project.state).toMatchObject({ folder: null, next: null, report: null, doing: null });
  expect(one.left()).toBeGreaterThan(0);
  const before = one.jobs.length;
  await one.changed();
  one.jobs.at(-1)?.end(done(found()));
  await settled();
  expect(one.jobs.length).toBe(before);
  expect(one.project.state.report).toBeNull();
});

test("a project left before the one before it was is never watched", async () => {
  const { promise, resolve } = Promise.withResolvers<void>();
  const one = await opened("C:/papers/one", { leaving: promise });
  one.project.open("C:/papers/two");
  one.project.leave();
  resolve();
  await settled();
  expect(one.watched.map((each) => each.folder)).toEqual(["C:/papers/one"]);
});

test("what cannot be read is said, with what the engine printed, and can be asked for again", async () => {
  const one = await opened();
  one.jobs[0]?.say({ kind: "output", stream: "stderr", text: "no such folder" });
  await one.end("next", done(null, 2));
  expect(one.project.state).toMatchObject({
    doing: null,
    failed: { command: "next", printed: "no such folder", outcome: { kind: "done", exit: 2 } },
  });
  one.project.look();
  await settled();
  expect(one.project.state.failed).toBeNull();
  await one.end("next", done(next()));
  await one.end("check", { kind: "busy", command: "audit", isElsewhere: false });
  expect(one.project.state.failed).toMatchObject({ command: "check", outcome: { kind: "busy" } });
  expect(one.project.state.doing).toBeNull();
});

test("a check that fails is said at once, and leaves the next step to be asked for", async () => {
  const one = await looked("a");
  await one.changed();
  await one.end("check", done(null, 2));
  expect(one.project.state).toMatchObject({ doing: "next", failed: { command: "check" } });
  await one.end("next", done(next("unreadable")));
  expect(one.project.state).toMatchObject({ next: { kind: "unreadable" }, doing: null });
});

test("a folder that cannot be watched is checked all the same, and that is said and tried again", async () => {
  const one = await looked();
  one.refuse({ code: "not-watched", quoted: "the network path was not found" });
  one.says("lost");
  await settled();
  await one.end("check", done(found()));
  await one.end("next", done(next()));
  expect(one.project.state).toMatchObject({
    unwatched: "the network path was not found",
    doing: null,
  });
  one.refuse(null);
  one.project.look();
  await settled();
  expect(one.project.state.unwatched).toBeNull();
  await one.end("check", done(found()));
  await one.end("next", done(next()));
  expect(one.project.state).toMatchObject({ doing: null, old: FRESH });
});

test("whoever watches is told of each change", async () => {
  const one = await opened();
  let told = 0;
  const leave = one.project.subscribe(() => {
    told += 1;
  });
  await one.end("next", done(next()));
  expect(told).toBeGreaterThan(0);
  const before = told;
  leave();
  await one.end("check", done(found()));
  expect(told).toBe(before);
});

test("what was found before a build is old, and is looked at again", async () => {
  const one = await looked("a");
  one.project.built("c:\\papers\\one\\");
  expect(one.project.state).toMatchObject({ doing: "check", old: { next: true, check: true } });
  await settled();
  await one.end("check", done(found()));
  await one.end("next", done(next()));
  expect(one.project.state).toMatchObject({ doing: null, old: FRESH });
});

test("a build in another project, or after this one was left, changes nothing", async () => {
  const one = await looked("a");
  const { state } = one.project;
  one.project.built("C:/papers/two");
  expect(one.project.state).toBe(state);
  one.project.leave();
  one.project.built("C:/papers/one");
  expect(one.project.state.folder).toBeNull();
  expect(one.project.state.doing).toBeNull();
});

describe("a file of the project that the app saved", () => {
  const OLD = { next: true, check: true };

  test("makes what was found old at once, and is looked at when the folder says so", async () => {
    const one = await looked("a");
    const before = one.jobs.length;
    const over = one.project.saving("c:\\papers\\one\\");
    expect(one.project.state.old).toEqual(FRESH);
    over();
    expect(one.project.state).toMatchObject({ doing: null, old: OLD });
    await one.changed();
    expect(one.jobs).toHaveLength(before + 1);
    await one.end("check", done(found()));
    await one.end("next", done(next()));
    expect(one.project.state).toMatchObject({ doing: null, old: FRESH });
    expect(one.jobs).toHaveLength(before + 2);
  });

  test("makes a check old that began before it", async () => {
    const one = await looked("a");
    await one.changed();
    one.project.saving("C:/papers/one")();
    await one.end("check", done(found()));
    expect(one.project.state.old.check).toBe(true);
  });

  test("is looked at by itself where the folder is not watched", async () => {
    const one = await looked("a");
    one.says("lost");
    one.refuse("away");
    await settled();
    await one.end("check", done(found()));
    await one.end("next", done(next()));
    expect(one.project.state).toMatchObject({ doing: null, unwatched: "away", old: FRESH });
    one.project.saving("C:/papers/one")();
    expect(one.project.state).toMatchObject({ doing: "check", old: OLD });
    one.project.leave();
  });

  test("is looked at once where the folder has still to say that it is done changing", async () => {
    const one = await looked("a");
    const before = one.jobs.length;
    const over = one.project.saving("C:/papers/one");
    one.says("changing");
    over();
    expect(one.project.state).toMatchObject({ doing: null, old: OLD });
    one.says("still");
    await settled();
    await one.end("check", done(found()));
    await one.end("next", done(next()));
    expect(one.project.state).toMatchObject({ doing: null, old: FRESH });
    expect(one.jobs).toHaveLength(before + 2);
  });

  test("is looked at again where the folder had said so before the save was known to be over", async () => {
    const one = await looked("a");
    const over = one.project.saving("C:/papers/one");
    await one.changed();
    await one.end("check", done(found()));
    await one.end("next", done(next()));
    expect(one.project.state).toMatchObject({ doing: null, old: FRESH });
    over();
    expect(one.project.state).toMatchObject({ doing: "check", old: OLD });
  });

  test("changes nothing of another project, nor of one that was left meanwhile", async () => {
    const one = await looked("a");
    const { state } = one.project;
    one.project.saving("C:/papers/two")();
    expect(one.project.state).toBe(state);
    const over = one.project.saving("C:/papers/one");
    one.project.leave();
    over();
    expect(one.project.state).toMatchObject({ folder: null, old: FRESH });
  });
});

test("a folder that could not be watched is tried again by itself, and then read again", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  try {
    const passed = (time: number) => vi.advanceTimersByTimeAsync(time);
    const opening = opened();
    await passed(0);
    const one = await opening;
    // The share goes while the engine reads, and what it reads there is no project.
    one.refuse({ code: "not-watched", quoted: "the network path was not found" });
    one.jobs.at(-1)?.end(done(next("none")));
    await passed(0);
    expect(one.project.state.unwatched).toBe("the network path was not found");
    const before = one.jobs.length;
    await passed(RETRIED);
    expect(one.project.state.unwatched).toBe("the network path was not found");
    expect(one.jobs).toHaveLength(before);
    one.refuse(null);
    await passed(RETRIED);
    expect(one.project.state.unwatched).toBeNull();
    // What the folder holds now is read.
    expect(one.jobs.length).toBe(before + 1);
    // It is watched, and not tried again.
    const watched = one.watched.length;
    await passed(RETRIED * 3);
    expect(one.watched).toHaveLength(watched);
  } finally {
    vi.useRealTimers();
  }
});

test("a project that was left is not tried again", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  try {
    const opening = opened();
    await vi.advanceTimersByTimeAsync(0);
    const one = await opening;
    one.refuse("away");
    one.jobs.at(-1)?.end(done(next("none")));
    await vi.advanceTimersByTimeAsync(0);
    expect(one.project.state.unwatched).toBe("away");
    one.project.leave();
    one.refuse(null);
    const watched = one.watched.length;
    await vi.advanceTimersByTimeAsync(RETRIED * 2);
    expect(one.watched).toHaveLength(watched);
  } finally {
    vi.useRealTimers();
  }
});

describe("with an engine whose check also says what to do now", () => {
  const both = (kind = "project", ...keys: string[]) => ({ ...found(...keys), next: next(kind) });
  const joined = (folder?: string) => opened(folder, { joins: true });

  test("one run of it says both of a project that is opened", async () => {
    const one = await joined();
    expect(one.jobs[0]?.job).toEqual({
      command: "check",
      values: { json: true, next: true },
      folder: "C:/papers/one",
    });
    expect(one.project.state).toMatchObject({ doing: "check", next: null, report: null });
    await one.end("check", done(both("project", "a"), 1));
    expect(one.project.state).toMatchObject({
      ...{ doing: null, old: FRESH, failed: null },
      next: { kind: "project", actions: [{ title: "Name the study design" }] },
      report: { findings: [{ key: "a" }] },
    });
    expect(one.ran()).toEqual(["check"]);
  });

  test("a change is looked at in one run, and what was found is what was before", async () => {
    const one = await joined();
    await one.end("check", done(both("project", "a", "b"), 1));
    await one.changed();
    expect(one.project.state).toMatchObject({ doing: "check", old: { next: true, check: true } });
    await one.end("check", done(both("project", "b"), 1));
    expect(one.project.state).toMatchObject({ doing: null, old: FRESH });
    expect(one.project.state.before?.findings).toHaveLength(2);
    expect(one.ran()).toEqual(["check", "check"]);
  });

  test("a change during that run makes both old, and another run follows", async () => {
    const one = await joined();
    await one.changed();
    await one.end("check", done(both()));
    expect(one.project.state).toMatchObject({ doing: "check", old: { next: true, check: true } });
    await one.end("check", done(both()));
    expect(one.project.state).toMatchObject({ doing: null, old: FRESH });
    expect(one.ran()).toEqual(["check", "check"]);
  });

  test("a project above the folder named is watched whole, and read again", async () => {
    const one = await joined("C:/papers/one/manuscript");
    await one.end("check", done(both()));
    expect(one.watched.at(-1)).toMatchObject({ folder: "C:\\papers\\one", whole: true });
    await one.end("check", done(both()));
    expect(one.ran()).toEqual(["check", "check"]);
    expect(one.project.state).toMatchObject({ doing: null, old: FRESH });
  });

  test.each(["none", "authors-only", "unreadable"])(
    "of a folder that cannot be checked, %s, `next` says what it is, and no fault is said",
    async (kind) => {
      const one = await joined();
      const failures: unknown[] = [];
      one.project.subscribe(() => failures.push(one.project.state.failed));
      one.jobs[0]?.say({ kind: "output", stream: "stderr", text: "no paper.yaml found" });
      await one.end("check", done(null, 2));
      expect(one.project.state).toMatchObject({ doing: "next" });
      await one.end("next", done(next(kind)));
      expect(one.project.state.next?.kind).toBe(kind);
      expect(failures.every((each) => each === null)).toBe(true);
    },
  );

  test("a folder that is no project is asked what it is alone, until it becomes one", async () => {
    const one = await joined();
    await one.end("check", done(null, 2));
    await one.end("next", done(next("none")));
    // It is watched otherwise now, and so read again.
    await one.end("next", done(next("none")));
    expect(one.ran()).toEqual(["check", "next", "next"]);
    await one.changed();
    // It is not said to be checked.
    expect(one.project.state.doing).toBe("next");
    await one.end("next", done(next()));
    // All of it is watched now, and so it is read again.
    await one.end("check", done(both()));
    expect(one.ran().slice(3)).toEqual(["next", "check"]);
    expect(one.project.state).toMatchObject({
      ...{ doing: null, old: FRESH, failed: null },
      ...{ next: { kind: "project" }, report: { ok: true } },
    });
  });

  test.each(["authors-only", "unreadable"])(
    "one that may be a project soon, %s, is checked first at each look",
    async (kind) => {
      const one = await joined();
      await one.end("check", done(null, 2));
      await one.end("next", done(next(kind)));
      expect(one.project.state.doing).toBeNull();
      await one.changed();
      await one.end("check", done(both()));
      expect(one.ran()).toEqual(["check", "next", "check"]);
      expect(one.project.state).toMatchObject({ doing: null, next: { kind: "project" } });
    },
  );

  test("a project that can no longer be checked says why at once", async () => {
    const one = await joined();
    await one.end("check", done(both()));
    await one.changed();
    one.jobs.at(-1)?.say({ kind: "output", stream: "stderr", text: "out of memory" });
    await one.end("check", done(null, 1));
    expect(one.project.state).toMatchObject({
      doing: "next",
      failed: { command: "check", printed: "out of memory" },
    });
    await one.end("next", done(next()));
    one.jobs.at(-1)?.say({ kind: "output", stream: "stderr", text: "still out of memory" });
    await one.end("check", done(null, 1));
    expect(one.project.state).toMatchObject({
      doing: null,
      failed: { command: "check", printed: "still out of memory", outcome: { exit: 1 } },
      old: { next: false, check: true },
    });
  });

  test("a project whose one run fails is checked by itself, and its findings are shown", async () => {
    const one = await joined();
    await one.end("check", done(null, 1));
    await one.end("next", done(next()));
    expect(one.jobs.map((each) => each.job.values)).toEqual([
      { json: true, next: true },
      { json: true },
      { json: true },
    ]);
    await one.end("check", done(found("a"), 1));
    expect(one.project.state).toMatchObject({ doing: null, failed: null, old: FRESH });
    expect(one.project.state.report?.findings).toHaveLength(1);
  });

  test("where what to do now cannot be said, the findings are shown, and that fault", async () => {
    const one = await joined();
    await one.end("check", done(null, 1));
    one.jobs.at(-1)?.say({ kind: "output", stream: "stderr", text: "a fault" });
    await one.end("next", done(null, 1));
    await one.end("check", done(found("a"), 1));
    expect(one.ran()).toEqual(["check", "next", "check"]);
    expect(one.project.state).toMatchObject({
      ...{ doing: null, next: null },
      failed: { command: "next", printed: "a fault" },
    });
    expect(one.project.state.report?.findings).toHaveLength(1);
  });

  test("a project that is checked, though not read before, is followed where it is", async () => {
    const one = await joined("C:/papers/one/manuscript");
    // Twice, as it is watched from its own folder once that is known.
    for (const _ of [1, 2]) {
      await one.end("check", done(null, 2));
      await one.end("next", done(next("unreadable")));
    }
    expect(one.project.state).toMatchObject({ doing: null, isProject: false });
    const lost = vi.fn();
    one.project.subscribe(() => one.project.state.next || lost());
    await one.changed();
    await one.end("check", done(null, 1));
    await one.end("next", done(null, 1));
    await one.end("check", done(found("a"), 1));
    expect(one.project.state).toMatchObject({ doing: null, isProject: true });
    expect(one.project.state.report?.findings).toHaveLength(1);
    // What was said of it is kept: its folder is watched, and the recent projects hear of no leaving.
    expect(one.watched.at(-1)).toMatchObject({ folder: "C:\\papers\\one", whole: true });
    expect(lost).not.toHaveBeenCalled();
    one.project.built("C:/papers/one");
    expect(one.project.state.doing).toBe("check");
  });

  test("a run the engine did not make, or did not end, is not made again by itself", async () => {
    const one = await joined();
    await one.end("check", { kind: "late" });
    await one.end("next", done(next()));
    expect(one.ran()).toEqual(["check", "next"]);
    expect(one.project.state).toMatchObject({
      doing: null,
      failed: { command: "check", outcome: { kind: "late" } },
    });
  });

  test("where neither can be made, the fault of `next` is said", async () => {
    const one = await joined();
    const refused: Outcome = { kind: "refused", said: "no such folder" };
    await one.end("check", refused);
    await one.end("next", refused);
    expect(one.project.state).toMatchObject({
      ...{ doing: null, next: null },
      failed: { command: "next", outcome: refused },
    });
  });

  test("findings with no word on what to do now are asked for the two ways", async () => {
    const one = await joined();
    await one.end("check", done(found("a"), 1));
    expect(one.project.state.report?.findings).toHaveLength(1);
    await one.end("next", done(next()));
    expect(one.project.state).toMatchObject({ doing: null, failed: null, old: FRESH });
  });

  test("one that gave way to a command of the person's is made again, whole", async () => {
    const one = await joined();
    await one.end("check", { kind: "stopped" });
    await one.end("check", done(both()));
    expect(one.ran()).toEqual(["check", "check"]);
    expect(one.project.state).toMatchObject({ doing: null, old: FRESH, failed: null });
  });
});

test("a folder is of the open project where it is the one that was opened, the project's own, or in that", () => {
  const folder = "C:/papers/one/manuscript";
  const open = { ...CLOSED, folder };
  expect(rootOf(CLOSED, folder)).toBeNull();
  // What its own folder is can be unknown yet.
  expect(rootOf(open, folder)).toBe(folder);
  expect(rootOf(open, "C:/papers/one")).toBeNull();
  const known = { ...open, next: { root: "C:/papers/one" } as never };
  for (const one of [folder, "c:\\papers\\one", "C:/papers/one/review"]) {
    expect(rootOf(known, one)).toBe("C:/papers/one");
  }
  expect(rootOf(known, "C:/papers/two")).toBeNull();
});
