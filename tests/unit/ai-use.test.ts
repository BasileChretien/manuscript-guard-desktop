// How AI was used in a paper: read from the engine, followed as the files change, and declared.

import { expect, test } from "vitest";
import { AiUses, type UseOfAi } from "../../src/ai-use/ai-use.ts";
import { answered, askedOf, begun } from "../../src/ai-use/declaring.ts";
import type { AiUse } from "../../src/ai-use/told.ts";
import {
  ALL_SAID,
  DECLARED,
  done,
  engine,
  NOTHING_SAID,
  project,
  ROOT,
  says,
  settled,
} from "../support/ai-use.ts";

const READS = { command: "review", values: { ai_use: true, json: true }, folder: ROOT };

/** The page of a paper, once the engine has said `told`. */
async function read(told: AiUse = NOTHING_SAID) {
  const one = engine();
  const open = project();
  const use = new AiUses(one.turns).of(ROOT);
  const leave = use.enter(open);
  await one.ends(says(told));
  return { ...one, open, use, leave };
}
/** A no, as the first author gives it. */
const no = (told: AiUse) => {
  const asked = askedOf({ ...answered(begun(told), false), by: "Ada Example" }, told);
  if (!asked) throw new Error("something is missing in it");
  return asked;
};
const NONE = { ...DECLARED, uses: [] };
const SAID_NONE: AiUse = { ...ALL_SAID, declaration: NONE, fingerprint: "c".repeat(64) };
const draft = (use: UseOfAi) => use.state.draft;

test("it is the same for a folder however that is written, and another for another", () => {
  const all = new AiUses(engine().turns);
  expect(all.of("c:\\papers\\論文\\")).toBe(all.of(ROOT));
  expect(all.of("C:/papers/two")).not.toBe(all.of(ROOT));
});

test("it is read as the person comes, and nothing else is run", async () => {
  const { jobs, use } = await read();
  expect(jobs.map(({ job, own }) => [job, own])).toEqual([[READS, false]]);
  expect(use.state).toMatchObject({ told: NOTHING_SAID, failed: null, doing: null, draft: null });
});

test("what is no such document, or came with an error, is not taken for one", async () => {
  for (const how of [done({ schema: "manuscript-guard/ai-use/2" }), done({}, 2), done(null)]) {
    const { ends, use } = await read();
    void use.look();
    await ends(how, "manuscript-guard: authors.yaml: bad\n");
    expect(use.state.failed).toEqual({
      outcome: how,
      said: "manuscript-guard: authors.yaml: bad\n",
    });
    // What was read before stays, and is said to be old.
    expect(use.state.told).toMatchObject(NOTHING_SAID);
  }
});

test("it is read again when a file changes, once they are still, and as the app's own", async () => {
  const { jobs, ends, open, use } = await read();
  await open.becomes({ changing: true, changes: 1 });
  expect(jobs).toHaveLength(1);
  await open.becomes({ changing: false });
  await open.becomes({ doing: "check" });
  expect(jobs.map((one) => one.own)).toEqual([false, true]);
  // Nobody asked, so the page does not say that it reads.
  expect(use.state.doing).toBeNull();
  await ends(says(ALL_SAID));
  expect(use.state.told).toMatchObject(ALL_SAID);
});

test("a change while it is read is followed by one more reading, not by one for each", async () => {
  const { jobs, ends, open } = await read();
  await open.becomes({ changes: 1 });
  await open.becomes({ changes: 2 });
  await open.becomes({ changes: 3 });
  expect(jobs).toHaveLength(2);
  await ends(says(ALL_SAID));
  expect(jobs).toHaveLength(3);
  await ends(says(ALL_SAID));
  expect(jobs).toHaveLength(3);
});

test("one that gave way to what the person runs is read again after it", async () => {
  const { jobs, ends, open, use } = await read();
  await open.becomes({ changes: 1 });
  await ends({ kind: "stopped" });
  expect(jobs.map((one) => one.own)).toEqual([false, true, true]);
  expect(use.state.failed).toBeNull();
  await ends(says(ALL_SAID));
  expect(use.state.told).toMatchObject(ALL_SAID);
});

test("it follows no file once the person has left, and is read again as they come back", async () => {
  const { jobs, ends, open, use, leave } = await read();
  leave();
  expect(open.watched).toBe(0);
  await open.becomes({ changes: 1 });
  expect(jobs).toHaveLength(1);
  use.enter(open);
  expect(jobs).toHaveLength(2);
  await ends(says(ALL_SAID));
  expect(use.state.told).toMatchObject(ALL_SAID);
});

test("what is filled in stays while the person is elsewhere, and while it is read again", async () => {
  const { ends, open, use, leave } = await read();
  use.fill(answered(begun(NOTHING_SAID), true));
  const filled = draft(use);
  leave();
  use.enter(open);
  await ends(says(ALL_SAID));
  expect(draft(use)).toBe(filled);
});

