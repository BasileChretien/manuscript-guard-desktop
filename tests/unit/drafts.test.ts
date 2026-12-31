import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Drafts, homeless, movedSince, newIn, writtenFor } from "../../src/respond/drafts.ts";
import { listed, type Point, pointAt, readRounds, type Told } from "../../src/respond/told.ts";
import { PAUSE } from "../../src/write/unsaved.ts";
import { StandInStore } from "../support/letters.ts";
import { NOT_DONE, point, ROOT, round, said, UNANSWERED, unreadable } from "../support/respond.ts";

const read = (...rounds: object[]): Told => {
  const told = readRounds(said(rounds));
  if (!told) throw new Error("the fixture is not what the engine says");
  return told;
};
/** A round with these two points, of two reviewers who number theirs alike. */
const withPoints = (first: object, second: object = NOT_DONE) =>
  read(
    round(1, {
      reviewers: [
        { id: "reviewer-1", points: [first] },
        { id: "reviewer-2", points: [second] },
      ],
    }),
  );
const at = (told: Told, place = 0) => {
  const one = told.rounds[0] && listed(told.rounds[0])[place];
  if (!one) throw new Error("no such point");
  return { round: 1, key: one.key, id: one.point.id, reviewer: one.reviewer };
};
const its = (told: Told, place = 0) => pointAt(told, at(told, place))?.point.point as Point;

async function made(store = new StandInStore()) {
  const drafts = new Drafts(store);
  await drafts.enter(ROOT);
  return { drafts, store };
}
const pause = () => vi.advanceTimersByTimeAsync(PAUSE);

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test("what is typed for one point is there when the person comes back to it, and is of no other", async () => {
  const told = withPoints(UNANSWERED);
  const { drafts } = await made();
  drafts.type(at(told), its(told), { answer: "We now" });
  drafts.type(at(told), its(told), { answer: "We now say it." });
  drafts.type(at(told), its(told), { why: "" });
  drafts.type(at(told, 1), its(told, 1), { why: "No data." });
  expect(drafts.of(at(told))).toEqual({
    ...at(told),
    typed: { answer: "We now say it." },
    // The comment that it is an answer to is kept with it.
    from: { answer: "", comment: UNANSWERED.comment },
  });
  expect(drafts.of(at(told, 1))?.typed).toEqual({ why: "No data." });
  expect(drafts.of({ ...at(told), round: 2 })).toBeNull();
});

test("typed back to what the file says, nothing is left to be saved", async () => {
  const told = withPoints(NOT_DONE);
  const { drafts, store } = await made();
  drafts.type(at(told), its(told), { answer: "Another." });
  await pause();
  expect(store.kept.size).toBe(1);
  drafts.type(at(told), its(told), { answer: NOT_DONE.response });
  expect(drafts.state.all).toEqual([]);
  await pause();
  expect(store.kept.size).toBe(0);
});

test("it is kept on this computer until it is saved, and is there the next time", async () => {
  const told = withPoints(UNANSWERED);
  const { drafts, store } = await made();
  drafts.type(at(told), its(told), { answer: "年齢を加えた。" });
  await drafts.keepNow();
  const next = await made(store);
  expect(next.drafts.of(at(told))?.typed).toEqual({ answer: "年齢を加えた。" });
  next.drafts.drop(at(told));
  await pause();
  expect((await made(store)).drafts.state).toEqual({ all: [], fault: null });
});

test("what another project has is not shown in this one, and is there when the person goes back", async () => {
  const told = withPoints(UNANSWERED);
  const { drafts } = await made();
  drafts.type(at(told), its(told), { answer: "Of the first." });
  await drafts.enter("C:\\papers\\another");
  expect(drafts.state.all).toEqual([]);
  await drafts.enter(ROOT);
  expect(drafts.of(at(told))?.typed).toEqual({ answer: "Of the first." });
});

test("once the file says the same there is nothing to save, whoever wrote it there", async () => {
  const before = withPoints(UNANSWERED);
  const { drafts } = await made();
  drafts.type(at(before), its(before), { answer: "We did.", why: "No data." });
  drafts.meet(withPoints(point("1.3", { response: "We did." })));
  expect(drafts.of(at(before))).toMatchObject({ typed: { why: "No data." }, from: { why: "" } });
});

test("what was typed while it was being saved stays, on what the file says now", async () => {
  const before = withPoints(UNANSWERED);
  const { drafts } = await made();
  const words = { answer: "We did." };
  drafts.type(at(before), its(before), words);
  drafts.type(at(before), its(before), { answer: "We did. Twice." });
  const after = withPoints(point("1.3", { response: "We did." }));
  drafts.meet(after, { at: at(before), words });
  const left = drafts.of(at(before));
  expect(left).toMatchObject({ typed: { answer: "We did. Twice." }, from: { answer: "We did." } });
  // So the file is not said to have been changed by another.
  expect(left && movedSince(left, its(after))).toEqual([]);
});

test("what was saved is no longer to be saved, whatever form the engine gave it", async () => {
  const before = withPoints(UNANSWERED);
  const { drafts } = await made();
  const words = { answer: "We did.\n" };
  drafts.type(at(before), its(before), words);
  drafts.meet(withPoints(point("1.3", { response: "We did." })), { at: at(before), words });
  expect(drafts.state.all).toEqual([]);
});

