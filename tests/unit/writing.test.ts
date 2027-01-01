import "vscode-jsonrpc/node";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Answer } from "../../src/engine/client.ts";
import { type Finding, readReport } from "../../src/findings/findings.ts";
import { CLOSED, type ProjectState } from "../../src/project/project.ts";
import type { OpenText } from "../../src/write/open-text.ts";
import { PAUSE } from "../../src/write/unsaved.ts";
import { MEANWHILE, Writing } from "../../src/write/writing.ts";
import { USABLE } from "../support/usable.ts";
import {
  digestOf,
  editors,
  left,
  MAIN,
  MORE,
  noChecks,
  numberChecks,
  ROOT,
  refused,
  StandInFolder,
  StandInTexts,
} from "../support/writing.ts";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const AT_FIRST = "# Methods\n\nWe counted.\n";
const TYPED = `${AT_FIRST}\nThen we asked.\n`;
const THEIRS = `# Introduction\n\n${AT_FIRST}`;
const HOST = { dataset: {} } as HTMLElement;
/** What the engine says of a file whose bytes are no text. */
const UNREADABLE: Answer = { kind: "refused", code: -32602, said: "it is not UTF-8", data: null };

/** The page as the person comes to it, with the first file on the screen. */
async function writing({
  files = {},
  copies = [] as ReturnType<typeof left>[],
  live = noChecks(),
} = {}) {
  const engine = new StandInTexts();
  for (const [file, text] of Object.entries(files)) engine.files.set(file, String(text));
  const folder = new StandInFolder();
  folder.copies = copies;
  const { edit, made } = editors();
  const one = new Writing(engine, folder.unsaved, folder.aside, live, edit);
  const paper = one.of(ROOT);
  await paper.enter();
  const at = (): OpenText => {
    if (!paper.state.at) throw new Error("no file is open");
    return paper.state.at;
  };
  const shown = () => {
    at().show({ dataset: {} } as HTMLElement, { text: "The text", offers: "What can be put here" });
    const last = made.at(-1);
    if (!last) throw new Error("no editor was made");
    return last;
  };
  const settled = () => vi.advanceTimersByTimeAsync(PAUSE);
  /** All that waits for nothing else is done. */
  const soon = () => vi.advanceTimersByTimeAsync(0);
  return { engine, folder, one, paper, at, shown, made, settled, soon };
}

/** The app as it starts while another program has a copy, and the person comes to the page. */
async function held({ copies = [] as ReturnType<typeof left>[] } = {}) {
  const folder = new StandInFolder();
  Object.assign(folder, { copies, busy: 1 });
  const one = new Writing(
    new StandInTexts(),
    folder.unsaved,
    folder.aside,
    noChecks(),
    editors().edit,
  );
  const paper = one.of(ROOT);
  void paper.enter();
  await vi.advanceTimersByTimeAsync(0);
  return { folder, one, paper };
}

/** The app as it starts while the folder of its copies cannot be read, and the person comes to the page. */
async function failing() {
  const folder = new StandInFolder();
  folder.copies = [left(TYPED, AT_FIRST)];
  folder.failure = { code: "not-kept", quoted: "no access" };
  const one = new Writing(
    new StandInTexts(),
    folder.unsaved,
    folder.aside,
    noChecks(),
    editors().edit,
  );
  const paper = one.of(ROOT);
  void paper.enter();
  await vi.advanceTimersByTimeAsync(0);
  return { folder, one, paper };
}

/** A project that tells of what changes in its folder. */
function watched(one: Writing) {
  const next = { root: ROOT } as ProjectState["next"];
  const state: ProjectState = { ...CLOSED, folder: ROOT, next };
  let told = () => {};
  const subscribe = (hear: () => void) => {
    told = hear;
    return () => {};
  };
  /** The saves the project was told of: those that began, and those that are over. */
  const saves = { begun: [] as string[], over: 0 };
  const saving = (root: string) => {
    saves.begun.push(root);
    return () => {
      saves.over += 1;
    };
  };
  const leave = one.follow({ state, subscribe, saving });
  const tell = async (change: Partial<ProjectState>) => {
    Object.assign(state, change);
    told();
    await vi.advanceTimersByTimeAsync(0);
  };
  return Object.assign(tell, { saves, leave });
}

test("the first file is on the screen, and all of it is saved", async () => {
  const { paper, at, shown } = await writing();
  expect(paper.state.files?.files.map((one) => one.file)).toEqual([MAIN, MORE]);
  expect(at().of).toEqual({ project: ROOT, file: MAIN });
  expect(shown().text).toBe(AT_FIRST);
  expect(at().state).toMatchObject({ unsaved: false, saving: false, other: null, found: null });
  expect(paper.unsaved).toEqual([]);
});

test("what is typed is in the file once it is saved, and not before", async () => {
  const { engine, folder, paper, at, shown, settled } = await writing();
  shown().type(TYPED);
  expect(paper.unsaved).toEqual([MAIN]);
  await settled();
  expect(folder.texts.copies).toEqual([TYPED]);
  expect(engine.files.get(MAIN)).toBe(AT_FIRST);
  expect(await at().save()).toBe(true);
  expect(engine.files.get(MAIN)).toBe(TYPED);
  expect(at().state).toMatchObject({ unsaved: false, saving: false, trouble: null });
  await settled();
  expect(folder.texts.copies).toEqual([]);
  // And again, over what it saved itself.
  shown().type(AT_FIRST);
  expect(await at().save()).toBe(true);
  expect(engine.files.get(MAIN)).toBe(AT_FIRST);
});

test("with nothing to save, the engine is not asked", async () => {
  const { engine, at, shown } = await writing();
  shown().type(TYPED);
  shown().type(AT_FIRST);
  expect(at().state.unsaved).toBe(false);
  expect(await at().save()).toBe(true);
  expect(engine.asked).not.toContain("save");
});

test("what is typed while a save runs stays unsaved, and has its copy", async () => {
  const { engine, folder, at, shown, settled } = await writing();
  const { promise, resolve } = Promise.withResolvers<void>();
  engine.holds.set("text/save", promise);
  shown().type(TYPED);
  const saving = at().save();
  await settled();
  expect(at().state.saving).toBe(true);
  shown().type(`${TYPED}\nMore.\n`);
  resolve();
  expect(await saving).toBe(false);
  expect(engine.files.get(MAIN)).toBe(TYPED);
  expect(at().state).toMatchObject({ unsaved: true, saving: false });
  await settled();
  expect(folder.copies).toMatchObject([{ text: `${TYPED}\nMore.\n`, digest: digestOf(TYPED) }]);
  expect(await at().save()).toBe(true);
});

test("half a word is not saved, and is not in the way of a save", async () => {
  const { engine, folder, at, shown, settled } = await writing();
  const editor = shown();
  editor.type(TYPED);
  editor.compose("かんj");
  expect(await at().save()).toBe(false);
  expect(engine.files.get(MAIN)).toBe(TYPED);
  await settled();
  // The copy has it all the same: a crash is to cost no more than it must.
  expect(folder.texts.copies).toEqual([`${TYPED}かんj`]);
  editor.accept();
  expect(await at().save()).toBe(true);
  expect(engine.files.get(MAIN)).toBe(`${TYPED}かんj`);
});

test("a text with half a character in it is saved with the rest whole", async () => {
  const { engine, at, shown } = await writing();
  shown().type("One \ud83d and more.\n");
  expect(await at().save()).toBe(true);
  expect(engine.files.get(MAIN)).toBe("One \ufffd and more.\n");
});