test("a declaration is run as it was asked, and what it made is then read", async () => {
  const { jobs, ends, use } = await read();
  use.fill({ ...answered(begun(NOTHING_SAID), false), by: "Ada Example" });
  const asked = no(NOTHING_SAID);
  void use.declare(asked);
  expect(use.state.doing).toBe("declaring");
  expect(jobs.at(-1)).toMatchObject({
    job: { command: "declare", values: asked.values, folder: ROOT },
    own: false,
  });
  await ends(done());
  expect(jobs.at(-1)?.job).toEqual(READS);
  await ends(says(SAID_NONE));
  expect(use.state).toMatchObject({
    told: SAID_NONE,
    doing: null,
    draft: null,
    last: { kind: "declared" },
  });
});

test("what is filled in after the yes is no part of it, and stays", async () => {
  const { ends, use } = await read();
  use.fill({ ...answered(begun(NOTHING_SAID), false), by: "Ada Example" });
  void use.declare(no(NOTHING_SAID));
  use.fill(answered(begun(NOTHING_SAID), true));
  const since = draft(use);
  // Nor is the declaration left as it was, now that another is being written.
  use.keep();
  await ends(done());
  await ends(says(SAID_NONE));
  expect(use.state).toMatchObject({ doing: null, last: { kind: "declared" } });
  expect(draft(use)).toBe(since);
});

test("what was said of the last declaration goes once the paper says another, and no sooner", async () => {
  for (const how of [done(), done(null, 2)]) {
    const { ends, open, use } = await read();
    void use.declare(no(NOTHING_SAID));
    await ends(how);
    await ends(says(SAID_NONE));
    const { last } = use.state;
    expect(last).not.toBeNull();
    await open.becomes({ changes: 1 });
    await ends(says(SAID_NONE));
    void use.look();
    await ends(done(null, 2));
    expect(use.state.last).toBe(last);
    await open.becomes({ changes: 2 });
    await ends(says(NOTHING_SAID));
    expect(use.state.last).toBeNull();
    // The same where the person looked again.
    void use.declare(no(NOTHING_SAID));
    await ends(how);
    await ends(says(SAID_NONE));
    void use.look();
    await ends(says(NOTHING_SAID));
    expect(use.state.last).toBeNull();
  }
});

test("nothing is run beside a declaration that runs", async () => {
  const { jobs, use } = await read();
  void use.declare(no(NOTHING_SAID));
  void use.declare(no(NOTHING_SAID));
  void use.look();
  await settled();
  expect(jobs).toHaveLength(2);
});

test("one the engine refuses keeps what was filled in, with the engine's reason", async () => {
  const { ends, use } = await read();
  use.fill(begun(NOTHING_SAID));
  void use.declare(no(NOTHING_SAID));
  await ends(done(null, 2), "manuscript-guard: --as names nobody\n");
  await ends(says(NOTHING_SAID));
  expect(draft(use)).not.toBeNull();
  expect(use.state.last).toEqual({
    kind: "refused",
    why: "engine",
    outcome: done(null, 2),
    said: "manuscript-guard: --as names nobody\n",
  });
});

test("one refused since the paper is another by then says that, and shows it as it is", async () => {
  const { ends, use } = await read();
  use.fill(begun(NOTHING_SAID));
  void use.declare(no(NOTHING_SAID));
  await ends(done(null, 2), "manuscript-guard: what the records show has changed\n");
  await ends(says(ALL_SAID));
  expect(use.state).toMatchObject({ told: ALL_SAID, last: { kind: "refused", why: "changed" } });
  expect(draft(use)).not.toBeNull();
});

test("one with no answer is written where the file has it, not where it has not, and else not known", async () => {
  for (const [after, last] of [
    [says(SAID_NONE), { kind: "declared" }],
    [says(NOTHING_SAID), { kind: "refused", why: "engine" }],
    [done(null, 2), { kind: "refused", why: "not-known" }],
  ] as const) {
    const { ends, use } = await read();
    void use.declare(no(NOTHING_SAID));
    await ends({ kind: "late" });
    await ends(after);
    expect(use.state.last).toMatchObject(last);
  }
});

test("one that another command kept from running was not written, whatever can be read since", async () => {
  const { ends, use } = await read();
  void use.declare(no(NOTHING_SAID));
  await ends({ kind: "busy", command: "build", isElsewhere: false });
  await ends({ kind: "busy", command: "build", isElsewhere: false });
  expect(use.state.last).toMatchObject({ kind: "refused", why: "engine" });
});

test("a declaration that waits for an agent's tool says for which, and what is run next does not", async () => {
  const { ends, jobs, use } = await read();
  void use.declare(no(NOTHING_SAID));
  jobs.at(-1)?.say({ kind: "waiting", command: "bind" });
  expect(use.state).toMatchObject({ doing: "declaring", waitsFor: "bind" });
  await ends(done());
  // The declaration is in the file by now. What waits is the reading after it.
  jobs.at(-1)?.say({ kind: "waiting", command: "build" });
  expect(use.state).toMatchObject({ doing: "answered", waitsFor: "build" });
  await ends(says(SAID_NONE));
  expect(use.state).toMatchObject({ doing: null, waitsFor: null });
});

test("what was said of the last declaration goes with the next thing the person does", async () => {
  const { ends, use } = await read(SAID_NONE);
  void use.declare(no(SAID_NONE));
  await ends(done());
  await ends(says(SAID_NONE));
  expect(use.state.last).not.toBeNull();
  use.fill(begun(SAID_NONE));
  expect(use.state.last).toBeNull();
  use.keep();
  expect(draft(use)).toBeNull();
});
