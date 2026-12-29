// A change the person accepted, as it comes in the text that is open: the engine writes it in the file,
// and the text on the screen has it too, with nothing of theirs lost.

import "vscode-jsonrpc/node";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Accepted } from "../../src/engine/proposed.ts";
import type { ReadText } from "../../src/engine/texts.ts";
import { CLOSED, type ProjectState } from "../../src/project/project.ts";
import type { OpenText } from "../../src/write/open-text.ts";
import { changeTo } from "../../src/write/putting.ts";
import { PAUSE } from "../../src/write/unsaved.ts";
import { Writing } from "../../src/write/writing.ts";
import {
  digestOf,
  editors,
  left,
  MAIN,
  MORE,
  noChecks,
  ROOT,
  StandInFolder,
  StandInTexts,
} from "../support/writing.ts";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const BEFORE = "# Methods\n\nWe counted.\n";
const AFTER = "# Methods\n\nWe counted twice.\n";
const [PASSAGE, WORDS] = ["We counted.", "We counted twice."];

/** A paper whose text nobody has looked at, and the engine that writes in it. */
async function paper({ copies = [] as ReturnType<typeof left>[], busy = 0 } = {}) {
  const engine = new StandInTexts();
  const folder = new StandInFolder();
  Object.assign(folder, { copies, busy });
  const { edit, made } = editors();
  const writing = new Writing(engine, folder.unsaved, folder.aside, noChecks(), edit);
  const its = writing.of(ROOT);
  /** What the engine was given to write in. */
  const typed: ReadText[] = [];
  /** Writes the change as the engine does, once `held` lets it. */
  const writes =
    (file = MAIN, held: Promise<unknown> = Promise.resolve()) =>
    async (one: ReadText): Promise<Accepted> => {
      typed.push(one);
      await held;
      const now = engine.files.get(file);
      if (now === undefined) return { kind: "changed", digest: null };
      if (digestOf(now) !== one.digest) return { kind: "changed", digest: digestOf(now) };
      const text = one.text.replace(PASSAGE, WORDS);
      engine.files.set(file, text);
      return { kind: "taken", how: "as proposed", text, digest: digestOf(text) };
    };
  const at = (file = MAIN): OpenText => {
    const text = its.state.open.find((one) => one.of.file === file);
    if (!text) throw new Error(`${file} is not open`);
    return text;
  };
  const shown = (file = MAIN) => {
    at(file).show({ dataset: {} } as HTMLElement, { text: "The text", offers: "" });
    const last = made.at(-1);
    if (!last) throw new Error("no editor was made");
    return last;
  };
  const soon = (wait = 0) => vi.advanceTimersByTimeAsync(wait);
  await soon();
  return { engine, folder, writing, its, typed, writes, at, shown, made, soon };
}

/** The same, with the first file on the screen. */
async function open(given = {}) {
  const all = await paper(given);
  await all.its.enter();
  return { ...all, editor: all.shown() };
}

test("the change is in the file and on the screen, and nothing is left to save", async () => {
  const { engine, its, writes, at, editor, typed } = await open();
  expect(await its.take(MAIN, writes())).toMatchObject({ kind: "taken", how: "as proposed" });
  expect(typed).toEqual([{ text: BEFORE, digest: digestOf(BEFORE) }]);
  expect([engine.files.get(MAIN), editor.text, at().text]).toEqual([AFTER, AFTER, AFTER]);
  expect(at().state).toMatchObject({ unsaved: false, saving: false, other: null, told: null });
  expect(its.unsaved).toEqual([]);
  // It is not saved again, nor taken for what somebody else wrote.
  expect(engine.asked).not.toContain("save");
  await its.look();
  expect(at().state).toMatchObject({ unsaved: false, other: null, told: null });
});

test("only what changes is written on the screen, as what a person types is", async () => {
  const { its, writes, editor } = await open();
  const put = vi.spyOn(editor, "put");
  const replace = vi.spyOn(editor, "replace");
  await its.take(MAIN, writes());
  expect(put.mock.calls).toEqual([[{ from: 21, to: 21, text: " twice", cursor: 27 }]]);
  expect(replace).not.toHaveBeenCalled();
});

test("what was typed and not saved is saved with it", async () => {
  const { engine, folder, its, writes, at, editor, soon } = await open();
  editor.type(`${BEFORE}\nThen we asked.\n`);
  await soon(PAUSE);
  expect(folder.texts.copies).toHaveLength(1);
  await its.take(MAIN, writes());
  const now = `${AFTER}\nThen we asked.\n`;
  expect([engine.files.get(MAIN), editor.text]).toEqual([now, now]);
  expect(at().state.unsaved).toBe(false);
  await soon(PAUSE);
  expect(folder.texts.copies).toEqual([]);
});