test("why a save did nothing is said, the text stays unsaved, and it can be tried again", async () => {
  const { engine, at, shown } = await writing();
  shown().type(TYPED);
  const held = { kind: "refused", code: -32004, said: "Word has it", data: null } as const;
  engine.instead.set("text/save", held);
  expect(await at().save()).toBe(false);
  expect(at().state).toMatchObject({
    unsaved: true,
    trouble: { kind: "held", said: "Word has it" },
  });
  engine.instead.set("text/save", { kind: "lost" });
  await at().save();
  expect(at().state).toMatchObject({ unsaved: true, trouble: { kind: "lost" } });
  engine.instead.set("text/save", { kind: "given", value: { digest: 5 } });
  await at().save();
  expect(at().state).toMatchObject({ unsaved: true, trouble: { kind: "unread" } });
  expect(await at().save()).toBe(true);
  expect(at().state.trouble).toBeNull();
});

test("a save the engine made and could not tell of is known for one", async () => {
  const { engine, at, shown } = await writing();
  shown().type(TYPED);
  engine.files.set(MAIN, TYPED);
  expect(await at().save()).toBe(true);
  expect(at().state.other).toBeNull();
});

test("somebody else's change is shown and said where nothing is unsaved", async () => {
  const { engine, folder, paper, at, shown, settled } = await writing();
  const editor = shown();
  engine.files.set(MAIN, THEIRS);
  await paper.look();
  expect(editor.text).toBe(THEIRS);
  expect(at().state).toMatchObject({ unsaved: false, told: { before: AT_FIRST, now: THEIRS } });
  // A second one before the person has looked is said with the first.
  engine.files.set(MAIN, `${THEIRS}\nEnd.\n`);
  await paper.look();
  expect(at().state.told).toEqual({ before: AT_FIRST, now: `${THEIRS}\nEnd.\n` });
  at().seen();
  expect(at().state.told).toBeNull();
  await settled();
  expect(folder.texts).toEqual({ copies: [], versions: [] });
  // What is typed on it is saved over it.
  editor.type(TYPED);
  expect(await at().save()).toBe(true);
});

test("a change to a file with unsaved text changes nothing, and nothing is saved over it", async () => {
  const { engine, folder, paper, at, shown, settled } = await writing();
  const editor = shown();
  editor.type(TYPED);
  engine.files.set(MAIN, THEIRS);
  await paper.look();
  expect(editor.text).toBe(TYPED);
  expect(at().two).toEqual({ mine: TYPED, theirs: THEIRS, same: false });
  expect(await at().save()).toBe(false);
  expect(engine.files.get(MAIN)).toBe(THEIRS);
  await settled();
  // The copy still says which file it was typed on.
  expect(folder.copies).toMatchObject([{ text: TYPED, digest: digestOf(AT_FIRST) }]);
});

test("while the person has two versions before them, a save does not even ask the engine", async () => {
  const { engine, paper, at, shown } = await writing();
  shown().type(TYPED);
  engine.files.set(MAIN, THEIRS);
  await paper.look();
  // It is again what this was typed on, which the page does not know yet: the engine would save.
  engine.files.set(MAIN, AT_FIRST);
  expect(await at().save()).toBe(false);
  expect(engine.asked).not.toContain("save");
  expect(engine.files.get(MAIN)).toBe(AT_FIRST);
  await paper.look();
  expect(at().state.other).toBeNull();
  expect(await at().save()).toBe(true);
  expect(engine.files.get(MAIN)).toBe(TYPED);
});

test("a save finds such a change by itself, where the folder is not watched", async () => {
  const { engine, at, shown } = await writing();
  shown().type(TYPED);
  engine.files.set(MAIN, THEIRS);
  expect(await at().save()).toBe(false);
  expect(engine.files.get(MAIN)).toBe(THEIRS);
  expect(at().state.other).toMatchObject({ kind: "changed", text: THEIRS });
});

test.each([
  ["mine", TYPED, [["file", THEIRS]]],
  ["the file’s", THEIRS, [["mine", TYPED]]],
  [
    "some of each",
    "# Both\n",
    [
      ["file", THEIRS],
      ["mine", TYPED],
    ],
  ],
])("of two versions, %s is taken and what is not taken is kept", async (_name, text, versions) => {
  const { engine, folder, paper, at, shown, settled } = await writing();
  const editor = shown();
  editor.type(TYPED);
  engine.files.set(MAIN, THEIRS);
  await paper.look();
  expect(await at().choose(text)).toBe(true);
  expect(folder.texts.versions).toEqual(versions);
  expect(editor.text).toBe(text);
  expect(at().two).toBeNull();
  // It is not in the file by that. The person saves it, over the version they have seen.
  expect(engine.files.get(MAIN)).toBe(THEIRS);
  expect(at().state.unsaved).toBe(text !== THEIRS);
  await settled();
  expect(folder.texts.copies).toEqual(text === THEIRS ? [] : [text]);
  expect(await at().save()).toBe(true);
  expect(engine.files.get(MAIN)).toBe(text);
});

test("where the other version cannot be kept, none is taken", async () => {
  const { engine, folder, paper, at, shown } = await writing();
  shown().type(TYPED);
  engine.files.set(MAIN, THEIRS);
  await paper.look();
  folder.failure = { code: "not-kept", quoted: "the disk is full" };
  expect(await at().choose(THEIRS)).toBe(false);
  expect(at().state.unkept).toBe("the disk is full");
  expect(at().text).toBe(TYPED);
  folder.failure = undefined;
  expect(await at().choose(THEIRS)).toBe(true);
  expect(at().state.unkept).toBeNull();
});

test("a file that changes again while the person chooses is put to them again", async () => {
  const { engine, folder, paper, at, shown } = await writing();
  shown().type(TYPED);
  engine.files.set(MAIN, THEIRS);
  await paper.look();
  const keeps = folder.aside.keep;
  const { promise, resolve } = Promise.withResolvers<void>();
  folder.aside.keep = async (...given) => {
    await promise;
    await keeps(...given);
  };
  const choosing = at().choose(TYPED);
  engine.files.set(MAIN, "# Another\n");
  await paper.look();
  resolve();
  expect(await choosing).toBe(false);
  expect(at().two).toMatchObject({ mine: TYPED, theirs: "# Another\n" });
});

test("a change that is taken back, or that is the same as what was typed, leaves nothing to choose", async () => {
  const { engine, paper, at, shown } = await writing();
  shown().type(TYPED);
  engine.files.set(MAIN, THEIRS);
  await paper.look();
  engine.files.set(MAIN, AT_FIRST);
  await paper.look();
  expect(at().state).toMatchObject({ other: null, unsaved: true });
  engine.files.set(MAIN, TYPED);
  await paper.look();
  expect(at().state).toMatchObject({ other: null, unsaved: false });
});

test("text whose file is gone stays, is kept, and is saved once the file is back", async () => {
  const { engine, folder, paper, at, shown, settled } = await writing();
  const editor = shown();
  engine.files.delete(MAIN);
  await paper.look();
  expect(at().state).toMatchObject({ unsaved: true, other: { kind: "gone" } });
  expect(editor.text).toBe(AT_FIRST);
  await settled();
  expect(folder.texts.copies).toEqual([AT_FIRST]);
  expect(await at().save()).toBe(false);
  engine.files.set(MAIN, AT_FIRST);
  await paper.look();
  expect(at().state).toMatchObject({ unsaved: false, other: null });
  await settled();
  expect(folder.texts.copies).toEqual([]);
});

test("a save to a file that went says so", async () => {
  const { engine, at, shown } = await writing();
  shown().type(TYPED);
  engine.files.delete(MAIN);
  expect(await at().save()).toBe(false);
  expect(at().state.other).toEqual({ kind: "gone" });
});

test("text whose file is gone can be closed, and is among what is kept", async () => {
  const { engine, folder, paper, at, shown, settled } = await writing();
  const editor = shown();
  editor.type(TYPED);
  engine.files.delete(MAIN);
  await paper.look();
  folder.failure = new Error("no room");
  await paper.close(at());
  expect(paper.state.open).toHaveLength(1);
  folder.failure = undefined;
  await paper.close(at());
  expect(paper.state).toMatchObject({ open: [], at: null, versions: [{ text: TYPED }] });
  expect(editor.ended).toBe(true);
  await settled();
  expect(folder.texts.copies).toEqual([]);
  await paper.drop(paper.state.versions[0] as (typeof paper.state.versions)[number]);
  expect(paper.state.versions).toEqual([]);
});

