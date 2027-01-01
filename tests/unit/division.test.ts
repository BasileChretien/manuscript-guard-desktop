import { expect, test } from "vitest";
import {
  type Division,
  join,
  leaveOut,
  makePoint,
  nextPoint,
  type Piece,
  readDivision,
  rename,
  settle,
  split,
  startsIn,
  takeIn,
  whole,
} from "../../src/respond/division.ts";
import { BEFORE, divided, LETTER, NO_NUMBER } from "../support/journal-letter.ts";

const DIVISION = readDivision(divided()) as Division;
/** Each piece in one line: the name of a point, or a dash, and how its text begins. */
const told = ({ pieces }: Division) =>
  pieces.map((one) => {
    const name = one.kind === "point" ? `${one.reviewer} ${one.id}` : "-";
    return `${name} | ${one.text.trim().slice(0, 20)}`;
  });
const at = (division: Division, index: number) => division.pieces[index] as Piece;
const FIRST = [
  "- | Dear author,",
  "- | Reviewer 1:",
  "reviewer-1 1.0 | The paper is clear.",
  "reviewer-1 1.1 | 1. Define a case. Wh",
  "reviewer-1 1.2 | 2. Say how the ages ",
  "- | Reviewer #2:",
  "reviewer-2 2.1 | 年齢の記載がありません。平均も示してくだ",
  "- | Yours sincerely,\nThe",
];

test("a letter that the engine divided is read, each line of it", () => {
  expect(told(DIVISION)).toEqual(FIRST);
  expect(whole(DIVISION)).toBe(LETTER);
  expect(at(DIVISION, 2).doubts).toEqual([BEFORE]);
  expect(at(DIVISION, 0)).toMatchObject({ says: "what the letter says before the first remark" });
  // What a reader does not see in it is said of the whole.
  const screened = { said: ["2 words that are white on white"] };
  expect(readDivision(divided({ screened }))?.screened.said).toEqual(screened.said);
});

test("what the person has changed is read again as it was left", () => {
  const changed = leaveOut(split(DIVISION, 3, 18), 2);
  expect(readDivision(JSON.parse(JSON.stringify(changed)))).toEqual(changed);
});

const ONE = { kind: "point", text: "a", reviewer: "editor", id: "1", label: "", doubts: [] };
test("a point is read as the engine gives one", () => {
  expect(readDivision(divided({ pieces: [ONE] }))?.pieces).toEqual([ONE]);
});

test.each([
  ["another schema", divided({ schema: "manuscript-guard/letter/2" })],
  ["no pieces", divided({ pieces: null })],
  ["a piece of another kind", divided({ pieces: [{ ...ONE, kind: "note" }] })],
  ["a point of nobody", divided({ pieces: [{ ...ONE, reviewer: null }] })],
  ["doubts that are none", divided({ doubts: ["it is long"] })],
  ["nothing said of what it hides", divided({ screened: null })],
  ["no object", "a letter"],
])("%s is not taken for a division", (_, json) => {
  expect(readDivision(json)).toBeNull();
});

test("a point is joined with the next one, and with what is between them", () => {
  const one = join(DIVISION, 3);
  expect(told(one).slice(3, 5)).toEqual([
    "reviewer-1 1.1 | 1. Define a case. Wh",
    "- | Reviewer #2:",
  ]);
  expect(at(one, 3).text).toBe(
    "1. Define a case. Who was counted?\n2. Say how the ages were taken.\n\n",
  );
  // Over a heading, which is then in the point.
  const over = join(one, 3);
  expect(at(over, 3).text).toContain("Reviewer #2:\n年齢");
  expect(over.pieces).toHaveLength(5);
  // The last one has none after it.
  expect(join(over, 3)).toBe(over);
  expect(whole(over)).toBe(LETTER);
});

test("what is not sure of two points is not sure of the two as one, and is said once", () => {
  // The one before the numbers, and then the one with no number, which the engine may doubt twice.
  expect(at(join(DIVISION, 2), 2).doubts).toEqual([BEFORE]);
  const all = join(join(join(DIVISION, 2), 2), 2);
  expect(at(all, 2).doubts).toEqual([BEFORE, NO_NUMBER]);
  const pieces = [
    { ...ONE, doubts: [NO_NUMBER] },
    { kind: "left-out", text: "A title\n", doubts: [BEFORE], says: "a heading" },
    { ...ONE, id: "1.2", doubts: [NO_NUMBER] },
  ];
  const two = readDivision(divided({ pieces })) as Division;
  expect(at(join(two, 0), 0).doubts).toEqual([NO_NUMBER, BEFORE]);
  expect(at(takeIn(two, 1), 0).doubts).toEqual([NO_NUMBER, BEFORE]);
});

