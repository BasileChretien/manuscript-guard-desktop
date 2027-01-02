// The wordings of a round and the person's answers to them, without the page.

import { expect, test, vi } from "vitest";
import type { Told } from "../../src/panel/told.ts";
import { isWhich } from "../../src/panel/wordings.ts";
import { FIRST, raised, reading, SECOND, TOLD } from "../support/panel-rounds.ts";
import {
  ASKED,
  CHANGE,
  given,
  noPlace,
  not,
  offering,
  PARAGRAPH,
  RECORD,
  TEXT,
  wordings,
} from "../support/wordings.ts";
import { digestOf, MAIN } from "../support/writing.ts";

const FOLDER = "C:/papers/論文";
const ONE = { record: RECORD, point: 1, edit: 1 };
const EDIT = { old: ASKED.old, new: ASKED.new };
const AFTER = TEXT.replace("We counted", "Two of us counted");
const TAKEN = { file: MAIN, text: AFTER, digest: digestOf(AFTER), taken: "as proposed" };

/** A store that knows the one wording of the last round. */
async function offeredIn(text = TEXT, answer: object = offering()) {
  const all = wordings(text);
  const { store, engine } = all;
  store.heard(FOLDER, TOLD);
  await engine.answers(given(answer));
  const now = () => store.of(FOLDER, ONE, EDIT);
  const last = () => store.state.last?.went;
  return { ...all, now, last };
}

/** The first round asks for other words too. */
const BOTH: Told = {
  ...TOLD,
  rounds: [
    {
      ...FIRST,
      reviewers: FIRST.reviewers.map((one) => ({
        ...one,
        readings: [
          reading("A colleague", [raised("s1", { edits: [EDIT] })], {
            file: "review/round-1/statistics.yaml",
          }),
        ],
      })),
    },
    SECOND,
  ],
};
/** No round does. */
const NONE: Told = { ...TOLD, rounds: [FIRST] };

test("once the rounds are read, the last that asks for other words is looked for in the text", async () => {
  const { engine, now, told } = await offeredIn();
  expect(engine.asked).toEqual([
    { request: "review/suggestions", params: { folder: FOLDER, round: 2 } },
  ]);
  expect(now()).toMatchObject({
    wording: { state: "stands" },
    taking: { proposal: { id: CHANGE.proposal }, left: [], own: null },
    around: {
      before: "At first we read all of it. ",
      after: " the reports, and then the cases.",
    },
    isRefused: false,
  });
  // Nothing was asked to be written.
  expect(told).toEqual({ begins: 0, ended: [], isHeld: false });
});

test("where no round asks for other words, the engine is asked for none", () => {
  const { engine, store } = wordings();
  store.heard(FOLDER, NONE);
  expect(engine.asked).toEqual([]);
  expect(store.state).toMatchObject({ folder: FOLDER, round: null, shown: null, asking: false });
});

test("an earlier round is looked for when it is asked for, and stays the one as the rounds are read again", async () => {
  const { engine, store } = wordings();
  store.heard(FOLDER, BOTH);
  await engine.answers(given(offering()));
  const asking = store.ask(FOLDER, 1);
  // Those of the other round are held no more.
  expect(store.state.shown).toBeNull();
  await engine.answers(given(offering({ round: 1, suggestions: [], proposals: [] })));
  await asking;
  store.heard(FOLDER, BOTH);
  expect(engine.asked.map(({ params }) => params.round)).toEqual([2, 1, 1]);
  await engine.answers(given(offering({ round: 1, suggestions: [], proposals: [] })));
  // Of another paper, its last round is.
  store.heard("C:/papers/another", BOTH);
  expect(engine.asked.at(-1)?.params).toEqual({ folder: "C:/papers/another", round: 2 });
  expect(store.of(FOLDER, ONE, EDIT)).toBeNull();
});

test("of two that are asked for, only the last is shown", async () => {
  const { engine, store } = wordings();
  store.heard(FOLDER, BOTH);
  void store.ask(FOLDER, 1);
  await engine.answers(given(offering({ round: 1, suggestions: [], proposals: [] })));
  await engine.answers(given(offering()));
  expect(store.state).toMatchObject({ round: 1, shown: [], asking: false });
});

