// What differs between two versions of a paper's text, so that the one can be made of the other and
// what nobody touched keeps its place.

import { diff } from "@codemirror/merge";

/** What stands from here to there in the one text is this in the other. */
export interface Difference {
  from: number;
  to: number;
  insert: string;
}

/** How far two texts are compared before what differs is taken in larger pieces: a text that is
 * another one altogether must not hold up the window. */
const COMPARED = { scanLimit: 500 };

/** How many pairs of lines are held against each other between two that stayed. Where there are more,
 * it is another text, and only its letters are compared. */
const MOST_PAIRS = 2500;
/** From how much alike two lines are the one is the other, changed. */
const ALIKE = 0.3;

/** The lines that stayed are found first, then those that were changed, and letters are compared only
 * within these. By letters alone, a new paragraph is found in the middle of the next one where both
 * begin with "The", and what the person types next goes into it. */
export function differences(was: string, now: string): Difference[] {
  const [before, after] = [linesOf(was), linesOf(now)];
  const end = { one: before.length, other: after.length };
  const found: Difference[] = [];
  let next: Pair = { one: 0, other: 0 };
  for (const kept of [...stayed(before, after), end]) {
    found.push(
      ...between(before.slice(next.one, kept.one), after.slice(next.other, kept.other), {
        from: startOf(before, next.one),
        to: startOf(before, kept.one),
      }),
    );
    next = { one: kept.one + 1, other: kept.other + 1 };
  }
  return found;
}

interface Line {
  text: string;
  at: number;
}

/** A line of the one text and the same one in the other, by their numbers. */
interface Pair {
  one: number;
  other: number;
}

function linesOf(text: string): Line[] {
  let at = 0;
  return text.split(/(?<=\n)/).map((line) => {
    at += line.length;
    return { text: line, at: at - line.length };
  });
}

/** Where this line begins, or where the text ends after the last one. */
function startOf(lines: Line[], line: number): number {
  const last = lines.at(-1);
  return lines[line]?.at ?? (last ? last.at + last.text.length : 0);
}

/** The lines that are once in each text and the same in both, but for those that changed places: the
 * most that are in the same order. */
function stayed(before: Line[], after: Line[]): Pair[] {
  type Row = Pair & { before: Row | undefined };
  const others = once(after);
  // Of the rows found so far, the last line of one of each length: the one furthest up in `after`.
  const rows: Row[] = [];
  for (const [text, one] of once(before)) {
    const other = others.get(text);
    if (other === undefined) continue;
    let [low, high] = [0, rows.length];
    while (low < high) {
      const middle = (low + high) >> 1;
      if ((rows[middle]?.other ?? 0) < other) low = middle + 1;
      else high = middle;
    }
    rows[low] = { one, other, before: rows[low - 1] };
  }
  const longest: Pair[] = [];
  for (let row = rows.at(-1); row; row = row.before) longest.push(row);
  return longest.reverse();
}

function once(lines: Line[]): Map<string, number> {
  const seen = new Map<string, number>();
  const twice = new Set<string>();
  for (const [at, { text }] of lines.entries()) {
    if (seen.has(text)) twice.add(text);
    seen.set(text, at);
  }
  for (const text of twice) seen.delete(text);
  return seen;
}

/** What differs between two lines that stayed: lines that came or went, whole, and what changed within
 * one that is still the same. */
function between(before: Line[], after: Line[], { from, to }: { from: number; to: number }) {
  const [was, now] = [textOf(before), textOf(after)];
  if (before.length * after.length > MOST_PAIRS) return letters(was, now, from);
  const found: Difference[] = [];
  let next: Pair = { one: 0, other: 0 };
  for (const pair of [...changed(before, after), { one: before.length, other: after.length }]) {
    const lines = { from: before[next.one]?.at ?? to, to: before[pair.one]?.at ?? to };
    const insert = textOf(after.slice(next.other, pair.other));
    if (lines.from !== lines.to || insert !== "") found.push({ ...lines, insert });
    const [one, other] = [before[pair.one], after[pair.other]];
    if (one && other) found.push(...letters(one.text, other.text, one.at));
    next = { one: pair.one + 1, other: pair.other + 1 };
  }
  return found;
}

const textOf = (lines: Line[]): string => lines.map(({ text }) => text).join("");

const letters = (was: string, now: string, at: number): Difference[] =>
  diff(was, now, COMPARED).map(({ fromA, toA, fromB, toB }) => ({
    from: at + fromA,
    to: at + toA,
    insert: now.slice(fromB, toB),
  }));

/** Which line became which, in the same order in both: those that are the most alike in all. */
function changed(before: Line[], after: Line[]): Pair[] {
  const [ones, others] = [before.map(piecesOf), after.map(piecesOf)];
  const like = ones.map((one) => others.map((other) => alike(one, other)));
  // The most there can be from this pair of lines on.
  const most = Array.from({ length: before.length + 1 }, () => Array(after.length + 1).fill(0));
  const from = (one: number, other: number): number => most[one]?.[other] ?? 0;
  const withPair = ({ one, other }: Pair) => {
    const much = like[one]?.[other] ?? 0;
    return much > 0 ? much + from(one + 1, other + 1) : 0;
  };
  for (let one = before.length - 1; one >= 0; one--) {
    for (let other = after.length - 1; other >= 0; other--) {
      const without = Math.max(from(one + 1, other), from(one, other + 1));
      (most[one] as number[])[other] = Math.max(without, withPair({ one, other }));
    }
  }
  const pairs: Pair[] = [];
  let at: Pair = { one: 0, other: 0 };
  while (from(at.one, at.other) > 0) {
    const { one, other } = at;
    // Of lines that are the same, as empty ones are, the first: what was put after them stays there.
    if (from(one, other) === withPair(at)) {
      pairs.push(at);
      at = { one: one + 1, other: other + 1 };
    } else if (from(one, other) === from(one, other + 1)) at = { one, other: other + 1 };
    else at = { one: one + 1, other };
  }
  return pairs;
}

/** Every three letters that follow each other in a line, which also serves where no space parts words. */
function piecesOf({ text }: Line): Set<string> {
  const pieces = new Set<string>();
  for (let at = 0; at < Math.max(text.length - 2, 1); at++) pieces.add(text.slice(at, at + 3));
  return pieces;
}

/** From 0, nothing alike, to 1. */
function alike(one: Set<string>, other: Set<string>): number {
  let both = 0;
  for (const piece of one) if (other.has(piece)) both += 1;
  const much = (2 * both) / (one.size + other.size);
  return much < ALIKE ? 0 : much;
}
