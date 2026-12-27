import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AT_MOST, PAUSE, safetyCopies, type Typed } from "../../src/write/unsaved.ts";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

/** The copy on the disk, and what was asked of it. */
function disk() {
  const kept = { text: null as string | null };
  return {
    kept,
    keep: vi.fn(async (typed: Typed) => {
      kept.text = typed.text;
    }),
    drop: vi.fn(async (_project: string, _file: string) => {
      kept.text = null;
    }),
  };
}

const of = { project: "C:\\papers\\論文", file: "manuscript/main.md" };
const second = 1000;

test("it is made once nobody has typed for two seconds, with the file it was typed on", async () => {
  const copies = disk();
  const copy = safetyCopies(copies).of(of);
  copy.typed("d1", "O");
  await vi.advanceTimersByTimeAsync(PAUSE - 1);
  copy.typed("d1", "Of");
  await vi.advanceTimersByTimeAsync(PAUSE - 1);
  expect(copies.keep).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(copies.keep.mock.calls).toEqual([[{ ...of, digest: "d1", text: "Of" }]]);
  // Nothing new, so nothing more.
  await vi.advanceTimersByTimeAsync(10 * AT_MOST);
  expect(copies.keep).toHaveBeenCalledTimes(1);
});

test("while someone types on, no more than ten seconds of it are in no copy", async () => {
  const copies = disk();
  const copy = safetyCopies(copies).of(of);
  const typed: number[] = [];
  for (let at = 0; at < 60 * second; at += second) {
    copy.typed("d1", "x".repeat(typed.push(at)));
    await vi.advanceTimersByTimeAsync(second);
    const first = typed[copies.kept.text?.length ?? 0];
    if (first !== undefined) expect(at + second - first).toBeLessThanOrEqual(AT_MOST);
  }
  expect(copies.keep.mock.calls.length).toBeGreaterThanOrEqual(5);
  expect(copies.keep.mock.calls.length).toBeLessThanOrEqual(6);
});

test("text that was saved leaves no copy, not even of what was typed just before", async () => {
  const copies = disk();
  const copy = safetyCopies(copies).of(of);
  copy.typed("d1", "One");
  await vi.advanceTimersByTimeAsync(PAUSE);
  copy.typed("d1", "One two");
  copy.settled();
  await vi.advanceTimersByTimeAsync(10 * AT_MOST);
  expect(copies.drop.mock.calls).toEqual([[of.project, of.file]]);
  expect(copies.keep).toHaveBeenCalledTimes(1);
  expect(copies.kept.text).toBeNull();
});

test("a copy that is being made when the text is saved does not outlive it", async () => {
  const copies = disk();
  const { promise, resolve } = Promise.withResolvers<void>();
  copies.keep.mockImplementationOnce(async ({ text }) => {
    await promise;
    copies.kept.text = text;
  });
  const copy = safetyCopies(copies).of(of);
  copy.typed("d1", "One");
  await vi.advanceTimersByTimeAsync(PAUSE);
  copy.settled();
  await vi.advanceTimersByTimeAsync(second);
  expect(copies.drop).not.toHaveBeenCalled();
  resolve();
  await vi.advanceTimersByTimeAsync(0);
  expect(copies.drop).toHaveBeenCalledTimes(1);
  expect(copies.kept.text).toBeNull();
});

test("what is typed after a save has a copy again, on the file as it was saved", async () => {
  const copies = disk();
  const copy = safetyCopies(copies).of(of);
  copy.typed("d1", "One");
  copy.settled();
  copy.typed("d2", "One two");
  await vi.advanceTimersByTimeAsync(PAUSE);
  expect(copies.keep.mock.calls).toEqual([[{ ...of, digest: "d2", text: "One two" }]]);
  expect(copies.kept.text).toBe("One two");
});

