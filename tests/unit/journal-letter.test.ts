import { expect, test, vi } from "vitest";
import type { Answer, Job, Outcome } from "../../src/engine/client.ts";
import { join, whole } from "../../src/respond/division.ts";
import { JournalLetter } from "../../src/respond/journal-letter.ts";
import type { Round } from "../../src/respond/told.ts";
import { AT_MOST } from "../../src/write/unsaved.ts";
import { divided, LETTER } from "../support/journal-letter.ts";
import { StandInStore } from "../support/letters.ts";

const ROOT = "C:\\papers\\論文";
const OTHER = "C:\\papers\\two";
const OPEN = "Another program has it open.";
const ROUND = { round: 2, digest: "ab12" } as Round;
const given = (value: unknown): Answer => ({ kind: "given", value });
const refused = (code: number, said: string): Answer => ({
  ...{ kind: "refused", code, said, data: null },
});

/** A letter at the page of a project, with an engine that answers as the test says. */
async function page(
  answer: Answer | Promise<Answer> = given(divided()),
  store = new StandInStore(),
) {
  const asked: { request: string; params: Record<string, unknown> }[] = [];
  const jobs: { job: Job; end: (how: Outcome) => void; stopped: boolean; isSlow: boolean }[] = [];
  const heard: string[] = [];
  const answers: (Answer | Promise<Answer>)[] = [answer];
  const letter = new JournalLetter(
    {
      text: async (request, params) => {
        asked.push({ request, params: params as Record<string, unknown> });
        return (answers.length > 1 ? answers.shift() : answers[0]) ?? expect.unreachable();
      },
      run: (job, on) => {
        const { promise: ended, resolve: end } = Promise.withResolvers<Outcome>();
        const one = { job, end, stopped: false, isSlow: false };
        jobs.push(one);
        on({ kind: "output", stream: "stderr", text: "it is a picture" });
        on({ kind: "output", stream: "stdout", text: "the letter itself" });
        const stop = () => {
          one.stopped = true;
          if (!one.isSlow) end({ kind: "stopped" });
        };
        return { ended, stop };
      },
    },
    store,
    {
      saving: (root) => {
        heard.push(`saving ${root}`);
        return () => heard.push("saved");
      },
      look: () => heard.push("look"),
    },
  );
  await letter.enter(ROOT);
  return {
    letter,
    asked,
    jobs,
    heard,
    store,
    next: (one: Answer | Promise<Answer>) => answers.push(one),
  };
}

const division = (letter: JournalLetter) => letter.state.division ?? expect.unreachable();

test("a pasted letter is divided by the engine, and kept on this computer", async () => {
  const { letter, asked, store } = await page();
  expect(letter.state).toMatchObject({ doing: null, division: null, canUndo: false });
  const going = letter.paste(`${LETTER}\ud800`);
  expect(letter.state.doing).toBe("dividing");
  await going;
  // Half a character is one the engine would refuse the whole letter for.
  expect(asked).toEqual([{ request: "letter/divide", params: { text: `${LETTER}\ufffd` } }]);
  expect(whole(division(letter))).toBe(LETTER);
  await letter.keepNow();
  expect(JSON.parse(store.kept.get(ROOT) as string)).toMatchObject({ text: LETTER });
});

test("a letter is found again as it was left, by who comes back after the app was closed", async () => {
  const { letter, store } = await page();
  await letter.paste(LETTER);
  letter.change(join(division(letter), 3));
  await letter.keepNow();
  const after = await page(undefined, store);
  expect(after.letter.state.division).toEqual(letter.state.division);
  expect(after.asked).toEqual([]);
  // Each project has its own.
  await after.letter.enter(OTHER);
  expect(after.letter.state.division).toBeNull();
  await after.letter.enter(ROOT);
  expect(after.letter.state.division).toEqual(letter.state.division);
});

test("a change that was not kept yet is not lost by going to another project and back", async () => {
  const { letter } = await page();
  await letter.paste(LETTER);
  letter.change(join(division(letter), 3));
  const left = letter.state.division;
  await letter.enter(OTHER);
  await letter.enter(ROOT);
  expect(letter.state.division).toEqual(left);
});