const LETTER = "covering-letters/demo-journal.md";
const WRITTEN = "To the editor\n\nIt is about age.\n";

/** The covering letter on the screen, which is then no longer the one of the next submission. */
async function earlier(typed: string | null = null) {
  const all = await writing({ files: { [LETTER]: WRITTEN } });
  await all.paper.open(LETTER);
  if (typed !== null) all.shown().type(typed);
  all.engine.unlisted.add(LETTER);
  await all.paper.look();
  return all;
}

test("a letter that is no longer the next one is not taken for one whose file is gone", async () => {
  const { engine, folder, paper, at, settled } = await earlier();
  expect(at().state).toMatchObject({ other: { kind: "earlier" }, unsaved: false, trouble: null });
  expect(paper.gone.map((one) => one.of.file)).toEqual([LETTER]);
  // Each look asks anew, and nothing that was known changes.
  const { state } = at();
  await paper.look();
  expect(at().state).toBe(state);
  expect(await paper.save()).toBe(true);
  expect(engine.asked).not.toContain("save");
  await settled();
  expect(folder.copies).toEqual([]);
  await paper.close(at());
  expect(paper.state.at).toBeNull();
  expect(paper.state.open).toHaveLength(1);
});

test("such a letter is kept as it is closed, since its file can have gone meanwhile", async () => {
  const { engine, folder, paper, at } = await earlier();
  // To the engine it is no part of the text, there or not.
  engine.files.delete(LETTER);
  await paper.look();
  expect(at().state.other?.kind).toBe("earlier");
  await paper.close(at());
  expect(folder.texts.versions).toEqual([["mine", WRITTEN]]);
});

test("what was typed in such a letter stays unsaved, and is kept as the text is closed", async () => {
  const typed = `${WRITTEN}And sex.\n`;
  const { engine, folder, paper, at, settled } = await earlier(typed);
  expect(at().state).toMatchObject({ other: { kind: "earlier" }, unsaved: true });
  expect(await paper.save()).toBe(false);
  expect(engine.files.get(LETTER)).toBe(WRITTEN);
  await settled();
  expect(folder.texts.copies).toEqual([typed]);
  await paper.close(at());
  await settled();
  expect(folder.texts).toEqual({ copies: [], versions: [["mine", typed]] });
});

test("where it is the next one again, it is written and saved as before", async () => {
  const typed = `${WRITTEN}And sex.\n`;
  const { engine, paper, at } = await earlier(typed);
  engine.unlisted.clear();
  await paper.look();
  expect(at().state).toMatchObject({ other: null, unsaved: true });
  expect(await paper.save()).toBe(true);
  expect(engine.files.get(LETTER)).toBe(typed);
});

test("where it is back and cannot be read yet, that is said", async () => {
  const { engine, paper, at } = await earlier();
  engine.unlisted.clear();
  engine.held.add(LETTER);
  await paper.look();
  expect(at().state.other).toMatchObject({ kind: "unread" });
});

test("a letter whose file went is gone, and stays unsaved though it is no longer the next one", async () => {
  const { engine, paper, at } = await writing({ files: { [LETTER]: WRITTEN } });
  await paper.open(LETTER);
  engine.files.delete(LETTER);
  await paper.look();
  expect(at().state).toMatchObject({ other: { kind: "gone" }, unsaved: true });
  engine.unlisted.add(LETTER);
  await paper.look();
  expect(at().state).toMatchObject({ other: { kind: "earlier" }, unsaved: true });
});

test.each([
  ["it stopped", { kind: "lost" }, { kind: "lost" }],
  ["another reason", refused(-32004, "it is held"), { kind: "refused", said: "it is held" }],
  [
    "what the app cannot read",
    refused(-32003, "it changed", { digest: 3 }),
    { kind: "refused", said: "it changed" },
  ],
] as const)(
  "where the engine does not say which of the two it is, that is said: %s",
  async (_, answer, why) => {
    const { engine, paper, at } = await writing({ files: { [LETTER]: WRITTEN } });
    await paper.open(LETTER);
    engine.unlisted.add(LETTER);
    engine.instead.set("text/reworded", answer);
    await paper.look();
    expect(at().state).toMatchObject({ other: { kind: "unread", why }, unsaved: false });
    // The next look knows, and what is known stands where the one after it does not.
    for (const now of [null, answer]) {
      if (now) engine.instead.set("text/reworded", now);
      await paper.look();
      expect(at().state.other).toEqual({ kind: "earlier" });
    }
  },
);

test("a letter that is one of the text again by the time it is asked of stays as it is", async () => {
  const { engine, paper, at } = await writing({ files: { [LETTER]: WRITTEN } });
  await paper.open(LETTER);
  const { state } = at();
  engine.unlisted.add(LETTER);
  for (const answer of [
    { kind: "given", value: { file: LETTER, report: {} } },
    // It was written again just now, and the next look reads it.
    refused(-32003, "it changed", { digest: digestOf("other") }),
  ] as const) {
    engine.instead.set("text/reworded", answer);
    await paper.look();
    expect(at().state).toBe(state);
  }
});

test("a file that cannot be read at this moment is as it was", async () => {
  const { engine, paper, at, shown } = await writing();
  const editor = shown();
  editor.type(TYPED);
  const files = [{ file: MAIN, part: "main", format: "markdown", digest: null, named_by: null }];
  engine.instead.set("text/files", { kind: "given", value: { files, left_out: [] } });
  await paper.look();
  expect(at().state).toMatchObject({ other: null, unsaved: true });
});

test("a list that cannot be had says why, and leaves what is open", async () => {
  const { engine, paper, at } = await writing();
  const said = "paper.yaml, line 3: a value is missing";
  engine.instead.set("text/files", { kind: "refused", code: -32602, said, data: null });
  await paper.look();
  expect(paper.state).toMatchObject({ failed: { kind: "refused", said }, files: { leftOut: [] } });
  expect(at().state.other).toBeNull();
  engine.instead.set("text/files", {
    kind: "given",
    value: { files: [{ file: 3 }], left_out: [] },
  });
  await paper.look();
  expect(paper.state.failed).toEqual({ kind: "unread" });
  await paper.look();
  expect(paper.state.failed).toBeNull();
});

test("what a look finds is held to the save before it", async () => {
  const { engine, paper, at, shown } = await writing();
  const { promise, resolve } = Promise.withResolvers<void>();
  engine.holds.set("text/save", promise);
  shown().type(TYPED);
  const saving = at().save();
  // The folder is said to have changed by the save itself, before its answer is here.
  const looking = paper.look();
  void paper.look();
  await vi.advanceTimersByTimeAsync(0);
  shown().type(`${TYPED}\nMore.\n`);
  resolve();
  await Promise.all([saving, looking]);
  expect(at().state).toMatchObject({ other: null, told: null, unsaved: true });
  expect(engine.asked.filter((one) => one === "files")).toHaveLength(2);
});

test("another file has its own text, and going back loses nothing of the first", async () => {
  const { engine, paper, at, shown, made } = await writing();
  shown().type(TYPED);
  await paper.open(MORE);
  expect(at().of.file).toBe(MORE);
  shown().type("# More and more\n");
  expect(paper.unsaved).toEqual([MAIN, MORE]);
  await paper.open(MAIN);
  expect(at().text).toBe(TYPED);
  shown();
  expect(made).toHaveLength(2);
  expect(await paper.save()).toBe(true);
  expect([...engine.files.values()]).toEqual([TYPED, "# More and more\n"]);
});

