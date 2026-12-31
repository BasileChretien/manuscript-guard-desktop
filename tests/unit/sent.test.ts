import { expect, test } from "vitest";
import type { Command } from "../../src/engine/capabilities.ts";
import type { Job, JobEvent, Outcome } from "../../src/engine/client.ts";
import { type Act, Sent } from "../../src/respond/sent.ts";
import type { Told } from "../../src/respond/told.ts";
import { CAPABLE, ROOT, round, said } from "../support/respond.ts";

const RESPOND = CAPABLE.commands.find((one) => one.name === "respond") as Command;
const FIRST: Act = { kind: "open", sent: null };

function made() {
  const jobs: { job: Job; say: (event: JobEvent) => void; end: (how: Outcome) => void }[] = [];
  const heard: string[] = [];
  const taken: Told[] = [];
  const sent = new Sent(
    {
      run: (job, say) => {
        const { promise: ended, resolve } = Promise.withResolvers<Outcome>();
        jobs.push({ job, say, end: resolve });
        return { ended, stop: () => resolve({ kind: "stopped" }) };
      },
    },
    {
      saving: (root) => {
        heard.push(`saving in ${root}`);
        return () => heard.push("saved");
      },
      take: (root, told) => {
        heard.push(`taken of ${root}`);
        taken.push(told);
      },
      look: () => heard.push("read again"),
    },
  );
  return { jobs, heard, taken, sent };
}
const done = (json: unknown, exit = 0): Outcome => ({ kind: "done", exit, line: [], json });

test.each<[string, Act, object]>([
  ["from the project as it is", FIRST, { open: true }],
  ["from a folder", { kind: "open", sent: "D:\\sent" }, { open: true, sent: ["D:\\sent"] }],
  // Alone, the folder opens no round.
  ["to one that is there", { kind: "give", round: 1, sent: "D:\\sent" }, { sent: ["D:\\sent"] }],
  // The engine then writes no letter that is not ready, and leaves none that was there.
  [
    "a letter to send",
    { kind: "letter", draft: false, copy: null },
    { word: true, submission: true },
  ],
  ["a draft of the letter", { kind: "letter", draft: true, copy: null }, { word: true }],
])("what is asked of the engine: %s", async (_, act, values) => {
  const { jobs, sent } = made();
  void sent.start(RESPOND, ROOT, act);
  expect(jobs.map(({ job }) => job)).toEqual([
    { command: "respond", folder: ROOT, values: { json: true, ...values } },
  ]);
  expect(sent.act).toEqual(act);
});

test("the rounds are those the engine gives back, once the files are said to be saved", async () => {
  const { jobs, heard, taken, sent } = made();
  const ended = sent.start(RESPOND, ROOT, FIRST);
  expect(heard).toEqual([`saving in ${ROOT}`]);
  jobs[0]?.end(done(said([round(1), round(2)])));
  expect(await ended).toBe(true);
  expect(heard).toEqual([`saving in ${ROOT}`, "saved", `taken of ${ROOT}`]);
  expect(taken[0]?.rounds.map((one) => one.round)).toEqual([1, 2]);
});

test("a second press while the first is at work opens no second round", async () => {
  const { jobs, sent } = made();
  void sent.start(RESPOND, ROOT, FIRST);
  expect(await sent.start(RESPOND, ROOT, { kind: "give", round: 1, sent: "D:\\sent" })).toBe(false);
  expect(jobs).toHaveLength(1);
  // What is said of the one that goes on is still said of it.
  expect(sent.act).toEqual(FIRST);
});

test.each<[string, Outcome, string]>([
  ["the engine refuses", done(said([]), 1), `taken of ${ROOT}`],
  ["it was stopped before it had begun", { kind: "stopped", isUnbegun: true }, "read again"],
])("where %s, nothing was written, and no file is said to have changed", async (_, how, then) => {
  const { jobs, heard, sent } = made();
  const ended = sent.start(RESPOND, ROOT, FIRST);
  jobs[0]?.end(how);
  expect(await ended).toBe(false);
  expect(heard).toEqual([`saving in ${ROOT}`, then]);
});

test.each<Outcome>([
  ...[{ kind: "stopped" } as const, { kind: "late" } as const, { kind: "lost" } as const],
  // It says that it did it, and not how the rounds are now.
  done("no round"),
  // It stopped on an error of its own, which can be after it wrote the round.
  ...[done(null, 2), done("no round", 1)],
])("where it cannot be known what was written, the rounds are read again: %o", async (how) => {
  const { jobs, heard, sent } = made();
  const ended = sent.start(RESPOND, ROOT, FIRST);
  jobs[0]?.end(how);
  await ended;
  expect(heard).toEqual([`saving in ${ROOT}`, "saved", "read again"]);
});

test("what is for a program to read is not among what it printed", async () => {
  const { jobs, sent } = made();
  const ended = sent.start(RESPOND, ROOT, FIRST);
  jobs[0]?.say({ kind: "output", stream: "stderr", text: "opened revision/round-1.yaml\n" });
  jobs[0]?.say({ kind: "output", stream: "stdout", text: '{"schema": "a"}' });
  jobs[0]?.end(done(said()));
  await ended;
  expect(sent.desk.of(RESPOND).run?.printed).toBe("opened revision/round-1.yaml\n");
});

test("a letter writes nothing in the project's files, and the rounds are as they were", async () => {
  const { jobs, heard, sent } = made();
  const ended = sent.start(RESPOND, ROOT, { kind: "letter", draft: false, copy: null });
  jobs[0]?.end(done(said([round()], { complete: true })));
  expect(await ended).toBe(true);
  expect(heard).toEqual([]);
});

test("how a round was opened can be forgotten, and a letter that was made stays to be opened", async () => {
  const { jobs, sent } = made();
  const opened = sent.start(RESPOND, ROOT, FIRST);
  jobs[0]?.end(done(said()));
  await opened;
  sent.forget(RESPOND);
  expect(sent.desk.of(RESPOND).run).toBeNull();
  const written = sent.start(RESPOND, ROOT, { kind: "letter", draft: true, copy: null });
  jobs[1]?.end(done(said()));
  await written;
  sent.forget(RESPOND);
  expect(sent.desk.of(RESPOND).run?.kind).toBe("ended");
});