test("what is typed while it is written stays, and is not saved by it", async () => {
  const { engine, its, writes, at, editor, soon } = await open();
  const { promise, resolve } = Promise.withResolvers<void>();
  const taking = its.take(MAIN, writes(MAIN, promise));
  await soon();
  expect(at().state.saving).toBe(true);
  editor.type(`# The Methods\n\nWe counted.\n\nThen.\n`);
  resolve();
  await taking;
  expect(engine.files.get(MAIN)).toBe(AFTER);
  expect(editor.text).toBe("# The Methods\n\nWe counted twice.\n\nThen.\n");
  expect(at().state).toMatchObject({ unsaved: true, saving: false, other: null });
  await at().save();
  expect(engine.files.get(MAIN)).toBe(editor.text);
});

test("where the words it takes the place of were typed over meanwhile, the person chooses", async () => {
  const { engine, its, at, editor, soon } = await open();
  const { promise, resolve } = Promise.withResolvers<void>();
  const taking = its.take(MAIN, async () => {
    await promise;
    const text = BEFORE.replace("counted", "asked");
    engine.files.set(MAIN, text);
    return { kind: "taken", how: "as proposed", text, digest: digestOf(text) };
  });
  await soon();
  editor.type(BEFORE.replace("We counted", "They measured"));
  resolve();
  await taking;
  expect(editor.text).toContain("They measured");
  expect(at().two).toMatchObject({ theirs: "# Methods\n\nWe asked.\n", same: false });
  expect(await at().save()).toBe(false);
  expect(engine.files.get(MAIN)).toContain("We asked");
});

test("a word that is still being written with an input method stays as it is", async () => {
  const { engine, its, writes, at, editor } = await open();
  editor.compose("論");
  await its.take(MAIN, writes());
  expect(engine.files.get(MAIN)).toBe(AFTER);
  expect(at().state.unsaved).toBe(true);
  expect(editor.accepted).toBe(AFTER);
  expect(editor.text).toBe(`${AFTER}論`);
});

test("a file that nobody opened is opened for it, and is the one the page then shows", async () => {
  const { engine, its, at, writes, shown } = await paper();
  engine.files.set(MORE, `# More\n\n${PASSAGE}\n`);
  await its.take(MORE, writes(MORE));
  expect(engine.files.get(MORE)).toBe(`# More\n\n${WORDS}\n`);
  expect(its.state.at?.of.file).toBe(MORE);
  expect(at(MORE).state.unsaved).toBe(false);
  expect(shown(MORE).text).toBe(`# More\n\n${WORDS}\n`);
});

test("one that was written before the text was on a screen can be undone there all the same", async () => {
  const { folder, its, writes, at, made, soon } = await paper();
  await its.take(MAIN, writes());
  await its.take(MAIN, async ({ text }) => {
    const now = text.replace("# Methods", "# The methods");
    return { kind: "taken", how: "changed", text: now, digest: digestOf(now) };
  });
  const begun: string[] = [];
  const put: string[] = [];
  at().show({ dataset: {} } as HTMLElement, { text: "The text", offers: "" });
  const [editor] = made;
  begun.push(editor?.given.text ?? "");
  put.push(...(editor?.puts ?? []));
  expect(begun).toEqual([BEFORE]);
  expect(put).toEqual([" twice", "The m"]);
  expect(editor?.text).toBe("# The methods\n\nWe counted twice.\n");
  // To make the editor is not to type in it.
  expect(at().state.unsaved).toBe(false);
  await soon(PAUSE);
  expect(folder.texts.copies).toEqual([]);
});

test("what somebody else wrote in between is not undone with it", async () => {
  const { engine, its, writes, at, shown } = await paper();
  await its.take(MAIN, writes());
  engine.files.set(MAIN, `${AFTER}\nBy another program.\n`);
  await its.look();
  expect(shown().given.text).toBe(`${AFTER}\nBy another program.\n`);
  expect(at().state.unsaved).toBe(false);
});

test("a file that somebody else changed is read again, and nothing is written over it", async () => {
  const { engine, its, writes, at, editor, typed } = await open();
  engine.files.set(MAIN, `# Introduction\n\n${BEFORE}`);
  const got = await its.take(MAIN, writes());
  // The person has not seen what it says now, and their yes was given beside another text.
  expect(got).toMatchObject({ kind: "changed" });
  expect(typed).toHaveLength(1);
  expect(engine.files.get(MAIN)).toBe(`# Introduction\n\n${BEFORE}`);
  expect(editor.text).toBe(`# Introduction\n\n${BEFORE}`);
  expect(at().state.told).not.toBeNull();
  // It is theirs to say again.
  expect(await its.take(MAIN, writes())).toMatchObject({ kind: "taken" });
});

