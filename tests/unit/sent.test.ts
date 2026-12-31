import { expect, test } from "vitest";
import type { Command } from "../../src/engine/capabilities.ts";
import type { Job, JobEvent, Outcome } from "../../src/engine/client.ts";
import { type Act, type Change, Sent, wentHow } from "../../src/respond/sent.ts";
import { keyOf, type Told } from "../../src/respond/told.ts";
import { CAPABLE, ROOT, round, said } from "../support/respond.ts";

const RESPOND = CAPABLE.commands.find((one) => one.name === "respond") as Command;
const FIRST: Act = { kind: "open", sent: null };
const DIGEST = "0".repeat(64);
/** What is done to point 1.3 of the first round. */
const doing = (change: Change): Act => ({
  ...{ kind: "point", at: { round: 1, key: keyOf("reviewer-1", "1.3"), id: "1.3" } },
  ...{ reviewer: "reviewer-1", digest: DIGEST, change },
});
const ITS = { point: "1.3", reviewer: "reviewer-1", round: 1, digest: DIGEST };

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
  // What the person did not change is not named. The engine takes out what is given as empty.
  [
    "the words of a point",
    doing({ kind: "words", words: { answer: "-- We did. ", why: "" } }),
    { ...ITS, response: "-- We did. ", rebutted: "" },
  ],
  [
    "a comment put right, less half a character",
    doing({ kind: "words", words: { comment: "How \ud83d old?" } }),
    { ...ITS, comment: "How \ufffd old?" },
  ],
  ["another point", doing({ kind: "add", comment: "How old?" }), { ...ITS, comment: "How old?" }],
  [
    "words of the text",
    doing({ kind: "reads", words: "We counted.", file: "manuscript/main.md", line: 3 }),
    { ...ITS, reads: "We counted.", at: "manuscript/main.md:3" },
  ],
  ["a change claimed no more", doing({ kind: "without", place: 2 }), { ...ITS, without: [2] }],
  ["a point taken out", doing({ kind: "remove" }), { ...ITS, remove: true }],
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

test("a point that the engine refuses in a sentence was not written, and is said to be so", async () => {
  const { jobs, heard, sent } = made();
  const ended = sent.start(RESPOND, ROOT, doing({ kind: "remove" }));
  jobs[0]?.end(done(null, 2));
  expect(await ended).toBe(false);
  expect(heard).toEqual([`saving in ${ROOT}`, "read again"]);
  const { run } = sent.desk.of(RESPOND);
  expect(run && wentHow(run)).toBe("not");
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