test("an answer that was changed in the file meanwhile is told, and what was typed stays", async () => {
  const before = withPoints(NOT_DONE);
  const { drafts } = await made();
  drafts.type(at(before), its(before), { answer: "Mine." });
  const after = withPoints({
    ...NOT_DONE,
    response: "A co-author's.",
    rebutted: "Another reason.",
  });
  drafts.meet(after);
  const draft = drafts.of(at(before));
  expect(draft?.typed).toEqual({ answer: "Mine." });
  // The reason was changed too, and the person has typed none.
  expect(draft && movedSince(draft, its(after))).toEqual(["answer"]);
  // Going on with it does not hide that.
  drafts.type(at(after), its(after), { answer: "Mine, longer." });
  const longer = drafts.of(at(before));
  expect(longer && movedSince(longer, its(after))).toEqual(["answer"]);
});

test("what was typed for a point that is gone is not lost, and one in a file that cannot be read is not gone", async () => {
  const before = withPoints(UNANSWERED);
  const { drafts } = await made();
  drafts.type(at(before), its(before), { answer: "Forty adults." });
  const without = withPoints(NOT_DONE);
  drafts.meet(without);
  const { all } = drafts.state;
  expect(all).toHaveLength(1);
  expect(homeless(all, before)).toEqual([]);
  expect(homeless(all, without)).toEqual(all);
  expect(homeless(all, read())).toEqual(all);
  expect(homeless(all, read(unreadable(1)))).toEqual([]);
});

test("what was typed for one comment is known not to be for another that has its number now", async () => {
  const told = withPoints(UNANSWERED);
  const { drafts, store } = await made();
  drafts.type(at(told), its(told), { answer: "Forty adults." });
  await drafts.keepNow();
  // A co-author put a point before it while the app was closed.
  const next = await made(store);
  const moved = withPoints({ ...UNANSWERED, comment: "Why were children left out?" });
  next.drafts.meet(moved);
  const draft = next.drafts.of(at(told));
  expect(draft && writtenFor(draft, its(moved))).toBe(UNANSWERED.comment);
  expect(draft && writtenFor(draft, its(told))).toBeNull();
  // Typing on does not make it one for the comment that is there.
  next.drafts.type(at(moved), its(moved), { answer: "Forty adults, all told." });
  const later = next.drafts.of(at(told));
  expect(later && writtenFor(later, its(moved))).toBe(UNANSWERED.comment);
});

test("what is typed to add a point is kept with the rest, from its first letter, until it is dropped", async () => {
  const told = withPoints(UNANSWERED);
  const { drafts, store } = await made();
  drafts.type(at(told), its(told), { answer: "Mine." });
  // It has no number yet, and the person has taken the reviewer's name out.
  drafts.begin(1, { reviewer: "", id: "", comment: "And the" });
  drafts.begin(1, { reviewer: "", id: "", comment: "And the children?" });
  drafts.begin(2, { reviewer: "editor", id: "1", comment: "" });
  await drafts.keepNow();
  const next = await made(store);
  expect(next.drafts.state.all).toHaveLength(3);
  expect(next.drafts.of(newIn(1))?.typed).toEqual({ comment: "And the children?" });
  expect(next.drafts.of(newIn(2))).toMatchObject({ reviewer: "editor", id: "1" });
  // The round is read again, and has no such point: it is not one that is gone.
  next.drafts.meet(told);
  expect(homeless(next.drafts.state.all, told).map(({ round }) => round)).toEqual([2]);
  next.drafts.drop(newIn(1));
  expect(next.drafts.of(newIn(1))).toBeNull();
  expect(next.drafts.of(at(told))?.typed).toEqual({ answer: "Mine." });
});

test("where it cannot be kept that is said, with nothing lost while the app runs", async () => {
  const told = withPoints(UNANSWERED);
  const { drafts, store } = await made();
  store.says = "The disk is full.";
  drafts.type(at(told), its(told), { answer: "We did." });
  await pause();
  expect(drafts.state.fault).toEqual({ what: "keep", said: "The disk is full." });
  await drafts.enter("C:\\papers\\another").catch(() => {});
  await drafts.enter(ROOT);
  expect(drafts.of(at(told))?.typed).toEqual({ answer: "We did." });
  store.says = null;
  await drafts.keepNow();
  expect(drafts.state.fault).toBeNull();
});

test("where what was kept cannot be read that is said, and it is asked for again the next time", async () => {
  const store = new StandInStore();
  store.kept.set(ROOT, '{"all": [{"round": "one"}]}');
  const { drafts } = await made(store);
  expect(drafts.state).toEqual({ all: [], fault: { what: "held", said: null } });
  store.says = "Another program has it open.";
  await drafts.enter(ROOT);
  expect(drafts.state.fault).toEqual({ what: "held", said: "Another program has it open." });
  store.says = null;
  store.kept.delete(ROOT);
  await drafts.enter(ROOT);
  expect(drafts.state.fault).toBeNull();
});