test("each change can be undone, one after the other, up to the letter as it was divided", async () => {
  const { letter } = await page();
  await letter.paste(LETTER);
  const [first] = [division(letter)];
  letter.change(join(first, 3));
  const second = division(letter);
  letter.change(join(second, 2));
  // What changes nothing is not one to undo.
  letter.change(division(letter));
  letter.undo();
  expect(letter.state.division).toBe(second);
  letter.undo();
  expect(letter.state).toMatchObject({ division: first, canUndo: false });
  letter.undo();
  expect(letter.state.division).toBe(first);
});

test("a letter that is thrown away is on this computer no more", async () => {
  const { letter, store } = await page();
  await letter.paste(LETTER);
  await letter.keepNow();
  letter.discard();
  await letter.keepNow();
  expect(letter.state.division).toBeNull();
  expect(store.kept.size).toBe(0);
});

test("what the engine does not divide is said, and nothing is kept", async () => {
  const { letter, store, next } = await page(refused(-32602, "it is too long"));
  await letter.paste(LETTER);
  const outcome = { kind: "refused", said: "it is too long" };
  expect(letter.state).toMatchObject({ doing: null, failed: { what: "dividing", outcome } });
  next({ kind: "lost" });
  await letter.paste(LETTER);
  await letter.paste(LETTER);
  expect(letter.state.failed).toMatchObject({ outcome: { kind: "lost" } });
  await letter.keepNow();
  expect(store.kept.size).toBe(0);
  const unread = await page(given({ schema: "of another day" }));
  await unread.letter.paste(LETTER);
  expect(unread.letter.state).toMatchObject({ division: null, failed: { what: "dividing" } });
});

test("a letter in a file is divided by the command that reads one, which can be stopped", async () => {
  const { letter, jobs } = await page();
  const going = letter.open("C:\\mail\\decision.docx");
  expect(jobs[0]?.job).toEqual({
    command: "respond",
    values: { json: true, letter: "C:\\mail\\decision.docx" },
  });
  jobs[0]?.end({ kind: "done", exit: 0, line: [], json: divided() });
  await going;
  expect(whole(division(letter))).toBe(LETTER);
  const again = letter.open("C:\\mail\\picture.pdf");
  letter.stop();
  await again;
  // The one that was there stays, and the words of the letter are in no message.
  const printed = "it is a picture";
  expect(letter.state.failed).toEqual({ what: "dividing", outcome: { kind: "stopped" }, printed });
  expect(letter.state.division).not.toBeNull();
});

test("the points go in the round with the letter as it came, and then nothing of it is kept", async () => {
  const { letter, asked, heard, store, next } = await page();
  next(given({ file: "revision/round-2.yaml", digest: "cd34", added: 3, kept: 1 }));
  await letter.paste(LETTER);
  letter.change(join(division(letter), 3));
  const left = letter.state.division;
  await letter.keepNow();
  await letter.put(ROUND);
  expect(asked[1]).toEqual({
    request: "letter/enter",
    params: { folder: ROOT, digest: "ab12", round: 2, text: LETTER, divided: left },
  });
  expect(letter.state).toMatchObject({ division: null, entered: { round: 2, added: 3, kept: 1 } });
  expect(heard).toEqual([`saving ${ROOT}`, "saved", "look"]);
  await letter.keepNow();
  expect(store.kept.size).toBe(0);
  letter.forget();
  expect(letter.state.entered).toBeNull();
});

test("where they were not put in, the letter stays, and why is said", async () => {
  const { letter, heard, store, next } = await page();
  next(refused(-32003, "the round was saved since"));
  next(refused(-32004, "Word has it open"));
  next(refused(-32602, "reviewer-1 has two points named 1.1"));
  await letter.paste(LETTER);
  await letter.put(ROUND);
  // It is read again, and can be tried again with what it is then.
  expect(letter.state.failed).toEqual({ what: "changed" });
  expect(heard).toEqual([`saving ${ROOT}`, "look"]);
  await letter.put(ROUND);
  expect(letter.state.failed).toEqual({ what: "locked", said: "Word has it open" });
  await letter.put(ROUND);
  const outcome = { kind: "refused", said: "reviewer-1 has two points named 1.1" };
  expect(letter.state.failed).toEqual({ what: "entering", outcome });
  expect(letter.state.division).not.toBeNull();
  await letter.keepNow();
  expect(store.kept.size).toBe(1);
  // The next change is another try, of which nothing is known.
  letter.change(join(division(letter), 3));
  expect(letter.state.failed).toBeNull();
});