test("what went wrong with an earlier one is not said of the last", async () => {
  const { engine, store } = wordings();
  store.heard(FOLDER, BOTH);
  void store.ask(FOLDER, 1);
  await engine.answers(given(offering({ round: 1, suggestions: [], proposals: [] })));
  await engine.answers(not(-32602));
  expect(store.state).toMatchObject({ round: 1, shown: [], failed: null });
});

test("one whose paragraph is still being read is not shown in the place of the last", async () => {
  const { engine, store, texts } = wordings();
  const { promise, resolve } = Promise.withResolvers<void>();
  texts.holds.set("text/read", promise);
  store.heard(FOLDER, BOTH);
  await engine.answers(given(offering()));
  expect(texts.asked).toContain("read");
  const asking = store.ask(FOLDER, 1);
  await engine.answers(given(offering({ round: 1, suggestions: [], proposals: [] })));
  await asking;
  resolve();
  await new Promise((then) => setTimeout(then));
  expect(store.state).toMatchObject({ round: 1, shown: [], asking: false });
});

test("what a record asks for now and the engine did not look for is not shown as if it had", async () => {
  const { store } = await offeredIn();
  expect(store.of(FOLDER, ONE, { ...EDIT, new: "Three of us counted" })).toBeNull();
  expect(store.of(FOLDER, ONE, { ...EDIT, old: "We asked" })).toBeNull();
  expect(store.of(FOLDER, { ...ONE, edit: 2 }, EDIT)).toBeNull();
  expect(store.of("C:/papers/another", ONE, EDIT)).toBeNull();
  // The engine leaves out the spaces around the new words.
  expect(store.of(FOLDER, ONE, { ...EDIT, new: " Two of us counted\n" })).not.toBeNull();
});

test("why they could not be looked for is said, and what was known before stays", async () => {
  const { store, engine, now } = await offeredIn();
  const asking = store.ask(FOLDER, 2);
  expect(now()).not.toBeNull();
  await engine.answers(not(-32602));
  await asking;
  expect(store.state).toMatchObject({ asking: false, failed: { said: "the engine says why" } });
  expect(now()).not.toBeNull();
});

test("one is written on the person's own press, in the text that is on the screen", async () => {
  const { store, engine, writing, last, told, now, writes } = await offeredIn();
  const taking = store.take(ONE);
  expect(store.busy).toBe(true);
  expect(told.begins).toBe(1);
  await writes(TAKEN);
  await taking;
  expect(engine.asked.at(-1)).toEqual({
    request: "assistant/accept",
    params: {
      ...{ proposal: CHANGE.proposal, text: TEXT, digest: digestOf(TEXT) },
      ...{ words: null, purpose: null },
    },
  });
  expect(last()).toEqual({
    ...{ kind: "taken", how: "as proposed", file: MAIN },
    words: "Two of us counted",
  });
  expect(now()?.taking).toBeNull();
  expect(writing.of(FOLDER).state.open[0]?.text).toBe(AFTER);
  // The records and the text are read again.
  expect(told.ended).toEqual([FOLDER]);
  expect(store.busy).toBe(false);
});

test("another in the same paragraph is shown in it as it is now, and can be taken at once", async () => {
  const second = { ...ASKED, edit: 2, old: "all of it", new: "each of them" };
  const [passage, words] = [second.old, second.new];
  const parts = [{ was: passage, now: words }];
  const other = { ...CHANGE, proposal: "b".repeat(16), passage, words, parts };
  const { store, engine, writes } = await offeredIn(
    TEXT,
    offering({
      suggestions: [ASKED, second],
      proposals: [
        { suggestion: 1, change: CHANGE },
        { suggestion: 2, change: other },
      ],
    }),
  );
  void store.take(ONE);
  await writes(TAKEN);
  const TWO = { ...ONE, edit: 2 };
  expect(store.of(FOLDER, TWO, second)?.around).toEqual({
    before: "At first we read ",
    after: ". Two of us counted the reports, and then the cases.",
  });
  void store.take(TWO);
  await engine.answers(not(-32001));
  expect(engine.asked.at(-1)).toMatchObject({
    request: "assistant/accept",
    params: { proposal: other.proposal, text: AFTER },
  });
});