test("one takes its time, and the text typed meanwhile comes after it, never before", async () => {
  const copies = disk();
  const { promise, resolve } = Promise.withResolvers<void>();
  copies.keep.mockImplementationOnce(async ({ text }) => {
    await promise;
    copies.kept.text = text;
  });
  const copy = safetyCopies(copies).of(of);
  copy.typed("d1", "One");
  await vi.advanceTimersByTimeAsync(PAUSE);
  copy.typed("d1", "One two");
  await vi.advanceTimersByTimeAsync(PAUSE);
  expect(copies.keep).toHaveBeenCalledTimes(1);
  resolve();
  await vi.advanceTimersByTimeAsync(0);
  expect(copies.kept.text).toBe("One two");
});

test("where it cannot be made that is said, and it is tried again though nobody types", async () => {
  const copies = disk();
  copies.keep.mockRejectedValueOnce({ code: "not-kept", quoted: "The disk is full." });
  const copy = safetyCopies(copies).of(of);
  const told = vi.fn();
  const leave = copy.subscribe(told);
  copy.typed("d1", "One");
  await vi.advanceTimersByTimeAsync(PAUSE);
  expect(copy.fault).toBe("The disk is full.");
  expect(told).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(AT_MOST);
  expect(copies.kept.text).toBe("One");
  expect(copy.fault).toBeNull();
  expect(told).toHaveBeenCalledTimes(2);
  leave();
  copies.keep.mockRejectedValueOnce(new Error("no"));
  copy.typed("d1", "One two");
  await vi.advanceTimersByTimeAsync(PAUSE);
  expect(told).toHaveBeenCalledTimes(2);
});

test("one that fails while someone types on does not put off the next", async () => {
  const copies = disk();
  const { promise, reject } = Promise.withResolvers<void>();
  copies.keep.mockReturnValueOnce(promise);
  const copy = safetyCopies(copies).of(of);
  copy.typed("d1", "One");
  await vi.advanceTimersByTimeAsync(PAUSE);
  copy.typed("d1", "One two");
  reject({ code: "not-kept", quoted: "Another program holds it." });
  await vi.advanceTimersByTimeAsync(PAUSE);
  expect(copies.kept.text).toBe("One two");
  expect(copy.fault).toBeNull();
});

test("one that could not go when the text was saved goes later", async () => {
  const copies = disk();
  copies.drop.mockRejectedValueOnce({ code: "not-kept", quoted: "Another program holds it." });
  const copy = safetyCopies(copies).of(of);
  copy.typed("d1", "One");
  await vi.advanceTimersByTimeAsync(PAUSE);
  copy.settled();
  await vi.advanceTimersByTimeAsync(0);
  expect(copies.kept.text).toBe("One");
  expect(copy.fault).toBe("Another program holds it.");
  await vi.advanceTimersByTimeAsync(AT_MOST);
  expect(copies.kept.text).toBeNull();
  expect(copy.fault).toBeNull();
});

test("half a character, which no file can hold, costs that character alone", async () => {
  const copies = disk();
  const copy = safetyCopies(copies).of(of);
  copy.typed("d1", "One \ud83d two 😀");
  await vi.advanceTimersByTimeAsync(PAUSE);
  expect(copies.kept.text).toBe("One \ufffd two 😀");
});

// Somebody leaves the page while the shell could not do what it was asked, and comes back to it.
test("a file has one, so what could not go for the page before takes nothing from the next", async () => {
  const copies = disk();
  const copyOf = safetyCopies(copies).of;
  const before = copyOf(of);
  before.typed("d1", "Saved");
  await vi.advanceTimersByTimeAsync(PAUSE);
  copies.drop.mockRejectedValueOnce({ code: "not-kept", quoted: "Another program holds it." });
  before.settled();
  await vi.advanceTimersByTimeAsync(0);
  copyOf({ ...of }).typed("d2", "New");
  await vi.advanceTimersByTimeAsync(PAUSE);
  expect(copies.kept.text).toBe("New");
  await vi.advanceTimersByTimeAsync(10 * AT_MOST);
  expect(copies.kept.text).toBe("New");
});