test("points that may be in the round although the engine stopped have it read again", async () => {
  const { letter, heard, next } = await page();
  next({ kind: "lost" });
  await letter.paste(LETTER);
  await letter.put(ROUND);
  expect(letter.state).toMatchObject({ failed: { what: "entering", outcome: { kind: "lost" } } });
  expect(letter.state.division).not.toBeNull();
  expect(heard).toEqual([`saving ${ROOT}`, "saved", "look"]);
});

test("nothing is put in a round that could not be read, nor twice at once", async () => {
  const { letter, asked, next } = await page();
  await letter.put(ROUND);
  await letter.paste(LETTER);
  await letter.put({ ...ROUND, digest: null });
  expect(asked).toHaveLength(1);
  next(given({ file: "revision/round-2.yaml", digest: "cd34", added: 3, kept: 1 }));
  const going = letter.put(ROUND);
  const before = letter.state.division;
  letter.change(join(division(letter), 3));
  letter.undo();
  letter.discard();
  void letter.put(ROUND);
  void letter.paste(LETTER);
  expect(letter.state).toMatchObject({ doing: "entering", division: before });
  await going;
  expect(asked).toHaveLength(2);
});

test("a letter that cannot be read or kept is said, with what Windows says", async () => {
  const store = new StandInStore();
  store.says = "Access is denied.";
  const { letter } = await page(undefined, store);
  expect(letter.state).toMatchObject({ unread: { said: "Access is denied." }, failed: null });
  await letter.paste(LETTER);
  await letter.keepNow();
  expect(letter.state).toMatchObject({ notKept: "Access is denied.", notGone: null });
  store.says = null;
  letter.change(join(division(letter), 3));
  await letter.keepNow();
  expect(letter.state.notKept).toBeNull();
  // One that this version of the app cannot read is not said to be none.
  store.kept.set(OTHER, "{");
  await letter.enter(OTHER);
  expect(letter.state.unread).toEqual({ said: null });
});

test("a letter that could not be kept is as the person left it after a visit to another project", async () => {
  const { letter, store } = await page();
  await letter.paste(LETTER);
  await letter.keepNow();
  store.says = "The disk is full.";
  letter.change(join(division(letter), 3));
  const left = letter.state.division;
  await letter.enter(OTHER);
  expect(letter.state).toMatchObject({ division: null, notKept: null });
  await letter.enter(ROOT);
  // And not as it is on the disk, from before the change.
  expect(letter.state).toMatchObject({ failed: null, notKept: "The disk is full." });
  expect(letter.state.division).toEqual(left);
  store.says = null;
  await letter.keepNow();
  expect(letter.state.notKept).toBeNull();
  expect(JSON.parse(store.kept.get(ROOT) as string).division).toEqual(left);
});

test("a letter that was thrown away and could not go is not shown again, and goes once it can", async () => {
  const { letter, store } = await page();
  await letter.paste(LETTER);
  await letter.keepNow();
  store.opens(ROOT);
  letter.discard();
  await letter.keepNow();
  const none = { division: null, failed: null, notKept: null, notGone: OPEN };
  expect(letter.state).toMatchObject(none);
  await letter.enter(OTHER);
  await letter.enter(ROOT);
  expect(letter.state).toMatchObject(none);
  expect(store.kept.size).toBe(1);
  store.open = null;
  await letter.keepNow();
  expect(letter.state.notGone).toBeNull();
  expect(store.kept.size).toBe(0);
});

test("a letter that was thrown away and could not go goes once it can, though another took its place", async () => {
  vi.useFakeTimers();
  try {
    const { letter, store } = await page();
    await letter.paste(LETTER);
    await letter.keepNow();
    store.opens(ROOT);
    letter.discard();
    await letter.keepNow();
    await letter.paste(LETTER);
    // Before the new one is kept, what is said is of the one before, and not that this one is lost.
    expect(letter.state).toMatchObject({ notKept: null, notGone: OPEN });
    letter.change(join(division(letter), 3));
    await letter.keepNow();
    expect(letter.state).toMatchObject({ notKept: null, notGone: OPEN });
    expect([store.kept.size, store.older.size]).toEqual([1, 1]);
    store.open = null;
    // Nobody does anything.
    await vi.advanceTimersByTimeAsync(AT_MOST);
    expect(letter.state).toMatchObject({ notKept: null, notGone: null });
    expect([store.kept.size, store.older.size]).toEqual([1, 0]);
    expect(letter.state.division).not.toBeNull();
  } finally {
    vi.useRealTimers();
  }
});