test("what the person typed in that file is saved with it", async () => {
  const { store, engine, writing, made, texts } = await offeredIn();
  const paper = writing.of(FOLDER);
  await paper.enter();
  paper.state.at?.show({ dataset: {} } as HTMLElement, { text: "The text", offers: "" });
  const typed = `${TEXT}\nMore of it.\n`;
  made[0]?.type(typed);
  const asking = store.ask(FOLDER, 2);
  await engine.answers(given(offering()));
  await asking;
  void store.take(ONE);
  await engine.answers(not(-32001));
  expect(engine.asked.at(-1)?.params).toMatchObject({ text: typed, digest: digestOf(TEXT) });
  // The file is the engine's to write.
  expect(texts.files.get(MAIN)).toBe(TEXT);
});

test("the person takes one difference, or puts words of their own there", async () => {
  const { store, engine, now, last, writes } = await offeredIn();
  store.tick(ONE, 0, false);
  expect(now()?.taking?.left).toEqual([0]);
  store.tick(ONE, 0, true);
  expect(now()?.taking?.left).toEqual([]);
  store.word(ONE, "Both of us counted");
  void store.take(ONE);
  await writes({ ...TAKEN, taken: "changed" });
  expect(engine.asked.at(-1)?.params.words).toBe("Both of us counted");
  expect(last()).toMatchObject({ kind: "taken", how: "changed", words: "Both of us counted" });
  // They are in the text, and are not said to be kept nowhere else.
  store.heard(FOLDER, TOLD);
  await engine.answers(given(noPlace()));
  expect(now()).toMatchObject({ taking: null, typed: null });
});

test("what they made of it outlives another reading of the rounds, for the same change", async () => {
  const { store, engine, now } = await offeredIn();
  store.word(ONE, "Both of us counted");
  store.heard(FOLDER, TOLD);
  // What is typed meanwhile is not lost either.
  store.word(ONE, "Both of us counted them");
  await engine.answers(given(offering()));
  expect(now()).toMatchObject({ taking: { own: "Both of us counted them" }, typed: null });
  // Where the engine has another change for it now, the words are shown beside that one.
  store.heard(FOLDER, TOLD);
  const passage = { passage: "it. We counted", words: "it. Two of us counted" };
  const parts = [{ was: passage.passage, now: passage.words }];
  const change = { ...CHANGE, ...passage, parts };
  await engine.answers(given(offering({ proposals: [{ suggestion: 1, change }] })));
  expect(now()).toMatchObject({ taking: { own: null }, typed: "Both of us counted them" });
  // And where it has none.
  store.heard(FOLDER, TOLD);
  await engine.answers(given(noPlace()));
  expect(now()).toMatchObject({ taking: null, typed: "Both of us counted them" });
});

test("nothing is asked where the paragraph is not as it was shown, in the file or on the screen", async () => {
  const { store, engine, texts, last, told } = await offeredIn();
  texts.files.set(MAIN, TEXT.replace("all of it", "half of it"));
  await store.take(ONE);
  expect(engine.names).toEqual(["review/suggestions"]);
  expect(last()).toEqual({ kind: "moved" });
  // It is shown anew.
  expect(told.ended).toEqual([FOLDER]);
});

test("a change elsewhere in the file is no reason to ask again", async () => {
  const { store, engine, texts } = await offeredIn();
  const more = `${TEXT}\nOne more line.\n`;
  texts.files.set(MAIN, more);
  void store.take(ONE);
  await engine.answers(not(-32001));
  expect(engine.asked.at(-1)?.params).toMatchObject({ text: more, digest: digestOf(more) });
});

