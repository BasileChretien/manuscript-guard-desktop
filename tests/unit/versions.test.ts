import { expect, test } from "vitest";
import {
  type Apart,
  apartIn,
  chosen,
  compared,
  type Side,
  type Stretch,
  textOf,
} from "../../src/write/versions.ts";

const MINE = "# Methods\n\nWe counted 120 visits.\n\nWe asked nobody.\n";

/** Each place, as its two texts. */
const texts = (stretches: Stretch[]) =>
  apartIn(stretches).map(({ line, mine, theirs }) => [line, textOf(mine), textOf(theirs)]);
/** What only one side has, between marks. */
const marked = (one: Apart | undefined, side: Side) =>
  one?.[side].map(({ text, own }) => (own ? `[${text}]` : text)).join("");

test("two versions that are the same have nothing to choose", () => {
  expect(compared(MINE, MINE)).toEqual([MINE]);
  expect(compared("", "")).toEqual([]);
});

test("a line that differs is shown whole, with what each side alone has", () => {
  const found = compared(MINE, MINE.replace("120 visits", "121 visits in Osaka"));
  expect(texts(found)).toEqual([
    [3, "We counted 120 visits.\n", "We counted 121 visits in Osaka.\n"],
  ]);
  const [one] = apartIn(found);
  expect(marked(one, "mine")).toBe("We counted 12[0] visits.\n");
  expect(marked(one, "theirs")).toBe("We counted 12[1] visits[ in Osaka].\n");
});

test("lines that came or went bring no other line with them", () => {
  const more = MINE.replace("We asked", "This one is new.\n\nWe asked");
  expect(texts(compared(MINE, more))).toEqual([[5, "", "This one is new.\n\n"]]);
  expect(texts(compared(more, MINE))).toEqual([[5, "This one is new.\n\n", ""]]);
});

test("two lines that follow each other are two choices", () => {
  const mine = "Alpha is the first of them.\nBeta is the second of them.\n";
  const theirs = "Alpha is the first of all.\nBeta is the second of all.\n";
  const found = compared(mine, theirs);
  expect(texts(found)).toHaveLength(2);
  expect(chosen(found, ["mine", "theirs"])).toBe(
    "Alpha is the first of them.\nBeta is the second of all.\n",
  );
});

test("a word of mine is not given up for a paragraph of theirs right after it", () => {
  const mine = "We counted 125 visits.\nWe asked nobody.\n";
  const theirs = "We counted 120 visits.\nThis one is new.\nWe asked nobody.\n";
  const found = compared(mine, theirs);
  expect(texts(found)).toEqual([
    [1, "We counted 125 visits.\n", "We counted 120 visits.\n"],
    [2, "", "This one is new.\n"],
  ]);
  expect(chosen(found, ["mine", "theirs"])).toBe(
    "We counted 125 visits.\nThis one is new.\nWe asked nobody.\n",
  );
});

test("lines of mine that others took the place of are one choice", () => {
  const found = compared("One.\nAlpha beta gamma.\nTwo.\n", "One.\n結果は次のとおり。\nTwo.\n");
  expect(texts(found)).toHaveLength(1);
});

test("a last line with no end is shown whole too", () => {
  expect(texts(compared("One.\nTwo.", "One.\nTwo.\nThree."))).toEqual([
    [2, "Two.", "Two.\nThree."],
  ]);
  expect(texts(compared("", "All of it."))).toEqual([[1, "", "All of it."]]);
});

test("a place with no side is no choice", () => {
  expect(() => chosen(compared("a\n", "b\n"), [])).toThrow();
});

/** A run of numbers from 0 to 1 that is the same each time. */
function chance(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

test("one side at every place gives that version, and any choice keeps what is in both", () => {
  const next = chance(20261227);
  const among = <T>(all: readonly T[]) => all[Math.floor(next() * all.length)] as T;
  const WORDS = ["the", "visits", "were", "counted", "in", "Osaka", "患者", "é", "120", "😀"];
  const line = () => Array.from({ length: Math.floor(next() * 8) }, () => among(WORDS)).join(" ");
  for (let round = 0; round < 400; round++) {
    const lines = Array.from({ length: 1 + Math.floor(next() * 12) }, line);
    const end = () => among(["", "\n"]);
    const mine = lines.join("\n") + end();
    const changed = lines.flatMap((one) =>
      among([() => [one], () => [one], () => [], () => [line()], () => [one, line()]])(),
    );
    const theirs = changed.join("\n") + end();
    const found = compared(mine, theirs);
    const places = apartIn(found);
    const all = (side: Side) =>
      chosen(
        found,
        places.map(() => side),
      );
    expect(all("mine")).toBe(mine);
    expect(all("theirs")).toBe(theirs);
    for (const { mine: one, theirs: other } of places) expect(textOf(one)).not.toBe(textOf(other));
    const some = chosen(
      found,
      places.map(() => among(["mine", "theirs"] as const)),
    );
    let from = 0;
    for (const same of found.filter((one) => typeof one === "string")) {
      expect(some.indexOf(same, from)).toBeGreaterThanOrEqual(from);
      from = some.indexOf(same, from) + same.length;
    }
  }
});
