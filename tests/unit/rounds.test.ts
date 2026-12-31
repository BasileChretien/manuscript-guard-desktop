import { expect, test } from "vitest";
import type { Command } from "../../src/engine/capabilities.ts";
import type { Job, JobEvent, Outcome } from "../../src/engine/client.ts";
import { CLOSED, Project, type ProjectState, type Said } from "../../src/project/project.ts";
import { Turns } from "../../src/project/turns.ts";
import { Rounds } from "../../src/respond/rounds.ts";
import { readRounds, type Told } from "../../src/respond/told.ts";
import { noLetters } from "../support/letters.ts";
import { CAPABLE, round, said } from "../support/respond.ts";

const ROOT = "C:\\papers\\論文";
const settled = () => new Promise((resolve) => setTimeout(resolve));
const done = (json: unknown, exit = 0): Outcome => ({ kind: "done", exit, line: [], json });
const FRESH = { next: false, check: false };
const OLD = { next: true, check: true };

/** An engine whose jobs begin and end as the test makes them. */
function engine() {
  const jobs: {
    job: Job;
    say: (event: JobEvent) => void;
    begin: () => void;
    end: (how: Outcome) => Promise<void>;
    stopped: boolean;
  }[] = [];
  return {
    jobs,
    run: () => expect.unreachable("nothing here is asked for by the person"),
    own: (job: Job, say: (event: JobEvent) => void, begin: () => void) => {
      const { promise: ended, resolve } = Promise.withResolvers<Outcome>();
      const one = {
        ...{ job, say, begin, stopped: false },
        end: async (how: Outcome) => {
          resolve(how);
          await settled();
        },
      };
      jobs.push(one);
      const stop = () => {
        one.stopped = true;
        resolve({ kind: "stopped" });
      };
      return { ended, stop };
    },
  };
}

/** A project that says what the test makes it say. */
function project() {
  let state: ProjectState = { ...CLOSED, folder: ROOT, old: FRESH };
  const watchers = new Set<() => void>();
  return {
    get state() {
      return state;
    },
    saving: () => () => {},
    subscribe: (watcher: () => void) => {
      watchers.add(watcher);
      return () => watchers.delete(watcher);
    },
    become: (change: Partial<ProjectState>) => {
      state = { ...state, ...change };
      for (const watcher of watchers) watcher();
    },
  };
}

function followed() {
  const { jobs, own, run } = engine();
  const of = project();
  const rounds = new Rounds({ own, run }, noLetters());
  const unfollow = rounds.follow(of);
  return { jobs, of, rounds, unfollow };
}

/** The rounds, read once. */
async function read() {
  const one = followed();
  one.rounds.enter(ROOT);
  one.jobs[0]?.begin();
  await one.jobs[0]?.end(done(said()));
  return one;
}

test("the rounds are read when the person comes to their page, and nothing is written", async () => {
  const { jobs, of, rounds } = followed();
  of.become({ changing: true, old: OLD });
  of.become({ changing: false });
  expect(jobs).toEqual([]);
  rounds.enter(ROOT);
  expect(jobs.map(({ job }) => job)).toEqual([
    { command: "respond", values: { json: true }, folder: ROOT },
  ]);
  expect(rounds.state).toMatchObject({ doing: true, waiting: true, told: null });
  jobs[0]?.begin();
  expect(rounds.state).toMatchObject({ doing: true, waiting: false });
  // It ends with exit status 1 where there is no round, or something found fails.
  await jobs[0]?.end(done(said([round(), round(2)]), 1));
  expect(rounds.state).toMatchObject({ doing: false, old: false, failed: null });
  expect(rounds.state.told?.rounds.map((one) => one.round)).toEqual([1, 2]);
  expect(jobs).toHaveLength(1);
});

