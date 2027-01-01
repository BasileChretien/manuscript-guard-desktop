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

test("words that are no longer there lead to none of the text, which is said", async () => {
  const { its, at, shown } = await open();
  expect(await its.lead(MAIN, "They asked.")).toBe("not-known");
  expect(at().isLed).toBe(false);
  expect(shown().selected).toBeNull();
});

test("a file that cannot be opened leads to where that is said", async () => {
  const { engine, its } = await paper();
  engine.held.add(MAIN);
  expect(await its.lead(MAIN, "We counted.")).toBe("not-opened");
});

/** The paper with this text on the screen, and the change of the one to the other. */
async function saying(text: string) {
  const all = await paper();
  all.engine.files.set(MAIN, text);
  await all.its.enter();
  const editor = all.shown();
  const change = (was: string, now: string, held: Promise<unknown> = Promise.resolve()) =>
    all.its.take(MAIN, async (one): Promise<Accepted> => {
      await held;
      const text = one.text.replace(was, now);
      all.engine.files.set(MAIN, text);
      return { kind: "taken", how: "as proposed", text, digest: digestOf(text) };
    });
  /** The text, with what the person is led to in brackets. */
  const ledTo = () => {
    Object.assign(editor, { selected: null });
    all.shown();
    const { selected, text } = editor;
    if (!selected) return null;
    const [from, to] = selected;
    return `${text.slice(0, from)}[${text.slice(from, to)}]${text.slice(to)}`;
  };
  return { ...all, editor, change, ledTo };
}

test("the person is led to the change that was made, and not to the same letters elsewhere", async () => {
  const { its, change, editor, ledTo } = await saying("The prose is short.\n\nThe rate fell.\n");
  await change("fell", "rose");
  expect(await its.leadToMade(MAIN, "rose")).toBe("led");
  expect(ledTo()).toBe("The prose is short.\n\nThe rate [rose].\n");
  // Also once they typed before it, and as long as it is there.
  editor.type("Here the prose is short.\n\nThe rate rose.\n");
  expect(await its.leadToMade(MAIN, "rose")).toBe("led");
  expect(ledTo()).toBe("Here the prose is short.\n\nThe rate [rose].\n");
  editor.type("Here the prose is short.\n\nThe rate held.\n");
  expect(await its.leadToMade(MAIN, "rose")).toBe("not-known");
  expect(ledTo()).toBeNull();
});

test("they are shown all of the passage as it reads now, and not only what is new in it", async () => {
  const { its, change, ledTo } = await saying("We counted twice.\n\nWe counted.\n");
  await change("\nWe counted.", "\nWe counted twice.");
  await its.leadToMade(MAIN, "We counted twice.");
  expect(ledTo()).toBe("We counted twice.\n\n[We counted twice.]\n");
});

test("of words that were taken out they are led to where they stood", async () => {
  const { its, change, ledTo, editor } = await saying("We counted. Soon. Then we asked.\n");
  await change("Soon. ", "");
  expect(await its.leadToMade(MAIN, "")).toBe("led");
  expect(ledTo()).toBe("We counted. []Then we asked.\n");
  editor.type("Then we asked.\n");
  expect(await its.leadToMade(MAIN, "")).toBe("not-known");
});

test("a change that was written in a text nobody has opened leads to it as well", async () => {
  const { its, writes, at, shown } = await paper();
  await its.take(MAIN, writes());
  expect(await its.leadToMade(MAIN, WORDS)).toBe("led");
  shown();
  expect(at().here).toMatchObject({ from: 11, to: 28 });
});

// Of a change that only the person can say whether it is in the text: what it would take the place of can
// hold the new words, or the other way round, and it is where the one of them stands.
test.each([
  ["Rates declined sharply.", "declined", "declined sharply", "Rates [declined sharply]."],
  ["Rates declined.", "declined", "declined sharply", "Rates [declined]."],
  ["We counted.", "We counted twice.", "We counted.", "[We counted.]"],
  ["We counted twice.", "We counted twice.", "We counted.", "[We counted twice.]"],
  ["We counted. Then.", "", " Then.", "We counted.[ Then.]"],
  // Nothing of it is there, or in two places, and nobody can tell which it is.
  ["We counted.", "", " Then.", null],
  ["The prose fell.", "rose", "fell", null],
  ["They fell. We fell.", "rose", "fell", null],
])("in %j, %j or %j is looked for where it can only be", async (text, words, passage, led) => {
  const { its, ledTo } = await saying(text);
  expect(await its.lead(MAIN, words, passage)).toBe(led === null ? "not-known" : "led");
  expect(ledTo()).toBe(led);
});

test.each([
  ["the line it would stand in is gone", "\n"],
  ["the word after it is", "We counted .\n"],
  ["the words on both sides of it are", "We .\n"],
  ["other words were typed at the same place", "We counted some visits.\n"],
])("words that are only added wait for the person where %s", async (_, typed) => {
  const { engine, at, change, editor, soon } = await saying("We counted visits.\n");
  const { promise, resolve } = Promise.withResolvers<void>();
  const taking = change("visits", "all visits", promise);
  await soon();
  editor.type(typed);
  resolve();
  await taking;
  expect(editor.text).toBe(typed);
  expect(at().two).toEqual({ mine: typed, theirs: "We counted all visits.\n", same: false });
  expect(engine.files.get(MAIN)).toBe("We counted all visits.\n");
});