test("of two files asked for one after the other, the last is shown, though the first comes later", async () => {
  const third = "manuscript/third.md";
  const { engine, paper, at, soon } = await writing({ files: { [third]: "3\n" } });
  const [slow, fast] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
  engine.holds.set("text/read", slow.promise);
  const first = paper.open(MORE);
  await soon();
  engine.holds.set("text/read", fast.promise);
  const last = paper.open(third);
  await soon();
  expect(paper.state.opening).toBe(third);
  fast.resolve();
  await last;
  expect(at().of.file).toBe(third);
  slow.resolve();
  await first;
  expect(at().of.file).toBe(third);
  expect(paper.state).toMatchObject({ opening: null, unopened: null });
});

test("a file that cannot be opened says why, and the one that was open stays", async () => {
  const { engine, paper, at } = await writing();
  const said = `${MORE} is not UTF-8 text`;
  engine.instead.set("text/read", { kind: "refused", code: -32602, said, data: null });
  await paper.open(MORE);
  expect(paper.state).toMatchObject({ unopened: { file: MORE, why: { said } }, opening: null });
  expect(at().of.file).toBe(MAIN);
  await paper.open(MORE);
  expect(paper.state.unopened).toBeNull();
});

test("the project's text is the same one when the person comes back to it", async () => {
  const { one, paper, shown } = await writing();
  shown().type(TYPED);
  expect(one.of("c:/papers/論文/")).toBe(paper);
  expect(one.of("C:\\papers\\other")).not.toBe(paper);
  await paper.enter();
  expect(paper.unsaved).toEqual([MAIN]);
});

test("it looks again each time the folder has changed and is still", async () => {
  const { engine, one, paper } = await writing();
  const tell = watched(one);
  const looks = () => engine.asked.filter((what) => what === "files").length;
  const before = looks();
  const says = async (change: Partial<ProjectState>) => {
    await tell(change);
    return looks() - before;
  };
  expect(await says({ changes: 1, changing: true })).toBe(0);
  expect(await says({ changes: 2, changing: false })).toBe(1);
  // Something else of the project, such as a check that has ended.
  expect(await says({})).toBe(1);
  engine.files.set(MAIN, THEIRS);
  expect(await says({ changes: 3 })).toBe(2);
  expect(paper.state.at?.text).toBe(THEIRS);
});

test("a first list that was refused is asked for again once the folder has changed", async () => {
  const engine = new StandInTexts();
  const said = "paper.yaml, line 3: a value is missing";
  engine.instead.set("text/files", { kind: "refused", code: -32602, said, data: null });
  const folder = new StandInFolder();
  const one = new Writing(engine, folder.unsaved, folder.aside, noChecks(), editors().edit);
  const tell = watched(one);
  // Nobody is at the page yet.
  await tell({ changes: 1 });
  expect(engine.asked).toEqual([]);
  const paper = one.of(ROOT);
  await paper.enter();
  expect(paper.state).toMatchObject({ files: null, failed: { said } });
  await tell({ changes: 2 });
  expect(paper.state).toMatchObject({ failed: null, at: { of: { file: MAIN } } });
});

test("text from before the app ended waits for the person, and is typed on by nobody meanwhile", async () => {
  const { folder, paper, at, settled } = await writing({ copies: [left(TYPED, AT_FIRST)] });
  expect(at().two).toEqual({ mine: TYPED, theirs: AT_FIRST, same: true });
  expect(at().state.found?.kept).toBeGreaterThan(0);
  expect(paper.unsaved).toEqual([MAIN]);
  expect(await at().save()).toBe(false);
  await settled();
  expect(folder.texts.copies).toEqual([TYPED]);
});

test("taken back, it is unsaved text, and the file it was typed on needs no keeping", async () => {
  const { engine, folder, at, shown, settled } = await writing({ copies: [left(TYPED, AT_FIRST)] });
  expect(await at().choose(TYPED)).toBe(true);
  expect(shown().text).toBe(TYPED);
  expect(at().state).toMatchObject({ found: null, unsaved: true });
  await settled();
  expect(folder.texts).toEqual({ copies: [TYPED], versions: [] });
  expect(await at().save()).toBe(true);
  expect(engine.files.get(MAIN)).toBe(TYPED);
});

test("dropped, it goes, and is among what is kept for a while", async () => {
  const { folder, at, shown, settled } = await writing({ copies: [left(TYPED, AT_FIRST)] });
  expect(await at().choose(AT_FIRST)).toBe(true);
  expect(shown().text).toBe(AT_FIRST);
  await settled();
  expect(folder.texts).toEqual({ copies: [], versions: [["mine", TYPED]] });
  expect(at().state.unsaved).toBe(false);
});

test("typed on another version than the file is now, neither is lost", async () => {
  const { folder, at } = await writing({
    files: { [MAIN]: THEIRS },
    copies: [left(TYPED, AT_FIRST)],
  });
  expect(at().two).toEqual({ mine: TYPED, theirs: THEIRS, same: false });
  await at().choose(TYPED);
  expect(folder.texts.versions).toEqual([["file", THEIRS]]);
});

test("a file that changes while such a text waits is the one it is held against", async () => {
  const { engine, paper, at } = await writing({ copies: [left(TYPED, AT_FIRST)] });
  engine.files.set(MAIN, THEIRS);
  await paper.look();
  expect(at().two).toEqual({ mine: TYPED, theirs: THEIRS, same: false });
  engine.files.delete(MAIN);
  await paper.look();
  // There is nothing to choose from any more, and what was typed is what is left.
  expect(at().two).toBeNull();
  expect(at().text).toBe(TYPED);
  expect(at().state).toMatchObject({ unsaved: true, other: { kind: "gone" } });
});

test("where the file goes for a moment while such a text waits, the choice is there again", async () => {
  const { engine, folder, paper, at, settled } = await writing({
    files: { [MAIN]: THEIRS },
    copies: [left(TYPED, AT_FIRST)],
  });
  engine.files.delete(MAIN);
  await paper.look();
  expect(at().text).toBe(TYPED);
  await settled();
  // After another crash it is still to be held to the file it was typed on.
  expect(folder.copies).toMatchObject([{ text: TYPED, digest: digestOf(AT_FIRST) }]);
  engine.files.set(MAIN, THEIRS);
  await paper.look();
  expect(at().two).toEqual({ mine: TYPED, theirs: THEIRS, same: false });
  expect(at().state.other).toBeNull();
  expect(await at().save()).toBe(false);
  expect(engine.files.get(MAIN)).toBe(THEIRS);
  expect(await at().choose(TYPED)).toBe(true);
  expect(folder.texts.versions).toEqual([["file", THEIRS]]);
  expect(await at().save()).toBe(true);
  expect(engine.files.get(MAIN)).toBe(TYPED);
});

test("what is typed on such a text while its file is away is in the choice, and in the copy", async () => {
  const { engine, folder, paper, at, shown, settled } = await writing({
    files: { [MAIN]: THEIRS },
    copies: [left(TYPED, AT_FIRST)],
  });
  engine.files.delete(MAIN);
  await paper.look();
  const more = `${TYPED}\nAnd more.\n`;
  expect(shown().text).toBe(TYPED);
  shown().type(more);
  // A second look at a file that is still away changes nothing.
  await paper.look();
  await settled();
  expect(folder.copies).toMatchObject([{ text: more, digest: digestOf(AT_FIRST) }]);
  engine.files.set(MAIN, "# Another\n");
  await paper.look();
  expect(at().two).toEqual({ mine: more, theirs: "# Another\n", same: false });
  // The person is in the text, and stays there until they ask for the two.
  expect(at().state.other).toMatchObject({ kind: "changed" });
  await settled();
  expect(folder.copies).toMatchObject([{ text: more, digest: digestOf(AT_FIRST) }]);
  // It goes once more, and what was typed is not put back to what was found.
  engine.files.delete(MAIN);
  await paper.look();
  expect(shown().text).toBe(more);
  engine.files.set(MAIN, more);
  await paper.look();
  expect(at().state).toMatchObject({ found: null, other: null, unsaved: false });
  expect(shown().text).toBe(more);
  await settled();
  expect(folder.texts.copies).toEqual([]);
});

