import { expect, test } from "vitest";
import type { Answer, Job, Outcome } from "../../src/engine/client.ts";
import { join, whole } from "../../src/respond/division.ts";
import { JournalLetter } from "../../src/respond/journal-letter.ts";
import type { Round } from "../../src/respond/told.ts";
import { divided, LETTER } from "../support/journal-letter.ts";
import { StandInStore } from "../support/letters.ts";

const ROOT = "C:\\papers\\論文";
const OTHER = "C:\\papers\\two";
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
  const jobs: { job: Job; end: (how: Outcome) => void; stopped: boolean }[] = [];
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
        const one = { job, end, stopped: false };
        jobs.push(one);
        on({ kind: "output", stream: "stderr", text: "it is a picture" });
        on({ kind: "output", stream: "stdout", text: "the letter itself" });
        const stop = () => {
          one.stopped = true;
          end({ kind: "stopped" });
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
  expect(letter.state.failed).toEqual({ what: "held", said: "Access is denied." });
  await letter.paste(LETTER);
  await letter.keepNow();
  expect(letter.state.fault).toBe("Access is denied.");
  store.says = null;
  letter.change(join(division(letter), 3));
  await letter.keepNow();
  expect(letter.state.fault).toBeNull();
  // One that this version of the app cannot read is not said to be none.
  store.kept.set(OTHER, "{");
  await letter.enter(OTHER);
  expect(letter.state.failed).toEqual({ what: "held", said: null });
});

test("a letter that could not be kept is as the person left it after a visit to another project", async () => {
  const { letter, store } = await page();
  await letter.paste(LETTER);
  await letter.keepNow();
  store.says = "The disk is full.";
  letter.change(join(division(letter), 3));
  const left = letter.state.division;
  await letter.enter(OTHER);
  expect(letter.state).toMatchObject({ division: null, fault: null });
  await letter.enter(ROOT);
  // And not as it is on the disk, from before the change.
  expect(letter.state).toMatchObject({ failed: null, fault: "The disk is full." });
  expect(letter.state.division).toEqual(left);
  store.says = null;
  await letter.keepNow();
  expect(letter.state.fault).toBeNull();
  expect(JSON.parse(store.kept.get(ROOT) as string).division).toEqual(left);
});

test("a letter that was thrown away and could not go is not shown again, and goes once it can", async () => {
  const { letter, store } = await page();
  await letter.paste(LETTER);
  await letter.keepNow();
  store.says = "Another program has it open.";
  letter.discard();
  await letter.keepNow();
  const none = { division: null, failed: null, fault: "Another program has it open." };
  expect(letter.state).toMatchObject(none);
  await letter.enter(OTHER);
  await letter.enter(ROOT);
  expect(letter.state).toMatchObject(none);
  expect(store.kept.size).toBe(1);
  store.says = null;
  await letter.keepNow();
  expect(letter.state.fault).toBeNull();
  expect(store.kept.size).toBe(0);
});

test("that a letter could not go is said also where the last change of it could not be kept", async () => {
  const { letter, store } = await page();
  store.says = "Access is denied.";
  await letter.paste(LETTER);
  await letter.keepNow();
  letter.discard();
  await letter.keepNow();
  // In the same words of Windows.
  expect(letter.state).toMatchObject({ division: null, fault: "Access is denied." });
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