test("the point that would be joined is known before, since it can be another reviewer's", () => {
  expect(nextPoint(DIVISION, 3)).toMatchObject({ reviewer: "reviewer-1", id: "1.2" });
  expect(nextPoint(DIVISION, 4)).toMatchObject({ reviewer: "reviewer-2", id: "2.1" });
  expect(nextPoint(DIVISION, 6)).toBeNull();
  // What is no point is joined with nothing.
  expect(nextPoint(DIVISION, 1)).toBeNull();
});

test("a point is split where a sentence of it begins, and the second has a name that is free", () => {
  const starts = startsIn(at(DIVISION, 3));
  // The number at its start is no sentence that a second point could begin after.
  expect(starts.map(({ words }) => words)).toEqual(["Who was counted?"]);
  const two = split(DIVISION, 3, starts[0]?.offset as number);
  expect(told(two).slice(3, 6)).toEqual([
    "reviewer-1 1.1 | 1. Define a case.",
    "reviewer-1 1.1b | Who was counted?",
    "reviewer-1 1.2 | 2. Say how the ages ",
  ]);
  expect(at(two, 4)).toMatchObject({ label: "" });
  expect(whole(two)).toBe(LETTER);
  // What is not sure of it can be so of each of the two.
  const unsure = split(DIVISION, 6, startsIn(at(DIVISION, 6))[0]?.offset as number);
  expect([at(unsure, 6).doubts, at(unsure, 7).doubts]).toEqual([[NO_NUMBER], [NO_NUMBER]]);
  // Of a letter in Japanese too, which has no space after a sentence.
  expect(startsIn(at(DIVISION, 6)).map(({ words }) => words)).toEqual(["平均も示してください。"]);
});

test("a point split twice gives three names, and none is given twice", () => {
  const long = divided({
    pieces: [
      {
        kind: "point",
        text: "One. Two. Three.",
        reviewer: "editor",
        id: "E1",
        label: "",
        doubts: [],
      },
    ],
  });
  const again = split(split(readDivision(long) as Division, 0, 10), 0, 5);
  expect(told(again)).toEqual(["editor E1 | One.", "editor E1c | Two.", "editor E1b | Three."]);
});

test("no split gives a point with no words", () => {
  for (const offset of [0, 2, 3, 400, -1]) expect(split(DIVISION, 3, offset)).toBe(DIVISION);
});

test("a point can be left out, and what was left out made a point or added to the one above", () => {
  const without = leaveOut(DIVISION, 2);
  expect(at(without, 2)).toMatchObject({ kind: "left-out", says: null, doubts: [] });
  const back = makePoint(without, 2);
  // It is the point it was, with what the engine is not sure of.
  expect(at(DIVISION, 2).doubts).toEqual([BEFORE]);
  expect(at(back, 2)).toEqual(at(DIVISION, 2));
  // One that the engine left out takes the reviewer of the point nearest to it, and a name that is free.
  expect(at(makePoint(DIVISION, 7), 7)).toMatchObject({ reviewer: "reviewer-2", id: "2.1b" });
  const more = takeIn(DIVISION, 5);
  expect(at(more, 4).text).toBe("2. Say how the ages were taken.\n\nReviewer #2:\n");
  expect(at(more, 4)).toMatchObject({ id: "1.2", label: "2. " });
  // There is no point above the first.
  expect(takeIn(DIVISION, 0)).toBe(DIVISION);
  for (const one of [without, back, more]) expect(whole(one)).toBe(LETTER);
});

test("a point that was left out is the same reviewer's, with its number, once it is one again", () => {
  // Of the second reviewer, whose first point it is: the one above it is of the first.
  const back = makePoint(leaveOut(DIVISION, 6), 6);
  expect(at(back, 6)).toMatchObject({ kind: "point", reviewer: "reviewer-2", id: "2.1" });
  // Also where the app was closed between the two.
  const kept = readDivision(JSON.parse(JSON.stringify(leaveOut(DIVISION, 4)))) as Division;
  expect(at(makePoint(kept, 4), 4)).toEqual({ ...at(DIVISION, 4), doubts: [] });
  expect(at(DIVISION, 4)).toMatchObject({ id: "1.2", label: "2. " });
  // Its name can have been given to another meanwhile.
  const given = rename(leaveOut(DIVISION, 4), 3, { reviewer: "reviewer-1", id: "1.2" });
  expect(at(makePoint(given, 4), 4)).toMatchObject({ id: "1.2b", label: "2. " });
  expect(whole(makePoint(given, 4))).toBe(LETTER);
});