test("somebody who types on such a text goes on where its file is back as it was typed on", async () => {
  const { engine, folder, paper, at, shown, settled } = await writing({
    files: { [MAIN]: THEIRS },
    copies: [left(TYPED, AT_FIRST)],
  });
  engine.files.delete(MAIN);
  await paper.look();
  const more = `${TYPED}\nAnd more.\n`;
  shown().type(more);
  engine.files.set(MAIN, AT_FIRST);
  await paper.look();
  // Nobody else has anything in it, so there is nothing to choose.
  expect(at().two).toBeNull();
  expect(at().state).toMatchObject({ unsaved: true, other: null, found: null });
  await settled();
  expect(folder.copies).toMatchObject([{ text: more, digest: digestOf(AT_FIRST) }]);
  expect(await at().save()).toBe(true);
  expect(engine.files.get(MAIN)).toBe(more);
});

test("nor is such a text replaced where it says what the file said before", async () => {
  const { engine, paper, at, shown } = await writing({
    files: { [MAIN]: THEIRS },
    copies: [left(TYPED, AT_FIRST)],
  });
  engine.files.delete(MAIN);
  await paper.look();
  shown().type(THEIRS);
  engine.files.set(MAIN, "# Another\n");
  await paper.look();
  expect(shown().text).toBe(THEIRS);
  expect(at().two).toEqual({ mine: THEIRS, theirs: "# Another\n", same: false });
});

test("a word that is still being written is in neither version, and stays on the screen", async () => {
  const { engine, folder, paper, at, shown } = await writing({ copies: [left(TYPED, AT_FIRST)] });
  engine.files.delete(MAIN);
  await paper.look();
  shown().compose("かんじ");
  engine.files.set(MAIN, THEIRS);
  await paper.look();
  expect(at().two).toEqual({ mine: TYPED, theirs: THEIRS, same: false });
  expect(at().state.other).toMatchObject({ kind: "changed" });
  // The file goes and comes once more, and what is on the screen is not put back to what it was.
  engine.files.delete(MAIN);
  await paper.look();
  expect(shown().text).toBe(`${TYPED}かんじ`);
  shown().accept();
  engine.files.set(MAIN, THEIRS);
  await paper.look();
  expect(at().two?.mine).toBe(`${TYPED}かんじ`);
  expect(await at().choose(THEIRS)).toBe(true);
  // What was typed is kept as typed on the file it was typed on, not on the one that came.
  expect(folder.versions).toMatchObject([
    { text: `${TYPED}かんじ`, digest: digestOf(AT_FIRST), whose: "mine" },
  ]);
  expect(at().state).toMatchObject({ found: null, other: null, unsaved: false });
});

test("a file that is back and cannot be read yet is listed once, and can be asked for again", async () => {
  const { engine, paper, at, shown } = await writing();
  shown().type(TYPED);
  engine.files.delete(MAIN);
  await paper.look();
  expect(paper.gone).toHaveLength(1);
  engine.files.set(MAIN, AT_FIRST);
  engine.held.add(MAIN);
  await paper.look();
  expect(paper.gone).toEqual([]);
  expect(at().state).toMatchObject({ unsaved: true, other: { kind: "unread" } });
  // As long as it is held, nothing more is asked of it.
  const { length } = engine.asked;
  await paper.look();
  expect(engine.asked.slice(length)).toEqual(["files"]);
  engine.held.clear();
  await paper.look();
  expect(at().state).toMatchObject({ unsaved: true, other: null });
});

test("one that is typed on and put back as it was is saved, though its file cannot be read", async () => {
  const { engine, folder, paper, at, shown, settled } = await writing();
  shown().type(TYPED);
  engine.instead.set("text/read", UNREADABLE);
  engine.files.set(MAIN, "\ufffd");
  await paper.look();
  expect(at().state).toMatchObject({ unsaved: true, other: { kind: "unread" } });
  shown().type(AT_FIRST);
  expect(at().state).toMatchObject({ unsaved: false, other: { kind: "unread" } });
  await settled();
  expect(folder.texts.copies).toEqual([]);
});

test("a text nobody typed on keeps its copy while its file is gone, and then cannot be read", async () => {
  const { engine, folder, paper, at, settled } = await writing();
  engine.files.delete(MAIN);
  await paper.look();
  expect(at().state.unsaved).toBe(true);
  await settled();
  expect(folder.texts.copies).toEqual([AT_FIRST]);
  engine.files.set(MAIN, AT_FIRST);
  engine.held.add(MAIN);
  await paper.look();
  // It is still in no file the engine can read.
  expect(at().state).toMatchObject({ unsaved: true, other: { kind: "unread" } });
  await settled();
  expect(folder.texts.copies).toEqual([AT_FIRST]);
  engine.held.clear();
  await paper.look();
  expect(at().state).toMatchObject({ unsaved: false, other: null });
  await settled();
  expect(folder.texts.copies).toEqual([]);
});

test("closed while its file is away, such a text is kept as typed on the file it was typed on", async () => {
  const { engine, folder, paper, at } = await writing({
    files: { [MAIN]: THEIRS },
    copies: [left(TYPED, AT_FIRST)],
  });
  engine.files.delete(MAIN);
  await paper.look();
  await paper.close(at());
  expect(folder.versions).toMatchObject([{ text: TYPED, digest: digestOf(AT_FIRST) }]);
});

test("a change that the engine cannot read is said as that, until the file can be read", async () => {
  const { engine, paper, at } = await writing();
  const refuses = () => engine.instead.set("text/read", UNREADABLE);
  refuses();
  engine.files.set(MAIN, "\ufffd");
  await paper.look();
  const why = { kind: "refused", said: "it is not UTF-8" };
  // Nothing was to be saved, so it is no save that failed.
  expect(at().state).toMatchObject({
    trouble: null,
    unsaved: false,
    other: { kind: "unread", why },
  });
  engine.files.set(MAIN, AT_FIRST);
  await paper.look();
  expect(at().state).toMatchObject({ trouble: null, other: null });
  refuses();
  engine.files.set(MAIN, "\ufffd");
  await paper.look();
  engine.files.set(MAIN, THEIRS);
  await paper.look();
  expect(at().state).toMatchObject({ other: null, told: { before: AT_FIRST, now: THEIRS } });
});

test("text that is not saved waits for such a file, also where it is a save that finds it", async () => {
  const { engine, folder, paper, at, shown, settled } = await writing();
  shown().type(TYPED);
  engine.instead.set("text/read", UNREADABLE);
  engine.files.set(MAIN, "\ufffd");
  expect(await at().save()).toBe(false);
  expect(at().state).toMatchObject({ trouble: null, unsaved: true, other: { kind: "unread" } });
  expect(at().two).toBeNull();
  expect(await at().save()).toBe(false);
  expect(engine.files.get(MAIN)).toBe("\ufffd");
  await settled();
  expect(folder.texts.copies).toEqual([TYPED]);
  engine.files.set(MAIN, THEIRS);
  await paper.look();
  expect(at().two).toEqual({ mine: TYPED, theirs: THEIRS, same: false });
});

test("nor is a choice put to the person over a file that cannot be read", async () => {
  const { engine, folder, paper, at, shown, settled } = await writing({
    copies: [left(TYPED, AT_FIRST)],
  });
  engine.instead.set("text/read", UNREADABLE);
  engine.files.set(MAIN, "\ufffd");
  await paper.look();
  // What the file said before is no longer one of the two.
  expect(at().two).toBeNull();
  expect(at().text).toBe(TYPED);
  // Nor is it saved where it is typed again.
  shown().type(AT_FIRST);
  expect(at().state.unsaved).toBe(true);
  await settled();
  expect(folder.texts.copies).toEqual([AT_FIRST]);
  shown().type(TYPED);
  engine.files.set(MAIN, THEIRS);
  await paper.look();
  expect(at().two).toEqual({ mine: TYPED, theirs: THEIRS, same: false });
});