test("that a letter was thrown away and could not go is said, though one before it has gone meanwhile", async () => {
  const { letter, store } = await page();
  await letter.paste(LETTER);
  await letter.keepNow();
  store.opens(ROOT);
  letter.discard();
  await letter.keepNow();
  await letter.paste(LETTER);
  letter.change(join(division(letter), 3));
  await letter.keepNow();
  expect([store.kept.size, store.older.size]).toEqual([1, 1]);
  // The program goes on to the next one, which is thrown away too.
  store.opens(ROOT, "It has this one now.");
  letter.discard();
  await letter.keepNow();
  expect([store.kept.size, store.older.size]).toEqual([1, 0]);
  expect(letter.state).toMatchObject({ division: null, notGone: "It has this one now." });
  store.open = null;
  await letter.keepNow();
  expect(letter.state.notGone).toBeNull();
  expect(store.kept.size).toBe(0);
});

test("once the two of them have gone, neither is said to be there", async () => {
  vi.useFakeTimers();
  try {
    const { letter, store } = await page();
    await letter.paste(LETTER);
    await letter.keepNow();
    store.opens(ROOT);
    letter.discard();
    await letter.keepNow();
    await letter.paste(LETTER);
    letter.change(join(division(letter), 3));
    await letter.keepNow();
    expect(letter.state.notGone).toBe(OPEN);
    store.open = null;
    letter.discard();
    // At once, and not when the first would have been tried again.
    await vi.advanceTimersByTimeAsync(0);
    expect([store.kept.size, store.older.size]).toEqual([0, 0]);
    expect(letter.state.notGone).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});

test("that one went is heard late, and is not taken for the one that is older since", async () => {
  vi.useFakeTimers();
  try {
    const { letter, store } = await page();
    const throwAwayAndDivide = async () => {
      store.opens(ROOT);
      letter.discard();
      await vi.advanceTimersByTimeAsync(0);
      await letter.paste(LETTER);
    };
    await letter.paste(LETTER);
    await vi.advanceTimersByTimeAsync(AT_MOST);
    await throwAwayAndDivide();
    letter.change(join(division(letter), 3));
    await vi.advanceTimersByTimeAsync(AT_MOST);
    expect([store.kept.size, store.older.size]).toEqual([1, 1]);
    // The first goes, and the window does not hear of it yet.
    const heard = Promise.withResolvers<void>();
    const { dropOlder } = store;
    store.open = null;
    store.dropOlder = async (project) => {
      store.dropOlder = dropOlder;
      await dropOlder(project);
      await heard.promise;
    };
    await vi.advanceTimersByTimeAsync(AT_MOST);
    expect([store.kept.size, store.older.size]).toEqual([1, 0]);
    // The second cannot go either, and Windows says the same of it.
    await throwAwayAndDivide();
    await vi.advanceTimersByTimeAsync(AT_MOST);
    expect([store.kept.size, store.older.size]).toEqual([1, 1]);
    heard.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(letter.state.notGone).toBe(OPEN);
    store.open = null;
    await vi.advanceTimersByTimeAsync(AT_MOST);
    expect(letter.state.notGone).toBeNull();
    expect(store.older.size).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});

const THROWN = "one that was thrown away";

test("where the app was closed before it could go, it goes once somebody is at the page again", async () => {
  const { letter, store } = await page();
  await letter.paste(LETTER);
  await letter.keepNow();
  store.older.set(ROOT, THROWN);
  const after = await page(undefined, store);
  await after.letter.keepNow();
  expect(store.older.size).toBe(0);
  expect(after.letter.state).toMatchObject({ division: letter.state.division, earlier: null });
});

test("where it cannot go then either, that is said, as of a copy that may be of it", async () => {
  const { letter, store } = await page();
  await letter.paste(LETTER);
  await letter.keepNow();
  store.older.set(ROOT, THROWN);
  store.open = { letter: THROWN, says: OPEN };
  const { letter: after } = await page(undefined, store);
  await after.keepNow();
  expect(after.state).toMatchObject({ notKept: null, notGone: null, earlier: OPEN });
  expect(after.state.division).toEqual(letter.state.division);
  await after.enter(OTHER);
  expect(after.state).toMatchObject({
    ...{ notGone: null, earlier: null },
    elsewhere: [{ project: ROOT, said: OPEN, isOver: false }],
  });
  await after.enter(ROOT);
  expect(after.state).toMatchObject({ earlier: OPEN, elsewhere: [] });
  store.open = null;
  await after.keepNow();
  expect(after.state.earlier).toBeNull();
  expect(store.older.size).toBe(0);
  // What is left behind from now on is of the letter that is there.
  store.opens(ROOT);
  after.change(join(division(after), 3));
  await after.keepNow();
  expect(store.older.size).toBe(1);
  expect(after.state).toMatchObject({ notGone: null, earlier: null });
});

test("once the letter there is was thrown away too, all that is left of them is over", async () => {
  const store = new StandInStore();
  store.kept.set(ROOT, JSON.stringify({ text: LETTER, division: divided() }));
  store.older.set(ROOT, THROWN);
  store.open = { letter: THROWN, says: OPEN };
  const { letter } = await page(undefined, store);
  await letter.keepNow();
  expect(letter.state).toMatchObject({ notGone: null, earlier: OPEN });
  letter.discard();
  await letter.keepNow();
  expect(letter.state).toMatchObject({ notGone: OPEN, earlier: null });
  await letter.paste(LETTER);
  await letter.keepNow();
  expect(letter.state).toMatchObject({ notGone: OPEN, earlier: null });
});

test("that a letter which could not be read is still there once another took its place is said", async () => {
  const store = new StandInStore();
  store.kept.set(ROOT, "{");
  store.opens(ROOT);
  const { letter } = await page(undefined, store);
  await letter.paste(LETTER);
  await letter.keepNow();
  expect(letter.state).toMatchObject({ unread: null, notGone: null, earlier: OPEN });
});

test("so is that of one which could be read before, and no longer once the person was back", async () => {
  const { letter, store } = await page();
  await letter.paste(LETTER);
  await letter.keepNow();
  await letter.enter(OTHER);
  store.says = OPEN;
  await letter.enter(ROOT);
  expect(letter.state).toMatchObject({ division: null, unread: { said: OPEN } });
  // It can be read again, and cannot go yet.
  store.says = null;
  store.opens(ROOT);
  await letter.paste(LETTER);
  await letter.keepNow();
  expect(store.older.size).toBe(1);
  expect(letter.state).toMatchObject({ unread: null, notGone: null, earlier: OPEN });
  store.open = null;
  await letter.keepNow();
  expect(store.older.size).toBe(0);
  expect(letter.state.earlier).toBeNull();
});

test("an older state of the letter that is there is no matter to speak of, and goes too", async () => {
  const { letter, store } = await page();
  await letter.paste(LETTER);
  await letter.keepNow();
  store.opens(ROOT);
  letter.change(join(division(letter), 3));
  await letter.keepNow();
  expect(store.older.size).toBe(1);
  expect(letter.state).toMatchObject({ notKept: null, notGone: null, earlier: null });
  store.open = null;
  await letter.keepNow();
  expect(store.older.size).toBe(0);
});

test("that the letter of another project could not go is said at the one they are at", async () => {
  const IT = { project: ROOT, said: OPEN, isOver: true };
  const { letter, store } = await page();
  await letter.paste(LETTER);
  await letter.keepNow();
  store.opens(ROOT);
  letter.discard();
  await letter.enter(OTHER);
  await letter.keepNow();
  expect(letter.state).toMatchObject({ notGone: null, elsewhere: [IT] });
  await letter.enter(ROOT);
  expect(letter.state).toMatchObject({ notGone: OPEN, elsewhere: [] });
  await letter.enter(OTHER);
  store.open = null;
  await letter.keepNow();
  expect(letter.state.elsewhere).toEqual([]);
});

test("that a letter could not go is said also where the last change of it could not be kept", async () => {
  const { letter, store } = await page();
  store.says = "Access is denied.";
  await letter.paste(LETTER);
  await letter.keepNow();
  letter.discard();
  await letter.keepNow();
  // In the same words of Windows.
  expect(letter.state).toMatchObject({ division: null, notKept: null });
  expect(letter.state.notGone).toBe("Access is denied.");
});

test("what an engine says of one project's letter is not heard at another's page", async () => {
  const { promise, resolve } = Promise.withResolvers<Answer>();
  const { letter } = await page(promise);
  const going = letter.paste(LETTER);
  await letter.enter(OTHER);
  resolve(given(divided()));
  await going;
  expect(letter.state).toMatchObject({ doing: null, division: null });
});

test("a letter goes once its points are in, though the person is at another project by then", async () => {
  const { promise, resolve } = Promise.withResolvers<Answer>();
  const { letter, store, heard, next } = await page();
  const others = JSON.stringify({ text: LETTER, division: divided() });
  store.kept.set(OTHER, others);
  next(promise);
  await letter.paste(LETTER);
  const going = letter.put(ROUND);
  await letter.enter(OTHER);
  expect([...store.kept.keys()].sort()).toEqual([OTHER, ROOT].sort());
  resolve(given({ file: "revision/round-2.yaml", digest: "cd34", added: 3, kept: 1 }));
  await going;
  await letter.keepNow();
  // That of the project they are at is another one, and stays.
  expect([...store.kept]).toEqual([[OTHER, others]]);
  expect(letter.state).toMatchObject({ doing: null, entered: null });
  expect(letter.state.division).not.toBeNull();
  expect(heard).toEqual([`saving ${ROOT}`, "saved"]);
});

const IN = given({ file: "revision/round-2.yaml", digest: "cd34", added: 3, kept: 1 });

test("who comes back before the points are in finds them on their way, and the letter goes with them", async () => {
  const { promise, resolve } = Promise.withResolvers<Answer>();
  const { letter, store, heard, next } = await page();
  next(promise);
  await letter.paste(LETTER);
  const going = letter.put(ROUND);
  await letter.enter(OTHER);
  expect(letter.state.doing).toBeNull();
  await letter.enter(ROOT);
  const left = letter.state.division;
  expect(left).not.toBeNull();
  // Nothing is changed meanwhile, and nothing is put in twice.
  letter.change(join(division(letter), 3));
  void letter.put(ROUND);
  expect(letter.state).toMatchObject({ doing: "entering", division: left });
  resolve(IN);
  await going;
  await letter.keepNow();
  expect(letter.state).toMatchObject({ doing: null, division: null, entered: { round: 2 } });
  expect(store.kept.size).toBe(0);
  expect(heard).toEqual([`saving ${ROOT}`, "saved", "look"]);
});

test("nor does it come back where it was still being read then", async () => {
  const { promise, resolve } = Promise.withResolvers<Answer>();
  const { letter, store, next } = await page();
  next(promise);
  await letter.paste(LETTER);
  const going = letter.put(ROUND);
  await letter.enter(OTHER);
  const read = Promise.withResolvers<string | null>();
  const held = store.held;
  store.held = () => read.promise;
  const back = letter.enter(ROOT);
  await vi.waitFor(() => expect(letter.state.doing).toBe("held"));
  resolve(IN);
  await going;
  read.resolve(store.kept.get(ROOT) ?? null);
  await back;
  store.held = held;
  await letter.keepNow();
  expect(letter.state).toMatchObject({ doing: null, division: null, entered: { round: 2 } });
  expect(store.kept.size).toBe(0);
});

test("who comes back finds why the points were not put in, and can put them in", async () => {
  const { promise, resolve } = Promise.withResolvers<Answer>();
  const { letter, next } = await page();
  next(promise);
  next(IN);
  await letter.paste(LETTER);
  const going = letter.put(ROUND);
  await letter.enter(OTHER);
  await letter.enter(ROOT);
  resolve(refused(-32004, "Word has it open"));
  await going;
  expect(letter.state).toMatchObject({ doing: null, failed: { what: "locked" } });
  // They are on their way no more, wherever the person goes.
  await letter.enter(OTHER);
  await letter.enter(ROOT);
  expect(letter.state.doing).toBeNull();
  await letter.put(ROUND);
  expect(letter.state.entered).toMatchObject({ added: 3 });
});

test("nor is why they were not put in lost where the letter was still being read then", async () => {
  const { promise, resolve } = Promise.withResolvers<Answer>();
  const { letter, store, next } = await page();
  next(promise);
  await letter.paste(LETTER);
  const going = letter.put(ROUND);
  await letter.enter(OTHER);
  const read = Promise.withResolvers<string | null>();
  store.held = () => read.promise;
  const back = letter.enter(ROOT);
  await vi.waitFor(() => expect(letter.state.doing).toBe("held"));
  resolve(refused(-32004, "Word has it open"));
  await going;
  read.resolve(store.kept.get(ROOT) ?? null);
  await back;
  expect(letter.state).toMatchObject({ doing: null, failed: { what: "locked" } });
  expect(letter.state.division).not.toBeNull();
});

test("a letter that is read slowly for one project is no part of that of the next", async () => {
  const { letter, asked, store, next } = await page();
  const others = "1. Of another paper.\n";
  const pieces = [
    { kind: "point", text: others, reviewer: "reviewer-1", id: "1.1", label: "1. ", doubts: [] },
  ];
  store.says = "The disk is full.";
  await letter.paste(LETTER);
  await letter.keepNow();
  // That of this project is in memory, and that of the other is still being read as they come back.
  const read = Promise.withResolvers<string | null>();
  store.held = () => read.promise;
  const slow = letter.enter(OTHER);
  await letter.enter(ROOT);
  read.resolve(JSON.stringify({ text: others, division: divided({ pieces }) }));
  await slow;
  next(IN);
  await letter.put(ROUND);
  expect(asked.at(-1)?.params).toMatchObject({ folder: ROOT, text: LETTER });
});

test("the file of a letter is read no further for a project they left, and Stop is for the one they are at", async () => {
  const { letter, jobs } = await page();
  const first = letter.open("C:\\mail\\one.docx");
  Object.assign(jobs[0] ?? {}, { isSlow: true });
  await letter.enter(OTHER);
  expect(jobs[0]?.stopped).toBe(true);
  const second = letter.open("C:\\mail\\two.docx");
  // It takes its time to end, and ends after the other began.
  jobs[0]?.end({ kind: "stopped" });
  await first;
  expect(letter.state).toMatchObject({ doing: "dividing", canStop: true });
  letter.stop();
  expect(jobs[1]?.stopped).toBe(true);
  await second;
  expect(letter.state).toMatchObject({ doing: null, canStop: false });
});

test("a kept letter that cannot be read can be thrown away", async () => {
  const store = new StandInStore();
  store.kept.set(ROOT, "{");
  const { letter } = await page(undefined, store);
  expect(letter.state.unread).toEqual({ said: null });
  letter.discard();
  await letter.keepNow();
  expect(letter.state).toMatchObject({ unread: null, notGone: null });
  expect(store.kept.size).toBe(0);
});

test("that a letter cannot be read is known until another takes its place, and not only until one is tried", async () => {
  const store = new StandInStore();
  store.kept.set(ROOT, "{");
  const { letter, jobs, next } = await page(refused(-32602, "it is too long"), store);
  const unread = { said: null };
  await letter.paste(LETTER);
  expect(letter.state).toMatchObject({ unread, failed: { what: "dividing" } });
  const going = letter.open("C:\\mail\\decision.docx");
  expect(letter.state).toMatchObject({ doing: "dividing", unread, failed: null });
  // Who leaves the page meanwhile and comes back finds it under way.
  await letter.enter(ROOT);
  expect(jobs[0]?.stopped).toBe(false);
  letter.stop();
  await going;
  expect(letter.state).toMatchObject({ doing: null, unread, failed: { what: "dividing" } });
  expect(store.kept.get(ROOT)).toBe("{");
  next(given(divided()));
  await letter.paste(LETTER);
  await letter.paste(LETTER);
  expect(letter.state).toMatchObject({ unread: null, failed: null });
  await letter.keepNow();
  expect(store.kept.get(ROOT)).toContain("Dear author");
});

test("a letter that could not be read is read again when the person is back, also after they tried another", async () => {
  const store = new StandInStore();
  store.kept.set(ROOT, JSON.stringify({ text: LETTER, division: divided() }));
  store.says = "Access is denied.";
  const { letter } = await page(refused(-32602, "it is too long"), store);
  await letter.paste(LETTER);
  expect(letter.state.unread).toEqual({ said: "Access is denied." });
  store.says = null;
  await letter.enter(ROOT);
  expect(letter.state).toMatchObject({ unread: null, failed: null });
  expect(whole(division(letter))).toBe(LETTER);
});