test("what is not sure of a point that was left out comes back with its words, wherever they go", () => {
  const without = leaveOut(DIVISION, 2);
  // To the point above it, and into one with the points on both sides of it.
  const last = leaveOut(DIVISION, 6);
  expect(at(takeIn(takeIn(last, 5), 5), 4).doubts).toEqual([NO_NUMBER]);
  const pieces = [ONE, { ...ONE, id: "2", doubts: [NO_NUMBER] }, { ...ONE, id: "3" }];
  const three = readDivision(divided({ pieces })) as Division;
  expect(at(join(leaveOut(three, 1), 0), 0).doubts).toEqual([NO_NUMBER]);
  // Also where the app was closed meanwhile.
  const kept = readDivision(JSON.parse(JSON.stringify(without))) as Division;
  expect(at(makePoint(kept, 2), 2)).toEqual(at(DIVISION, 2));
  // One that was kept by the app of before this was known is read as it was then.
  const was = { reviewer: "reviewer-1", id: "1.0", label: "" };
  const before = { ...at(without, 2), was };
  const older = readDivision(divided({ pieces: [before] })) as Division;
  expect(at(makePoint(older, 0), 0)).toMatchObject({ ...was, doubts: [] });
  // What the person has settled stays so.
  expect(at(makePoint(leaveOut(settle(DIVISION, 2), 2), 2), 2).doubts).toEqual([]);
});

test("what the engine left out and was not sure of is not sure as a point either", () => {
  const TITLE = { code: "title-guessed", says: "This line was taken as a title." };
  const pieces = [{ kind: "left-out", text: "Typos\n", doubts: [TITLE], says: "a heading" }];
  const one = readDivision(divided({ pieces })) as Division;
  expect(at(makePoint(one, 0), 0).doubts).toEqual([TITLE]);
});

test("a letter in which the engine found no point can be given one", () => {
  const pieces = [{ kind: "left-out", text: "Please shorten it.", doubts: [], says: "a heading" }];
  const none = readDivision(divided({ pieces })) as Division;
  expect(at(makePoint(none, 0), 0)).toMatchObject({ reviewer: "reviewer-1", id: "1.1" });
});

test("a point is renamed, and the names are given as they are typed, less the blanks around them", () => {
  const named = rename(DIVISION, 6, { reviewer: " reviewer-3 ", id: " 3.1" });
  expect(at(named, 6)).toMatchObject({ reviewer: "reviewer-3", id: "3.1" });
  // Its words are as they were, and so is what is not sure of them.
  expect(at(named, 6).doubts).toEqual(at(DIVISION, 6).doubts);
  expect(at(DIVISION, 6).doubts).toHaveLength(1);
  expect(told(DIVISION)).toEqual(FIRST);
});

test("what the engine doubts is settled by the person's word, and by nothing else", () => {
  const settled = settle(DIVISION, 2);
  expect(at(settled, 2).doubts).toEqual([]);
  expect(at(settled, 6).doubts).toHaveLength(1);
});

test("whatever is done to it, no line of the letter is lost", () => {
  let state = 20_261_230;
  const next = (below: number) => {
    state = (state * 48_271) % 2_147_483_647;
    return state % below;
  };
  let division = DIVISION;
  for (let time = 0; time < 400; time++) {
    const index = next(division.pieces.length);
    const starts = startsIn(at(division, index));
    const start = starts[next(Math.max(starts.length, 1))]?.offset ?? 0;
    const ways = [
      () => join(division, index),
      () => split(division, index, start),
      () => leaveOut(division, index),
      () => makePoint(division, index),
      () => takeIn(division, index),
    ];
    division = (ways[next(ways.length)] as () => Division)();
    expect(whole(division)).toBe(LETTER);
    const names = division.pieces.flatMap((one) =>
      one.kind === "point" ? [`${one.reviewer} ${one.id}`] : [],
    );
    expect(new Set(names).size).toBe(names.length);
    expect(division.pieces.every(({ text }) => text.trim() !== "")).toBe(true);
  }
});