test("once a file has changed they are old, and are read again when the files are still", async () => {
  const { jobs, of, rounds } = await read();
  of.become({ changing: true, old: { ...OLD } });
  expect(rounds.state).toMatchObject({ old: true, doing: false });
  of.become({ changing: false, old: { ...OLD } });
  expect(jobs).toHaveLength(2);
  expect(rounds.state).toMatchObject({ old: true, doing: true });
  jobs[1]?.begin();
  await jobs[1]?.end(done(said([])));
  expect(rounds.state).toMatchObject({ old: false, told: { rounds: [] } });
  // What the app then finds in the project is no change.
  of.become({ doing: "check" });
  of.become({ doing: null, old: FRESH });
  expect(jobs).toHaveLength(2);
});

test("a change made before the engine has begun is in what it reads", async () => {
  const { jobs, of, rounds } = await read();
  rounds.look();
  of.become({ old: { ...OLD } });
  jobs[1]?.begin();
  await jobs[1]?.end(done(said()));
  expect(jobs).toHaveLength(2);
  expect(rounds.state).toMatchObject({ old: false, doing: false });
});

test("a change made while they are read has them read once more", async () => {
  const { jobs, of, rounds } = await read();
  rounds.look();
  jobs[1]?.begin();
  of.become({ old: { ...OLD } });
  expect(jobs).toHaveLength(2);
  await jobs[1]?.end(done(said()));
  expect(jobs).toHaveLength(3);
  expect(rounds.state).toMatchObject({ old: true, doing: true });
  jobs[2]?.begin();
  await jobs[2]?.end(done(said()));
  expect(rounds.state).toMatchObject({ old: false, doing: false });
  expect(jobs).toHaveLength(3);
});

test("while the app looks at the project they ask for their turn, and say that they wait", async () => {
  const { jobs, of, rounds } = await read();
  of.become({ doing: "check" });
  of.become({ changing: true, old: { ...OLD } });
  expect(jobs).toHaveLength(1);
  of.become({ changing: false });
  expect(jobs).toHaveLength(2);
  expect(rounds.state).toMatchObject({ old: true, doing: true, waiting: true });
});

test("what the app finds in the project is no change, though it is old when it is found", async () => {
  const { jobs, of, rounds } = await read();
  of.become({ doing: "check", old: { ...OLD } });
  jobs[1]?.begin();
  const report = { ok: true } as unknown as ProjectState["report"];
  of.become({ report, old: { ...OLD } });
  of.become({ next: { kind: "project" } as unknown as ProjectState["next"], old: { ...OLD } });
  await jobs[1]?.end(done(said()));
  expect(rounds.state).toMatchObject({ old: false, doing: false });
  expect(jobs).toHaveLength(2);
});

test("a reading that gave way to a command of the person's is begun again", async () => {
  const { jobs, rounds } = await read();
  rounds.look();
  rounds.look();
  expect(jobs).toHaveLength(2);
  jobs[1]?.begin();
  await jobs[1]?.end({ kind: "stopped" });
  expect(jobs).toHaveLength(3);
  // It has not begun again: it waits for that command.
  expect(rounds.state).toMatchObject({ doing: true, waiting: true });
  jobs[2]?.begin();
  expect(rounds.state).toMatchObject({ doing: true, waiting: false });
  await jobs[2]?.end(done(said([])));
  expect(rounds.state).toMatchObject({ doing: false, failed: null, told: { rounds: [] } });
});

test("a reading that waits for an agent's tool says so, and holds what that wrote", async () => {
  const { jobs, of, rounds } = await read();
  rounds.look();
  jobs[1]?.begin();
  jobs[1]?.say({ kind: "waiting", command: "bind" });
  expect(rounds.state).toMatchObject({ doing: true, waiting: true });
  of.become({ changing: true, old: OLD });
  of.become({ changing: false });
  jobs[1]?.begin();
  expect(rounds.state).toMatchObject({ doing: true, waiting: false });
  await jobs[1]?.end(done(said()));
  expect(rounds.state).toMatchObject({ doing: false, old: false });
  expect(jobs).toHaveLength(2);
});