test("a file that says the same with other bytes is written at once", async () => {
  const { engine, its, writes, typed } = await open();
  engine.instead.set("text/read", {
    kind: "given",
    value: { file: MAIN, text: BEFORE, digest: "other bytes" },
  });
  const takes = vi
    .fn(writes())
    .mockResolvedValueOnce({ kind: "changed", digest: "other bytes" } as Accepted)
    .mockImplementationOnce(async (one) => {
      typed.push(one);
      return { kind: "taken", how: "as proposed", text: AFTER, digest: digestOf(AFTER) };
    });
  expect(await its.take(MAIN, takes)).toMatchObject({ kind: "taken" });
  expect(typed).toEqual([{ text: BEFORE, digest: "other bytes" }]);
});

test("a file that is gone is said to be, and the text stays", async () => {
  const { engine, its, writes, at, editor } = await open();
  engine.files.delete(MAIN);
  expect(await its.take(MAIN, writes())).toMatchObject({ kind: "changed", digest: null });
  expect(at().state.other?.kind).toBe("gone");
  expect(editor.text).toBe(BEFORE);
  expect(await its.take(MAIN, writes())).toEqual({ kind: "unsettled" });
});

test("what the engine does not do changes nothing", async () => {
  const { its, at, editor } = await open();
  const no: Accepted = { kind: "not-taken", said: "no", why: "facts", report: null };
  editor.type(TYPED);
  expect(await its.take(MAIN, async () => no)).toBe(no);
  expect(editor.text).toBe(TYPED);
  expect(at().state).toMatchObject({ unsaved: true, saving: false, other: null });
});
const TYPED = `${BEFORE}\nThen we asked.\n`;

test("while a text has two versions, no change goes in either", async () => {
  const { its, writes, typed, at } = await paper({ copies: [left(TYPED, BEFORE)] });
  expect(await its.take(MAIN, writes())).toEqual({ kind: "unsettled" });
  expect(typed).toEqual([]);
  expect(at().state.found?.text).toBe(TYPED);
  await at().choose(TYPED);
  expect(await its.take(MAIN, writes())).toMatchObject({ kind: "taken" });
  expect(typed.at(-1)?.text).toBe(TYPED);
});

test("nothing is opened for it while it is not known what was not saved before", async () => {
  const { its, writes, typed } = await paper({ busy: 1 });
  expect(await its.take(MAIN, writes())).toEqual({ kind: "unsettled" });
  expect([typed, its.state.open]).toEqual([[], []]);
});

test("where the file cannot be opened, it is said why", async () => {
  const { engine, its, writes } = await paper();
  engine.held.add(MAIN);
  expect(await its.take(MAIN, writes())).toMatchObject({
    kind: "not-opened",
    why: { kind: "refused", said: `${MAIN} is held by another program` },
  });
  expect(await its.take("manuscript/none.md", writes())).toEqual({ kind: "not-opened", why: null });
});

test("the project hears that a file of it was written, once it is", async () => {
  const { writing, its, writes } = await open();
  const state = { ...CLOSED, folder: ROOT, next: { root: ROOT } } as unknown as ProjectState;
  const heard: string[] = [];
  writing.follow({
    state,
    subscribe: () => () => {},
    saving: () => {
      heard.push("begins");
      return () => heard.push("done");
    },
  });
  await its.take(MAIN, writes());
  expect(heard).toEqual(["begins", "done"]);
  await its.take(MAIN, async () => ({ kind: "lost" }));
  expect(heard).toEqual(["begins", "done", "begins"]);
});

test("the person is led to words of the text, once it is on the page", async () => {
  const { its, at, shown } = await open();
  await its.lead(MORE, "# More");
  expect(its.state.at?.of.file).toBe(MORE);
  expect(at(MORE).isLed).toBe(true);
  const more = shown(MORE);
  expect(more.selected).toEqual([0, 6]);
  expect(more.focused).toBe(1);
  expect(at(MORE).isLed).toBe(false);
  // Once, and not each time they come back.
  more.selected = null;
  shown(MORE);
  expect(more.selected).toBeNull();
});

test("words that are no longer there lead to the text, and to none of it", async () => {
  const { its, at, shown } = await open();
  await its.lead(MAIN, "They asked.");
  expect(at().isLed).toBe(false);
  expect(shown().selected).toBeNull();
});

test.each([
  ["a b c", "a c", { from: 2, to: 4, text: "" }],
  ["aa", "aaa", { from: 2, to: 2, text: "a" }],
  ["", "one", { from: 0, to: 0, text: "one" }],
  ["the same", "the same", { from: 8, to: 8, text: "" }],
  // The two signs begin with the same unit, and end with another.
  ["a😀b", "a😁b", { from: 1, to: 3, text: "😁" }],
  // And these begin with another, and end with the same.
  ["𝐀", "𠰀", { from: 0, to: 2, text: "𠰀" }],
])("what makes %j of %j is one piece of it", (was, now, change) => {
  expect(changeTo(was, now)).toEqual(change);
  expect(was.slice(0, change.from) + change.text + was.slice(change.to)).toBe(now);
});