test("the person is led to the text that is not saved, also where its file is gone", async () => {
  const { engine, paper, at, shown } = await writing();
  await paper.open(MORE);
  await paper.open(MAIN);
  engine.files.delete(MORE);
  await paper.look();
  expect(paper.gone.map((one) => one.of.file)).toEqual([MORE]);
  paper.toUnsaved();
  expect(at().of.file).toBe(MORE);
  await paper.open(MAIN);
  shown().type(TYPED);
  // The one on the screen is as good as any.
  for (const one of [MAIN, MORE]) {
    await paper.open(one);
    paper.toUnsaved();
    expect(at().of.file).toBe(one);
  }
  engine.files.set(MORE, "# More\n");
  await paper.look();
  expect(paper.gone).toEqual([]);
});

test("nor is the first file opened where it is another that has text from before the app ended", async () => {
  const folder = new StandInFolder();
  // The first of them has no file to be opened.
  folder.copies = [left("Lost.\n", "", "manuscript/gone.md"), left("# More!\n", "# More\n", MORE)];
  const one = new Writing(
    new StandInTexts(),
    folder.unsaved,
    folder.aside,
    noChecks(),
    editors().edit,
  );
  await vi.advanceTimersByTimeAsync(0);
  const paper = one.of(ROOT);
  paper.toUnsaved();
  await paper.enter();
  expect(paper.state.at?.of.file).toBe(MORE);
  await paper.open(MAIN);
  await paper.enter();
  expect(paper.state.at?.of.file).toBe(MAIN);
});

test("text that was saved before the app ended is not offered, and its copy goes", async () => {
  const { folder, at, settled } = await writing({ copies: [left(AT_FIRST, "# Before\n")] });
  expect(at().state).toMatchObject({ found: null, unsaved: false });
  await settled();
  expect(folder.texts.copies).toEqual([]);
});

test("text of another file waits until that is opened, and of one that is gone it can be dropped", async () => {
  const { folder, paper, at, settled } = await writing({
    copies: [left("# More!\n", "# More\n", MORE), left("Lost.\n", "", "manuscript/gone.md")],
  });
  expect(at().state.found).toBeNull();
  expect(paper.unsaved).toEqual([MORE, "manuscript/gone.md"]);
  expect(await paper.save()).toBe(false);
  await paper.open(MORE);
  expect(at().two?.mine).toBe("# More!\n");
  const [gone] = paper.before;
  if (gone) await paper.dropBefore(gone);
  expect(paper.before).toEqual([]);
  await settled();
  expect(folder.texts.copies).toEqual(["# More!\n"]);
});

test("no file is opened before it is known what was typed in it before the app ended", async () => {
  const folder = new StandInFolder();
  folder.copies = [left(TYPED, AT_FIRST)];
  const { promise, resolve } = Promise.withResolvers<void>();
  folder.waits = promise;
  const { edit } = editors();
  const paper = new Writing(new StandInTexts(), folder.unsaved, folder.aside, noChecks(), edit).of(
    ROOT,
  );
  const entered = paper.enter();
  await vi.advanceTimersByTimeAsync(PAUSE);
  // Typed on, it would take the place of what is not known yet.
  expect(paper.state).toMatchObject({ at: null, opening: MAIN });
  resolve();
  await entered;
  expect(paper.state.at?.state.found?.text).toBe(TYPED);
  expect(folder.texts.copies).toEqual([TYPED]);
});

test("a copy that another program has at the start is asked for again, and the text opens with it", async () => {
  const { folder, one, paper } = await held({ copies: [left("Older.\n", AT_FIRST)] });
  await vi.advanceTimersByTimeAsync(2000);
  // An older one is there, and is not all there is.
  expect(paper.state).toMatchObject({ at: null, opening: MAIN });
  expect(one.before.busy).toBe(0);
  Object.assign(folder, { copies: [left(TYPED, AT_FIRST)], busy: 0 });
  await vi.advanceTimersByTimeAsync(1000);
  expect(paper.state.at?.state.found?.text).toBe(TYPED);
  expect(folder.texts.copies).toEqual([TYPED]);
});

test("while another program has a copy, no file opens until the person says so", async () => {
  const { folder, one, paper } = await held();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(paper.state.at).toBeNull();
  expect(one.before).toMatchObject({ busy: 1, looking: false });
  one.lookAgain();
  expect(one.before).toMatchObject({ busy: 1, looking: true });
  await vi.advanceTimersByTimeAsync(60_000);
  expect(paper.state.at).toBeNull();
  one.lookAgain();
  Object.assign(folder, { copies: [left(TYPED, AT_FIRST)], busy: 0 });
  await vi.advanceTimersByTimeAsync(1000);
  expect(one.before).toMatchObject({ busy: 0, looking: false });
  expect(paper.state.at?.state.found?.text).toBe(TYPED);
});

test("the person can open the text without a copy that another program has", async () => {
  const { folder, one, paper } = await held();
  await vi.advanceTimersByTimeAsync(60_000);
  one.lookAgain();
  one.goOn();
  await vi.advanceTimersByTimeAsync(0);
  expect(paper.state.at?.state).toMatchObject({ found: null, unsaved: false });
  // What the look finds after that comes too late to be put beside what is typed now.
  Object.assign(folder, { copies: [left(TYPED, AT_FIRST)], busy: 0 });
  await vi.advanceTimersByTimeAsync(60_000);
  expect(one.before).toMatchObject({ busy: 0, looking: false });
  expect(paper.unsaved).toEqual([]);
});

test("text of before is not dropped where a newer one turns up", async () => {
  const gone = "manuscript/gone.md";
  const { folder, paper } = await held({ copies: [left("Older.\n", "", gone)] });
  const [older] = paper.before;
  if (!older) throw new Error("it was not found");
  void paper.dropBefore(older);
  await vi.advanceTimersByTimeAsync(0);
  expect(folder.texts.copies).toEqual(["Older.\n"]);
  Object.assign(folder, { copies: [left("Newer.\n", "", gone)], busy: 0 });
  await vi.advanceTimersByTimeAsync(1000);
  expect(folder.texts.copies).toEqual(["Newer.\n"]);
  expect(paper.before.map((one) => one.text)).toEqual(["Newer.\n"]);
});

test("copies that cannot be read are said", async () => {
  const folder = new StandInFolder();
  folder.unread = 2;
  const some = new Writing(
    new StandInTexts(),
    folder.unsaved,
    folder.aside,
    noChecks(),
    editors().edit,
  );
  await vi.advanceTimersByTimeAsync(0);
  expect(some.before).toMatchObject({ unread: 2, fault: null });
});

test("copies that cannot be had once are asked for again, before any file opens", async () => {
  const { folder, one, paper } = await failing();
  await vi.advanceTimersByTimeAsync(2000);
  expect(paper.state).toMatchObject({ at: null, opening: MAIN });
  expect(one.before.fault).toBeNull();
  folder.failure = undefined;
  await vi.advanceTimersByTimeAsync(1000);
  expect(paper.state.at?.state.found?.text).toBe(TYPED);
  expect(folder.texts.copies).toEqual([TYPED]);
});

test("while they cannot be had at all, no file opens until the person says so", async () => {
  const { folder, one, paper } = await failing();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(paper.state.at).toBeNull();
  expect(one.before).toMatchObject({ busy: 0, looking: false, fault: "no access" });
  one.lookAgain();
  expect(one.before.looking).toBe(true);
  folder.failure = undefined;
  await vi.advanceTimersByTimeAsync(1000);
  expect(one.before).toMatchObject({ looking: false, fault: null });
  expect(paper.state.at?.state.found?.text).toBe(TYPED);
});