test("what could not be read is said, beside what was read before", async () => {
  const { jobs, of, rounds } = await read();
  rounds.look();
  jobs[1]?.begin();
  jobs[1]?.say({ kind: "output", stream: "stderr", text: "round-1.yaml is held" });
  jobs[1]?.say({ kind: "output", stream: "stdout", text: "no" });
  await jobs[1]?.end(done(null, 2));
  const { failed, told, old } = rounds.state;
  expect(failed).toEqual({ outcome: done(null, 2), printed: "round-1.yaml is held" });
  expect(told?.rounds).toHaveLength(1);
  expect(old).toBe(false);
  // Not again and again: once something has changed.
  expect(jobs).toHaveLength(2);
  of.become({ old: { ...OLD } });
  expect(jobs).toHaveLength(3);
  expect(rounds.state.failed).toBeNull();
  // One that ended before it began is not asked for without end.
  await jobs[2]?.end({ kind: "lost" });
  expect(jobs).toHaveLength(3);
  expect(rounds.state).toMatchObject({
    failed: { outcome: { kind: "lost" }, printed: "" },
    old: true,
  });
});

test("a page that was left asks for nothing more, and hears nothing of what it had asked", async () => {
  const { jobs, of, rounds } = await read();
  rounds.look();
  rounds.leave();
  expect(jobs[1]?.stopped).toBe(true);
  jobs[1]?.begin();
  await settled();
  expect(rounds.state).toMatchObject({ doing: false, waiting: false });
  of.become({ old: { ...OLD } });
  rounds.look();
  expect(jobs).toHaveLength(2);
  // What was told is there at once for who comes back, said to be old, while it is read again.
  rounds.enter(ROOT);
  expect(rounds.state).toMatchObject({ doing: true, old: true, told: { rounds: [{ round: 1 }] } });
  expect(jobs).toHaveLength(3);
});

test("what was told of one project is not told of the next", async () => {
  const { jobs, of, rounds, unfollow } = await read();
  rounds.look();
  of.become({ ...CLOSED });
  expect(rounds.state).toMatchObject({ told: null, doing: false, old: false });
  expect(jobs[1]?.stopped).toBe(true);
  of.become({ folder: "C:\\papers\\two" });
  await settled();
  expect(jobs).toHaveLength(2);
  rounds.enter("C:\\papers\\two");
  expect(jobs[2]?.job.folder).toBe("C:\\papers\\two");
  unfollow();
  of.become({ ...CLOSED });
  expect(rounds.state.doing).toBe(true);
});

/** What the engine says once it has opened a second round. */
const TWO = readRounds(said([round(), round(2)])) as Told;

test("the rounds that a command gives back are the newest, and are not read once more", async () => {
  const { jobs, of, rounds } = await read();
  // The files changed, and the app is looking at the project.
  of.become({ doing: "check", old: { ...OLD } });
  expect(rounds.state).toMatchObject({ old: true, doing: true, waiting: true });
  rounds.take(ROOT, TWO);
  // The reading that waited for its turn is not wanted any more.
  expect(jobs[1]?.stopped).toBe(true);
  await settled();
  const now = { told: TWO, old: false, failed: null, doing: false, waiting: false };
  expect(rounds.state).toMatchObject(now);
  of.become({ doing: null });
  expect(jobs).toHaveLength(2);
  // A file that changes after that is another matter.
  of.become({ old: { ...OLD } });
  expect(jobs).toHaveLength(3);
});

test("the rounds that the page had written are given back, and are not read for that", async () => {
  const { jobs, own } = engine();
  const of = project();
  let ends = (_: Outcome) => {};
  const run = () => {
    const { promise: ended, resolve } = Promise.withResolvers<Outcome>();
    ends = resolve;
    return { ended, stop: () => {} };
  };
  const rounds = new Rounds({ own, run }, noLetters());
  // What is saved from the app is old at once, and the folder is not looked at before it says so.
  rounds.follow(Object.assign(of, { saving: () => () => of.become({ old: { ...OLD } }) }));
  rounds.enter(ROOT);
  jobs[0]?.begin();
  await jobs[0]?.end(done(said()));
  const respond = CAPABLE.commands.find(({ name }) => name === "respond") as Command;
  const asked = rounds.sent.start(respond, ROOT, { kind: "open", sent: null });
  ends(done(said([round(1), round(2)])));
  expect(await asked).toBe(true);
  expect(rounds.state).toMatchObject({ told: TWO, old: false, doing: false });
  expect(jobs).toHaveLength(1);
  // Where it is not known what was written they are read, and once.
  const again = rounds.sent.start(respond, ROOT, { kind: "open", sent: null });
  ends({ kind: "late" });
  expect(await again).toBe(false);
  expect(jobs).toHaveLength(2);
});