// Two words that differ can share letters, and the change must not go in what is left of the one it was for.
test.each([
  ["We counted 12 visits.\n", "12", "120", "We counted 42 visits.\n"],
  ["The rate fell.\n", "fell", "fall", "The rate held.\n"],
  ["The rate fell.\n", "fell", "fall", "The rate felt low.\n"],
  ["The ratio was 1.82.\n", "1.82", "1.82 (95% CI)", "The ratio was 2.82.\n"],
  ["共纳入12例。\n", "12", "120", "共纳入42例。\n"],
])(
  "in %j, %j to %j waits for the person where the word was typed over: %j",
  async (text, was, now, typed) => {
    const { at, change, editor, soon } = await saying(text);
    const { promise, resolve } = Promise.withResolvers<void>();
    const taking = change(was, now, promise);
    await soon();
    editor.type(typed);
    resolve();
    await taking;
    expect(editor.text).toBe(typed);
    expect(at().two).toMatchObject({ mine: typed, theirs: text.replace(was, now) });
  },
);

test("no word comes in the text that neither the person nor the assistant wrote", async () => {
  // Chance that is the same at each run.
  let last = 7;
  const chance = (below: number) => {
    last = (last * 48271) % 2147483647;
    return last % below;
  };
  const digit = () => "124."[chance(4)] as string;
  const some = () => Array.from({ length: 2 + chance(3) }, digit).join("");
  /** The word with one digit changed, taken out or put in: two that come of the same one share the rest. */
  const near = (word: string) => {
    const [at, how] = [chance(word.length + 1), chance(3)];
    return word.slice(0, at) + (how === 1 ? "" : digit()) + word.slice(how === 2 ? at : at + 1);
  };
  /** The words with one of them changed, gone, or with another before it. */
  const other = (words: string[], at: number) => {
    const how = chance(5);
    const put = how === 0 ? [] : [how < 3 ? near(words[at] as string) : some()];
    return words.toSpliced(at, how === 4 ? 0 : 1, ...put);
  };
  const text = (words: string[]) => `${words.join(" ")}\n`;
  const ended = { put: 0, waits: 0 };
  for (let round = 0; round < 300; round++) {
    const was = [some(), some(), some()];
    const place = chance(3);
    const [theirs, mine] = [other(was, place), other(was, chance(2) ? place : chance(3))];
    const { at, change, editor, soon } = await saying(text(was));
    const { promise, resolve } = Promise.withResolvers<void>();
    const taking = change(text(was), text(theirs), promise);
    await soon();
    editor.type(text(mine));
    resolve();
    await taking;
    ended[at().two ? "waits" : "put"] += 1;
    const strange = editor.text
      .split(/\s+/)
      .filter((one) => ![...theirs, ...mine, ""].includes(one));
    expect(strange, `${text(was)}${text(theirs)}${text(mine)}${editor.text}`).toEqual([]);
  }
  // Both happen, or nothing was looked at.
  expect(Math.min(ended.put, ended.waits)).toBeGreaterThan(50);
});

test("a change that waits for the person does not lead to the one before it", async () => {
  const { its, at, change, editor, soon, ledTo } = await saying("We fell.\n\nWe counted visits.\n");
  await change("fell", "rose");
  const { promise, resolve } = Promise.withResolvers<void>();
  const taking = change("visits", "all visits", promise);
  await soon();
  editor.type("We rose.\n\nWe counted some visits.\n");
  resolve();
  await taking;
  expect(at().two).not.toBeNull();
  expect(await its.leadToMade(MAIN, "We counted all visits.")).toBe("not-known");
  expect(ledTo()).toBeNull();
});

test("and stand where they belong where only the rest was typed at", async () => {
  const { at, change, editor, soon } = await saying("We counted visits.\n");
  const { promise, resolve } = Promise.withResolvers<void>();
  const taking = change("visits", "all visits", promise);
  await soon();
  editor.type("They counted visits.\n\nThen.\n");
  resolve();
  await taking;
  expect([editor.text, at().two]).toEqual(["They counted all visits.\n\nThen.\n", null]);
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

test("what a file says is read from it, and of one that is open it is what the screen has", async () => {
  const { its, engine, shown } = await paper();
  expect(await its.says(MAIN)).toBe(BEFORE);
  // To ask for it opens nothing.
  expect(its.state.open).toEqual([]);
  engine.held.add(MORE);
  expect(await its.says(MORE)).toBeNull();
  await its.open(MAIN);
  await its.enter();
  shown().type(`${BEFORE}More.`);
  expect(await its.says(MAIN)).toBe(`${BEFORE}More.`);
});

test("where another program has changed it since, what it says is what is there now", async () => {
  const { its, engine } = await open();
  engine.files.set(MAIN, AFTER);
  expect(await its.says(MAIN)).toBe(AFTER);
});