test("the person can write without them, and is asked no more", async () => {
  const { one, paper } = await failing();
  await vi.advanceTimersByTimeAsync(60_000);
  one.goOn();
  await vi.advanceTimersByTimeAsync(0);
  expect(one.before.fault).toBeNull();
  expect(paper.state.at?.of.file).toBe(MAIN);
});

test("as the window closes, what was typed last has its copy at once", async () => {
  const { folder, one, paper, shown } = await writing();
  shown().type(TYPED);
  await paper.open(MORE);
  shown().type("# More!\n");
  expect(folder.texts.copies).toEqual([]);
  await one.keepNow();
  expect(folder.texts.copies).toEqual([TYPED, "# More!\n"]);
});

test("closed while a save runs, what is typed since has its copy, held to what was saved", async () => {
  const { engine, folder, one, at, shown, soon } = await writing();
  const { promise, resolve } = Promise.withResolvers<void>();
  shown().type(TYPED);
  engine.holds.set("text/save", promise);
  const saves = at().save();
  // The engine has what is to be saved.
  await soon();
  const more = `${TYPED}\nAnd more.\n`;
  shown().type(more);
  const over = vi.fn();
  const kept = one.keepNow().then(over);
  await soon();
  // The engine may never answer, so there is one already.
  expect(folder.copies).toMatchObject([{ text: more, digest: digestOf(AT_FIRST) }]);
  expect(over).not.toHaveBeenCalled();
  resolve();
  await Promise.all([saves, kept]);
  expect(folder.copies).toMatchObject([{ text: more, digest: digestOf(TYPED) }]);
});

test("closed while a save of all there is runs, no copy is left", async () => {
  const { engine, folder, one, at, shown, soon } = await writing();
  const { promise, resolve } = Promise.withResolvers<void>();
  shown().type(TYPED);
  engine.holds.set("text/save", promise);
  const saves = at().save();
  const kept = one.keepNow();
  await soon();
  expect(folder.texts.copies).toEqual([TYPED]);
  resolve();
  await Promise.all([saves, kept]);
  expect(folder.texts.copies).toEqual([]);
});

test("the window does not wait for what is no save", async () => {
  const { engine, one, paper } = await writing();
  engine.holds.set("text/files", new Promise(() => {}));
  void paper.look();
  await one.keepNow();
});

test("a version that could not be deleted goes once it can, and so does what was said of it", async () => {
  const { folder, paper, at } = await writing({ copies: [left(TYPED, AT_FIRST)] });
  await at().choose(AT_FIRST);
  const [version] = paper.state.versions;
  if (!version) throw new Error("it was not kept");
  folder.failure = { code: "not-kept", quoted: "no access" };
  await paper.drop(version);
  expect(paper.state).toMatchObject({ fault: "no access", versions: [{ text: TYPED }] });
  folder.failure = undefined;
  await paper.drop(version);
  expect(paper.state).toMatchObject({ fault: null, versions: [] });
});

test("taken off the page and put back, the text has the same editor", async () => {
  const { at, shown, made } = await writing();
  shown().type(TYPED);
  at().hide();
  at().show(HOST, { text: "The text", offers: "" });
  expect(made).toHaveLength(1);
});

/** A check of the paper that finds these words in the first file, or in `file`. */
const checked = (says: string, file = MAIN): ProjectState["report"] => {
  const path = `${ROOT}\\${file.replaceAll("/", "\\")}`;
  const one = { gate: "G9", code: "said", severity: "warn", path, line: 1, key: says };
  return readReport({ ok: true, stage: "draft", findings: [{ ...one, message: says }] });
};
const messages = (text: OpenText) =>
  text.findings.state.findings.map(({ finding }: { finding: Finding }) => finding.message);

test("what the check found is in the text that is open, and in one that is opened later", async () => {
  const { one, paper, at } = await writing();
  const tell = watched(one);
  const [main, more] = [checked("of the first"), checked("of the other", MORE)];
  if (!main || !more) throw new Error("they cannot be read");
  await tell({ report: { ...main, findings: [...main.findings, ...more.findings] } });
  expect(messages(at())).toEqual(["of the first"]);
  await paper.open(MORE);
  expect(messages(at())).toEqual(["of the other"]);
});

test("what an old check found stays with its words, and is not given to a text opened now", async () => {
  const { one, paper, at } = await writing();
  const tell = watched(one);
  await tell({ report: checked("of the first") });
  const first = at();
  await tell({ old: { next: true, check: true } });
  expect(messages(first)).toEqual(["of the first"]);
  await tell({ report: checked("of the other", MORE) });
  await paper.open(MORE);
  expect(messages(at())).toEqual([]);
  await tell({ old: { next: false, check: false } });
  expect(messages(first)).toEqual([]);
  expect(messages(at())).toEqual(["of the other"]);
});

test("what was found in a letter that is no longer the next one goes with the next check, which does not read it", async () => {
  const { one, paper, at, engine } = await writing({ files: { [LETTER]: WRITTEN } });
  const tell = watched(one);
  await tell({ report: checked("of the letter", LETTER) });
  await paper.open(LETTER);
  expect(messages(at())).toEqual(["of the letter"]);
  engine.unlisted.add(LETTER);
  await paper.look();
  expect(messages(at())).toEqual(["of the letter"]);
  await tell({ report: checked("of the first") });
  expect(messages(at())).toEqual([]);
});

test("a project that was checked before its page for writing is opened has that in its text", async () => {
  const folder = new StandInFolder();
  const { edit } = editors();
  const one = new Writing(new StandInTexts(), folder.unsaved, folder.aside, noChecks(), edit);
  const tell = watched(one);
  await tell({ report: checked("of the first") });
  const paper = one.of(ROOT);
  await paper.enter();
  if (!paper.state.at) throw new Error("no file is open");
  expect(messages(paper.state.at)).toEqual(["of the first"]);
  // One of another folder is told nothing of it.
  const other = one.of("C:\\papers\\two");
  await other.enter();
  if (!other.state.at) throw new Error("no file is open");
  expect(other.state.at.findings.state).toMatchObject({ findings: [], checked: false });
});

test("a check that ends before the app has read what somebody else wrote is held to that", async () => {
  const { one, paper, at, shown, engine, soon } = await writing({
    files: { [MAIN]: "The MRI.\n" },
  });
  const tell = watched(one);
  const editor = shown();
  const slow = Promise.withResolvers<void>();
  engine.holds.set("text/read", slow.promise);
  engine.files.set(MAIN, "New.\n\nThe MRI.\n");
  await tell({ changes: 1 });
  const path = `${ROOT}\\${MAIN.replaceAll("/", "\\")}`;
  const said = { ...{ gate: "G14", code: "short", severity: "warn", key: "a" }, message: "MRI" };
  const findings = [{ ...said, path, line: 3, col: 5, last_col: 7 }];
  await tell({ report: readReport({ ok: true, stage: "draft", findings }) });
  slow.resolve();
  await soon();
  expect(at().text).toBe("New.\n\nThe MRI.\n");
  expect(editor.underlined).toEqual(["MRI"]);
  expect(paper.state.open).toHaveLength(1);
});

test("the project is told of each save from before it is made, and of one that was not made nothing", async () => {
  const { one, at, shown, engine } = await writing();
  const { saves } = watched(one);
  shown().type(TYPED);
  const { promise, resolve } = Promise.withResolvers<void>();
  engine.holds.set("text/save", promise);
  const done = at().save();
  await vi.advanceTimersByTimeAsync(0);
  expect(saves).toEqual({ begun: [ROOT], over: 0 });
  resolve();
  expect(await done).toBe(true);
  expect(saves).toEqual({ begun: [ROOT], over: 1 });
  shown().type(THEIRS);
  engine.instead.set("text/save", { kind: "lost" });
  expect(await at().save()).toBe(false);
  expect(saves.over).toBe(1);
});