test("what could not be read before is no longer said once a command gives the rounds", async () => {
  const { jobs, rounds } = await read();
  rounds.look();
  await jobs[1]?.end(done(null, 2));
  expect(rounds.state.failed).not.toBeNull();
  rounds.take(ROOT, TWO);
  expect(rounds.state).toMatchObject({ told: TWO, failed: null });
});

test("the rounds of a project that was left while a command ran are not those of another", async () => {
  const other = "C:\\papers\\two";
  const { of, rounds } = await read();
  of.become({ folder: other });
  rounds.enter(other);
  rounds.take(ROOT, TWO);
  expect(rounds.state.told).toBeNull();
  // Nor where the person has not yet come to the page of the other.
  rounds.leave();
  rounds.take(ROOT, TWO);
  rounds.enter(other);
  expect(rounds.state.told).toBeNull();
});

test("a round that was opened while the person was away is there when they come back", async () => {
  const { rounds } = await read();
  rounds.leave();
  rounds.take(ROOT, TWO);
  rounds.enter(ROOT);
  expect(rounds.state.told).toEqual(TWO);
});

/** The app at a project whose rounds are on the screen, with its own turns. */
async function atWork() {
  const { jobs, own } = engine();
  const turns = new Turns({ run: (job, on) => own(job, on, () => {}) });
  let says: (said: Said) => void = () => {};
  const watcher = {
    watch: async (_: string, __: boolean, hear: (said: Said) => void) => {
      says = hear;
    },
    leave: async () => {},
  };
  const of = new Project(turns, watcher);
  const rounds = new Rounds(turns, noLetters());
  rounds.follow(of);
  of.open(ROOT);
  await settled();
  const stage = { current: "design", description: null };
  const next = { root: ROOT, project: { kind: "project", error: null }, stage };
  const ends = {
    next: done({ schema: "manuscript-guard/next/2", ...next, notes: [], actions: [] }),
    check: done({ ok: true, findings: [] }),
    respond: done(said()),
  };
  /** Ends the job that runs, which is of this command. */
  const end = async (command: keyof typeof ends) => {
    const last = jobs.at(-1);
    expect(last?.job.command).toBe(command);
    await last?.end(ends[command]);
  };
  await end("next");
  await end("check");
  rounds.enter(ROOT);
  await end("respond");
  const change = async () => {
    says("changing");
    says("still");
    await settled();
  };
  return { jobs, rounds, end, change, asked: () => jobs.slice(3).map(({ job }) => job.command) };
}

test("what is on the screen is read before the app looks at the project, which waits for it", async () => {
  const { end, change, asked } = await atWork();
  await change();
  expect(asked()).toEqual(["respond"]);
  await end("respond");
  expect(asked()).toEqual(["respond", "check"]);
});

test("a change while the app checks the paper has them read before the next check, and once", async () => {
  const { rounds, end, change, asked } = await atWork();
  await change();
  await end("respond");
  await change();
  expect(asked()).toEqual(["respond", "check"]);
  expect(rounds.state).toMatchObject({ old: true, doing: true, waiting: true });
  await end("check");
  expect(asked()).toEqual(["respond", "check", "respond"]);
  await end("respond");
  expect(rounds.state).toMatchObject({ old: false, doing: false });
  for (const command of ["next", "check", "next"] as const) await end(command);
  expect(rounds.state).toMatchObject({ old: false, doing: false });
  expect(asked()).toEqual(["respond", "check", "respond", "next", "check", "next"]);
});