test.each([
  ["another window writes", not(-32001), { kind: "not-taken", trouble: { kind: "refused" } }],
  ["it was answered", not(-32005, { why: "answered" }), { trouble: { why: "answered" } }],
  ["it has no place now", not(-32005, { why: "no-place" }), { trouble: { why: "no-place" } }],
  ["the engine holds it no more", not(-32005, { why: "gone" }), { kind: "gone" }],
  ["the engine stopped", { kind: "lost" } as const, { kind: "not-known" }],
  ["what it says cannot be read", given({}), { kind: "not-known" }],
])("where %s, it is said, and all is read again", async (_what, answer, went) => {
  const { store, engine, last, told, now } = await offeredIn();
  store.word(ONE, "Both of us counted");
  void store.take(ONE);
  await engine.answers(answer);
  expect(last()).toMatchObject(went);
  expect(told.ended).toEqual([FOLDER]);
  // What the person typed stays.
  expect(now()?.taking?.own).toBe("Both of us counted");
});

test("what was said of it goes once the person makes something else of it", async () => {
  const { store, engine, last } = await offeredIn();
  void store.take(ONE);
  await engine.answers(not(-32005, { why: "answered" }));
  expect(last()?.kind).toBe("not-taken");
  store.word(ONE, "Both of us counted");
  expect(last()).toBeUndefined();
});

test("one that is refused writes nothing, and is not offered again", async () => {
  const { store, engine, last, told, now } = await offeredIn();
  store.word(ONE, "Both of us counted");
  void store.refuse(ONE);
  expect(store.state.doing?.as).toBe("leaving");
  await engine.answers(given(null));
  expect(engine.asked.at(-1)).toEqual({
    request: "assistant/refuse",
    params: { proposal: CHANGE.proposal },
  });
  expect(last()).toEqual({ kind: "refused", isWritten: false });
  expect(told.ended).toEqual([FOLDER]);
  store.heard(FOLDER, TOLD);
  await engine.answers(given(offering({ proposals: [] })));
  expect(now()).toMatchObject({ taking: null, isRefused: true, typed: null });
  // Another wording in its place was refused by nobody.
  store.heard(FOLDER, TOLD);
  const other = { ...ASKED, new: "Three of us counted" };
  await engine.answers(given(offering({ suggestions: [other], proposals: [] })));
  expect(store.of(FOLDER, ONE, { ...EDIT, new: other.new })?.isRefused).toBe(false);
});

test("one that is refused beside another that was taken is said in the answer", async () => {
  const answered = offering({ suggestions: [{ ...ASKED, answered: true }] });
  const { store, engine, last } = await offeredIn(TEXT, answered);
  void store.refuse(ONE);
  await engine.answers(given(null));
  expect(last()).toEqual({ kind: "refused", isWritten: true });
});

test.each([
  { of: "the same point", which: { ...ONE, edit: 2 }, isWritten: true },
  { of: "another point", which: { ...ONE, point: 2 }, isWritten: false },
])(
  "refused right after one was taken, a wording of $of is said as the engine writes it",
  async ({ which, isWritten }) => {
    const second = {
      ...ASKED,
      ...{ place: which.point, edit: which.edit, old: "all of it", new: "each of them" },
    };
    const [passage, words] = [second.old, second.new];
    const parts = [{ was: passage, now: words }];
    const other = { ...CHANGE, proposal: "b".repeat(16), passage, words, parts };
    const { store, engine, last, writes } = await offeredIn(
      TEXT,
      offering({
        suggestions: [ASKED, second],
        proposals: [
          { suggestion: 1, change: CHANGE },
          { suggestion: 2, change: other },
        ],
      }),
    );
    const taking = store.take(ONE);
    await writes(TAKEN);
    await taking;
    // The records were not read again yet.
    void store.refuse(which);
    await engine.answers(given(null));
    expect(last()).toEqual({ kind: "refused", isWritten });
  },
);

test("one that was taken is said to be in the text for as long as it is", async () => {
  const { store, engine, last, writes, texts } = await offeredIn();
  const taking = store.take(ONE);
  await writes(TAKEN);
  await taking;
  const now = offering({ suggestions: [{ ...ASKED, answered: true }], proposals: [] });
  const reads = async () => {
    const asking = store.ask(FOLDER, 2);
    await engine.answers(given(now));
    await asking;
  };
  await reads();
  expect(last()).toMatchObject({ kind: "taken" });
  // The person undid it in "Write", or another program did.
  texts.files.set(MAIN, TEXT);
  await reads();
  expect(last()).toBeUndefined();
});