test("the live checks are told of each save, and of what changes in the folder", async () => {
  const { live, server } = numberChecks();
  const { one, at, shown } = await writing({ live });
  const tell = watched(one);
  one.enter(ROOT);
  await vi.advanceTimersByTimeAsync(10);
  expect(live.state.kind).toBe("on");
  shown().type("Of 45.\n");
  await vi.advanceTimersByTimeAsync(10);
  expect(messages(at())).toEqual(["'45' is not bound to any source"]);
  expect(await at().save()).toBe(true);
  await vi.advanceTimersByTimeAsync(10);
  expect(server.asked.at(-1)).toBe("didSave");
  await tell({ changes: 1, changing: true });
  expect(server.asked.at(-1)).toBe("didSave");
  await tell({ changing: false });
  expect(server.asked.at(-1)).toBe("didChangeWatchedFiles");
});

test("the live checks end once the project is left, or another is opened", async () => {
  const { live, server } = numberChecks();
  const { one } = await writing({ live });
  const tell = watched(one);
  one.enter(ROOT);
  await vi.advanceTimersByTimeAsync(10);
  await tell({ doing: "check" });
  expect(live.project).toBe(ROOT);
  await tell({ folder: "C:\\papers\\two", next: null });
  expect(live.state.kind).toBe("off");
  one.enter("C:\\papers\\two");
  await vi.advanceTimersByTimeAsync(10);
  expect(live.state.kind).toBe("on");
  await tell({ folder: null });
  expect(live.state.kind).toBe("off");
  await vi.advanceTimersByTimeAsync(10);
  expect(server.asked.filter((one) => one === "start" || one === "stop")).toEqual([
    ...["start", "stop", "start", "stop"],
  ]);
});

test("where a name is typed the editor is given what the engine offers there", async () => {
  const { live, server } = numberChecks();
  const { one, at, shown } = await writing({ live });
  one.enter(ROOT);
  await vi.advanceTimersByTimeAsync(10);
  const typed = `${AT_FIRST}Aged {{`;
  const range = { start: { line: 3, character: 7 }, end: { line: 3, character: 7 } };
  const item = {
    ...{ label: "results.age.mean", detail: "63.4", documentation: "Unit: years", kind: 12 },
    ...{ filterText: "results.age.mean 63.4", textEdit: { range, newText: "results.age.mean}}" } },
  };
  server.offers = { says: { isIncomplete: false, items: [item] } };
  shown().type(typed);
  expect(shown().given.offersLabel).toBe("What can be put here");
  const offered = shown().given.offers(at().text, typed.length);
  await vi.advanceTimersByTimeAsync(10);
  expect(await offered).toMatchObject({ from: typed.length, all: [{ name: "results.age.mean" }] });
  expect(server.askedOffers).toEqual([{ text: typed, line: 3, character: 7 }]);
});

test("what can be put in a text is asked for that file, and goes where the person is by then", async () => {
  const { live, server } = numberChecks();
  server.usable = { says: USABLE };
  const { one, paper, at, shown } = await writing({ live });
  one.enter(ROOT);
  await paper.open(MORE);
  await vi.advanceTimersByTimeAsync(10);
  const typed = `${AT_FIRST}As before [@smi].`;
  shown().type(typed);
  shown().selected = [typed.length - 2, typed.length - 2];
  const asked = at().toPut();
  await vi.advanceTimersByTimeAsync(10);
  const { usable } = await asked;
  expect(server.askedUsable.at(-1)).toMatch(new RegExp(`${MORE}$`));
  // The text itself says where a name was begun.
  expect(server.askedOffers).toEqual([]);
  const tanaka = usable?.works.get("tanaka2021");
  if (!usable || !tanaka) throw new Error("the work is not listed");
  const over = () => {
    const { from, to } = at().placeFor("work", usable);
    return at().text.slice(from, to);
  };
  expect(over()).toBe("smi");
  // It may be another text since the list was asked for.
  const then = `Then. ${typed}`;
  shown().type(then);
  shown().selected = [then.length - 2, then.length - 2];
  expect(over()).toBe("smi");
  at().put(tanaka, usable);
  expect(at().text).toBe(`Then. ${AT_FIRST}As before [@tanaka2021].`);
  expect(at().here.from).toBe(at().text.length - "].".length);
  expect(at().state.unsaved).toBe(true);
  shown().selected = [0, 4];
  expect(over()).toBe("Then");
});

/** The page of a paper with results, where the engine says what they are, and its folder. */
async function withResults() {
  const { live, server } = numberChecks();
  server.usable = { says: USABLE };
  const { one, paper } = await writing({ live });
  const tell = watched(one);
  one.enter(ROOT);
  await vi.advanceTimersByTimeAsync(10);
  const mean = () => paper.usable.state.usable?.results.get("results.age.mean")?.shown;
  expect(mean()).toBe("63.4");
  const runs = (shown: string) => {
    const results = USABLE.results.map((one) =>
      one.name === "results.age.mean" ? { ...one, shown } : one,
    );
    server.usable = { says: { ...USABLE, results } };
  };
  return { one, server, tell, mean, runs };
}

test("in a folder nobody can watch, the numbers are those of the last look at it", async () => {
  const { tell, mean, runs, server } = await withResults();
  await tell({ unwatched: "it is on a drive that says nothing" });
  runs("64.0");
  // Nothing says that a file is another, but the look itself. It may end with nothing to show for it.
  const { length } = server.askedUsable;
  await tell({ doing: "check" });
  await tell({ doing: "next" });
  await vi.advanceTimersByTimeAsync(10);
  expect(server.askedUsable).toHaveLength(length);
  await tell({ doing: null });
  await vi.advanceTimersByTimeAsync(10);
  expect(mean()).toBe("64.0");
  await tell({ waiting: false });
  await vi.advanceTimersByTimeAsync(10);
  expect(server.askedUsable).toHaveLength(length + 1);
});

test("while an analysis goes on writing, its numbers are those it has written so far", async () => {
  const { tell, mean, runs, server } = await withResults();
  runs("64.0");
  await tell({ changes: 1, changing: true });
  await vi.advanceTimersByTimeAsync(MEANWHILE + 10);
  expect(mean()).toBe("64.0");
  // Each file of it is told of, and none puts off when they are asked for.
  runs("65.1");
  await vi.advanceTimersByTimeAsync(MEANWHILE / 2);
  await tell({ changes: 2 });
  await vi.advanceTimersByTimeAsync(MEANWHILE / 2 + 10);
  expect(mean()).toBe("65.1");
  await tell({ changing: false });
  await vi.advanceTimersByTimeAsync(10);
  const { length } = server.askedUsable;
  await vi.advanceTimersByTimeAsync(3 * MEANWHILE);
  expect(server.askedUsable).toHaveLength(length);
  // Nor is it asked on for a project that is left while they change.
  await tell({ changes: 3, changing: true });
  tell.leave();
  await vi.advanceTimersByTimeAsync(3 * MEANWHILE);
  expect(server.askedUsable).toHaveLength(length);
});

test("a file is lacking where the engine lists the others, and not where it could not list them", async () => {
  const { engine, paper } = await writing();
  expect([paper.lacks(MAIN), paper.lacks(LETTER)]).toEqual([false, true]);
  engine.instead.set("text/files", UNREADABLE);
  await paper.look();
  expect(paper.lacks(LETTER)).toBe(false);
  engine.files.set(LETTER, "To the editor\n");
  await paper.look();
  expect(paper.lacks(LETTER)).toBe(false);
  await paper.open(LETTER);
  engine.unlisted.add(LETTER);
  await paper.look();
  // It is no file of the text any more, and is still on the screen.
  expect(paper.lacks(LETTER)).toBe(false);
  await paper.close(paper.gone[0] as OpenText);
  expect(paper.lacks(LETTER)).toBe(true);
});