test("nor is an older text that could not be kept for that page written over the next", async () => {
  const copies = disk();
  const copyOf = safetyCopies(copies).of;
  copies.keep.mockRejectedValueOnce({ code: "not-kept", quoted: "The disk is full." });
  copyOf(of).typed("d1", "Older");
  await vi.advanceTimersByTimeAsync(PAUSE);
  // The same folder, as another way to it writes it.
  copyOf({ ...of, project: "c:/papers/論文/" }).typed("d1", "Older and newer");
  await vi.advanceTimersByTimeAsync(PAUSE);
  expect(copies.kept.text).toBe("Older and newer");
  await vi.advanceTimersByTimeAsync(10 * AT_MOST);
  expect(copies.kept.text).toBe("Older and newer");
});

test("two files, and the same one of two papers, each have their own", async () => {
  const copies = disk();
  const copyOf = safetyCopies(copies).of;
  const other = [
    { ...of, file: "manuscript/supplement.md" },
    { ...of, project: "C:\\papers\\other" },
  ];
  for (const one of [of, ...other]) copyOf(one).typed("d1", "One");
  await vi.advanceTimersByTimeAsync(PAUSE);
  expect(copies.keep.mock.calls.map(([typed]) => typed)).toEqual(
    [of, ...other].map((one) => ({ ...one, digest: "d1", text: "One" })),
  );
});

test("what is typed while a save runs has a copy again once it is given again", async () => {
  const copies = disk();
  const copy = safetyCopies(copies).of(of);
  copy.typed("d1", "A");
  await vi.advanceTimersByTimeAsync(PAUSE);
  copy.typed("d1", "AB");
  // "A" is saved: the file has another digest, and "AB" is not in it.
  copy.settled();
  copy.typed("d2", "AB");
  await vi.advanceTimersByTimeAsync(PAUSE);
  expect(copies.kept.text).toBe("AB");
  expect(copies.drop).not.toHaveBeenCalled();
});

test("as the window closes, what is in no copy yet has one at once, and nothing else is asked for", async () => {
  const copies = disk();
  const all = safetyCopies(copies);
  await all.now();
  const copy = all.of(of);
  await all.now();
  expect(copies.keep).not.toHaveBeenCalled();
  copy.typed("d1", "The last words");
  await all.now();
  expect(copies.kept.text).toBe("The last words");
  await all.now();
  await vi.advanceTimersByTimeAsync(10 * AT_MOST);
  expect(copies.keep).toHaveBeenCalledTimes(1);
  copy.settled();
  await all.now();
  expect(copies.kept.text).toBeNull();
});

test("where a copy is being made then, the one after it is waited for too", async () => {
  const copies = disk();
  const all = safetyCopies(copies);
  const { promise, resolve } = Promise.withResolvers<void>();
  copies.keep.mockImplementationOnce(async (typed: Typed) => {
    await promise;
    copies.kept.text = typed.text;
  });
  const copy = all.of(of);
  copy.typed("d1", "One");
  await vi.advanceTimersByTimeAsync(PAUSE);
  const over: string[] = [];
  const first = all.now().then(() => over.push("first"));
  copy.typed("d1", "One two");
  const last = all.now().then(() => over.push("last"));
  await vi.advanceTimersByTimeAsync(0);
  expect(over).toEqual([]);
  resolve();
  await Promise.all([first, last]);
  expect(copies.kept.text).toBe("One two");
});

test("what is typed while the last copy is made has one as well, before the window goes", async () => {
  const copies = disk();
  const all = safetyCopies(copies);
  const copy = all.of(of);
  const words = ["One two", "One two three"];
  copies.keep.mockImplementation(async (typed: Typed) => {
    copies.kept.text = typed.text;
    const more = words.shift();
    if (more !== undefined) copy.typed("d1", more);
  });
  copy.typed("d1", "One");
  await all.now();
  expect(copies.kept.text).toBe("One two three");
});

test("one that cannot be made does not hold the window", async () => {
  const copies = disk();
  const all = safetyCopies(copies);
  copies.keep.mockRejectedValue(new Error("the disk is full"));
  all.of(of).typed("d1", "One");
  await all.now();
  expect(copies.keep).toHaveBeenCalledTimes(1);
  expect(all.of(of).fault).toBe("the disk is full");
});