test("nothing is said to be undone by a text that cannot be read, nor by another paper's", async () => {
  const { store, engine, last, writes, texts, writing } = await offeredIn();
  const taking = store.take(ONE);
  await writes(TAKEN);
  await taking;
  const reads = async (folder: string) => {
    const asking = store.ask(folder, 2);
    await engine.answers(given(offering({ proposals: [] })));
    await asking;
  };
  const says = vi.spyOn(writing.of(FOLDER), "says").mockResolvedValue(null);
  await reads(FOLDER);
  expect(says).toHaveBeenCalled();
  expect(last()).toMatchObject({ kind: "taken" });
  says.mockRestore();
  // The other has a text of the same name, where nothing was taken.
  texts.files.set(MAIN, TEXT);
  await reads("C:/papers/another");
  expect(last()).toMatchObject({ kind: "taken" });
});

test("where words were only taken out, what was said of it stays", async () => {
  const gone = { ...CHANGE, words: "", parts: [{ was: "We counted", now: "" }] };
  const { store, engine, last, writes } = await offeredIn(
    TEXT,
    offering({ proposals: [{ suggestion: 1, change: gone }] }),
  );
  const taking = store.take(ONE);
  await writes({ ...TAKEN, text: TEXT.replace("We counted", "") });
  await taking;
  const asking = store.ask(FOLDER, 2);
  await engine.answers(given(offering({ proposals: [] })));
  await asking;
  expect(last()).toMatchObject({ kind: "taken" });
});

test("a refusal that the engine does not take is said", async () => {
  const { store, engine, last, now } = await offeredIn();
  void store.refuse(ONE);
  await engine.answers(not(-32001));
  expect(last()).toMatchObject({ kind: "not-taken", trouble: { said: "the engine says why" } });
  expect(now()).toMatchObject({ isRefused: false, taking: { own: null } });
});

test("nothing is answered while the page does something else, or while it is being answered", async () => {
  const { store, engine, told, writes } = await offeredIn();
  told.isHeld = true;
  await store.take(ONE);
  await store.refuse(ONE);
  // What is typed waits for nothing.
  store.word(ONE, "Both of us counted");
  expect(store.of(FOLDER, ONE, EDIT)?.taking?.own).toBe("Both of us counted");
  told.isHeld = false;
  void store.ask(FOLDER, 2);
  await store.take(ONE);
  expect(engine.names).toEqual(["review/suggestions", "review/suggestions"]);
  await engine.answers(given(offering()));
  void store.take(ONE);
  await store.take(ONE);
  await store.refuse(ONE);
  store.word(ONE, "Other words");
  await store.ask(FOLDER, 2);
  await writes(TAKEN);
  expect(engine.names.slice(2)).toEqual(["assistant/accept"]);
  expect(engine.asked.at(-1)?.params.words).toBe("Both of us counted");
});

test("one that cannot be put in has nothing to answer", async () => {
  const { store, engine } = await offeredIn(TEXT, noPlace());
  await store.take(ONE);
  await store.refuse(ONE);
  await store.take({ ...ONE, point: 3 });
  store.tick(ONE, 0, false);
  store.word(ONE, "Other words");
  expect(engine.names).toEqual(["review/suggestions"]);
});

test("a paragraph that cannot be told is no reason to hide the change", async () => {
  const { store, engine, now } = await offeredIn(`${TEXT}\n${PARAGRAPH}\n`);
  expect(now()).toMatchObject({ around: null, taking: { left: [] } });
  // Whether it has a place is the engine's word.
  void store.take(ONE);
  await engine.answers(not(-32005, { why: "no-place" }));
  expect(engine.names.at(-1)).toBe("assistant/accept");
});

test("they are told apart by the record, the point and which of its wordings it is", () => {
  expect(isWhich(ONE, { ...ONE })).toBe(true);
  for (const other of [{ record: "a" }, { point: 2 }, { edit: 2 }]) {
    expect(isWhich(ONE, { ...ONE, ...other })).toBe(false);
  }
});
