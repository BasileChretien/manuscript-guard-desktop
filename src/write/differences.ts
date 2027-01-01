// What differs between two versions of a paper's text, so that the one can be made of the other and
// what nobody touched keeps its place.

import { diff } from "@codemirror/merge";
import { ChangeSet } from "@codemirror/state";
import type { Span } from "../findings/lines.ts";

/** What stands from here to there in the one text is this in the other. */
export interface Difference {
  from: number;
  to: number;
  insert: string;
}

/** How far two texts are compared before what differs is taken in larger pieces: a text that is
 * another one altogether must not hold up the window. */
const COMPARED = { scanLimit: 250 };

/** How many pairs of lines are held against each other between two that stayed. Where there are more,
 * it is another text, and only its letters are compared. */
const MOST_PAIRS = 5000;
/** How much is held against each other to find lines that were cut or joined, by 32 pieces at a time. It
 * is more where another program wrapped a text that was one line, and its letters say that best. */
const MOST_HELD = 2_000_000;
/** From how much alike two lines are the one is the other, changed. */
const ALIKE = 0.3;
/** How much of what a line adds to those before it must be from the one line they are held against, for
 * that one to have been cut in two. */
const CUT = 0.5;
/** How much less the letters alone must change to be taken before whole lines, and what each place where
 * something changes counts, in letters. */
const FAR_LESS = 0.5;
const PLACE = 10;
/** What a pair of empty lines counts, which is less than any with words. */
const EMPTY = 0.001;

/** The lines that stayed are found first, then those that were changed, cut in two or joined, and
 * letters are compared only within these. By letters alone, a new paragraph is found in the middle of
 * the next one where both begin with "The", and what the person types next goes into it. */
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

/** What is taken whole where words are compared: a word, or a sign; a number with its decimals, since a
 * part of one put beside another reads as a third; and in Chinese and Japanese, which put no space
 * between words, a character. */
const WHOLE =
  /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}]|\p{N}+(?:[.,]\p{N}+)+|[[\p{L}\p{M}\p{N}]--[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}]]+|\s+|[\s\S]/gv;

/** The one passage beside the other, in stretches that are cut between words. Both sides of a stretch are
 * the same where nothing differs. */
export function wordsBeside(was: string, now: string): { was: string; now: string }[] {
  const known = new Map<string, string>();
  /** Each word as one letter, the same for the same word, so that no word is compared within. */
  const spelt = (words: string[]) =>
    words
      .map((word) => {
        const letter = known.get(word) ?? String.fromCharCode(known.size + 1);
        known.set(word, letter);
        return letter;
      })
      .join("");
  const [before, after] = [was.match(WHOLE) ?? [], now.match(WHOLE) ?? []];
  const found: { was: string; now: string }[] = [];
  let next = 0;
  const same = (to: number) => {
    const text = before.slice(next, to).join("");
    if (text !== "") found.push({ was: text, now: text });
  };
  for (const { fromA, toA, fromB, toB } of diff(spelt(before), spelt(after), COMPARED)) {
    same(fromA);
    found.push({
      was: before.slice(fromA, toA).join(""),
      now: after.slice(fromB, toB).join(""),
    });
    next = toA;
  }
  same(before.length);
  return found;
}

/** Where these places of the one text are in the other. What was put at an edge of one is not in it, and
 * one whose words are gone is where they were. */
export function placesIn(was: string, now: string, places: readonly Span[]): Span[] {
  if (was === now || places.length === 0) return [...places];
  const changes = ChangeSet.of(differences(was, now), was.length, "\n");
  return places.map((one) => moved(one, changes));
}

/** Whether something of the one text went or came at this place of it, or right beside it. */
export const isTouched = (was: string, now: string, place: Span): boolean =>
  was !== now && differences(was, now).some((one) => one.from <= place.to && one.to >= place.from);

const isSpace = (text: string, at: number): boolean => /\s/.test(text[at] ?? " ");

/** The place with the rest of the words that it begins and ends in, or that it is right beside: up to the
 * next space, which is far in a text that puts none between its words. */
export function wholeWords(text: string, { from, to }: Span): Span {
  let [start, end] = [from, to];
  while (start > 0 && !isSpace(text, start - 1)) start -= 1;
  while (end < text.length && !isSpace(text, end)) end += 1;
  return { from: start, to: end };
}

/** Every place where these words stand in the text. */
export function placesOf(text: string, words: string): Span[] {
  const found: Span[] = [];
  if (words === "") return found;
  for (let at = text.indexOf(words); at >= 0; at = text.indexOf(words, at + 1)) {
    found.push({ from: at, to: at + words.length });
  }
  return found;
}

/** Whether the one place has all of the other in it. */
export const holds = (one: Span, other: Span): boolean =>
  one.from <= other.from && one.to >= other.to;

/** Where it is after these changes. */
export function moved({ from, to }: Span, changes: ChangeSet): Span {
  const start = changes.mapPos(from, 1);
  return { from: start, to: Math.max(start, changes.mapPos(to, -1)) };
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

/** What differs between two lines that stayed. By letters alone where that changes far less, as where a
 * sentence went from one paragraph to the next. */
function between(before: Line[], after: Line[], place: { from: number; to: number }): Difference[] {
  if (before.length === 0 && after.length === 0) return [];
  const byLetters = letters(textOf(before), textOf(after), place.from);
  const became = before.length * after.length > MOST_PAIRS ? null : changed(before, after);
  if (became === null) return byLetters;
  const byLines = linesBetween(before, after, place, became);
  return changesOf(byLetters) < FAR_LESS * changesOf(byLines) ? byLetters : byLines;
}

/** How much these change: the letters that went and came, and some for each place. */
const changesOf = (found: Difference[]): number =>
  found.reduce((sum, { from, to, insert }) => sum + to - from + insert.length + PLACE, 0);

/** Lines that came or went, whole, and what changed within those that are still the same. */
function linesBetween(
  before: Line[],
  after: Line[],
  { from, to }: { from: number; to: number },
  became: Became[],
): Difference[] {
  const was = textOf(before);
  const found: Difference[] = [];
  let next: Pair = { one: 0, other: 0 };
  const end = { one: before.length, other: after.length, ones: 0, others: 0 };
  for (const { one, other, ones, others } of [...became, end]) {
    const lines = { from: before[next.one]?.at ?? to, to: before[one]?.at ?? to };
    const insert = textOf(after.slice(next.other, other));
    if (lines.from !== lines.to || insert !== "") found.push(withoutEnd(was, from, lines, insert));
    next = { one: one + ones, other: other + others };
    const [its, theirs] = [before.slice(one, next.one), after.slice(other, next.other)];
    if (ones > 0) found.push(...letters(textOf(its), textOf(theirs), lines.to));
  }
  return found;
}

/** Where lines took the place of others, the end of the last one stayed: what is being typed in a line
 * that went must not go to the start of the next one. */
function withoutEnd(
  was: string,
  begins: number,
  { from, to }: { from: number; to: number },
  insert: string,
): Difference {
  const both = to > from && was[to - begins - 1] === "\n" && insert.endsWith("\n");
  return both ? { from, to: to - 1, insert: insert.slice(0, -1) } : { from, to, insert };
}

const textOf = (lines: Line[]): string => lines.map(({ text }) => text).join("");

/** The letters that differ. With half of a character in one of them, which can be typed and is in no file,
 * CodeMirror's comparison may never end or give another text: all of it is then one difference. */
function letters(was: string, now: string, at: number): Difference[] {
  if (was === now) return [];
  if (!was.isWellFormed() || !now.isWellFormed())
    return [{ from: at, to: at + was.length, insert: now }];
  return diff(was, now, COMPARED).map(({ fromA, toA, fromB, toB }) => ({
    from: at + fromA,
    to: at + toA,
    insert: now.slice(fromB, toB),
  }));
}

/** Lines of the one text that became these of the other, from the first of each: one and one, one that
 * was cut, or some that were joined. */
interface Became extends Pair {
  ones: number;
  others: number;
}

/** Which lines became which, in the same order in both: those that have the most in common in all. A
 * long paragraph counts for more than a short one. `null` where that is too much to find out. */
function changed(before: Line[], after: Line[]): Became[] | null {
  const left = { toHold: MOST_HELD };
  const { ones, others } = piecesOf(before, after);
  // From these two lines on: the most there can be in common, and what to take first for it.
  const most = Array.from({ length: ones.length + 1 }, () => Array(others.length + 1).fill(0));
  const first: (Became | null)[][] = ones.map(() => Array(others.length).fill(null));
  const from = (one: number, other: number): number => most[one]?.[other] ?? 0;
  for (let one = ones.length - 1; one >= 0; one--) {
    for (let other = others.length - 1; other >= 0; other--) {
      let best = Math.max(from(one + 1, other), from(one, other + 1));
      const ways = waysOf(ones, others, { one, other }, left);
      if (left.toHold < 0) return null;
      for (const { much, ...sizes } of ways) {
        const all = much + from(one + sizes.ones, other + sizes.others);
        // Of lines that are the same, as empty ones are, the first: what was put after them stays there.
        const isMore = first[one]?.[other] ? all > best : all >= best;
        if (!isMore) continue;
        best = all;
        (first[one] as (Became | null)[])[other] = { one, other, ...sizes };
      }
      (most[one] as number[])[other] = best;
    }
  }
  const taken: Became[] = [];
  let at: Pair = { one: 0, other: 0 };
  while (from(at.one, at.other) > 0) {
    const { one, other } = at;
    const take = first[one]?.[other];
    if (take) {
      taken.push(take);
      at = { one: one + take.ones, other: other + take.others };
    } else if (from(one, other) === from(one, other + 1)) at = { one, other: other + 1 };
    else at = { one: one + 1, other };
  }
  return taken;
}

/** How much more may be held against each other, which is counted down. */
interface Left {
  toHold: number;
}

interface Way {
  ones: number;
  others: number;
  /** How much the two sides have in common. */
  much: number;
}

/** The ways in which the lines from these two on can be the same ones, changed. */
function waysOf(ones: Pieces[], others: Pieces[], { one, other }: Pair, left: Left): Way[] {
  const [its, theirs] = [ones[one], others[other]];
  if (!its || !theirs) return [];
  if (its.size === 0 || theirs.size === 0) {
    return its.size === theirs.size ? [{ ones: 1, others: 1, much: EMPTY }] : [];
  }
  const both = inBoth(its, theirs);
  const much = beyondChance(both, its, theirs);
  return [
    ...(much > 0 ? [{ ones: 1, others: 1, much }] : []),
    ...cut(its, others, { at: other, both, left }).map(({ count, much }) => ({
      ones: 1,
      others: count,
      much,
    })),
    ...cut(theirs, ones, { at: one, both, left }).map(({ count, much }) => ({
      ones: count,
      others: 1,
      much,
    })),
  ];
}

/** The ways in which this line can have been cut into those from `at` on, the first of which has `both` in
 * common with it: how many they are, and how much of it they have. Each has most of what is in no other
 * of them from that line. */
function cut(
  whole: Pieces,
  parts: Pieces[],
  { at, both, left }: { at: number; both: number; left: Left },
): { count: number; much: number }[] {
  const ways: { count: number; much: number }[] = [];
  let before = parts[at] as Pieces;
  if (both < CUT * before.size) return ways;
  for (let end = at + 1; end < parts.length; end++) {
    const part = parts[end] as Pieces;
    left.toHold -= whole.bits.length;
    if (left.toHold < 0) break;
    if (part.size === 0) continue;
    if (!adds(part, before, whole) || (ways.length === 0 && !adds(before, part, whole))) break;
    before = together(before, part);
    const much = beyondChance(inBoth(before, whole), before, whole);
    if (much > 0) ways.push({ count: end + 1 - at, much });
  }
  return ways;
}

/** Whether most of what only this part has, and not the other, is from the whole. */
function adds(part: Pieces, other: Pieces, whole: Pieces): boolean {
  let [own, its] = [0, 0];
  for (let at = 0; at < part.bits.length; at++) {
    const only = (part.bits[at] as number) & ~(other.bits[at] as number);
    own += bitsIn(only);
    its += bitsIn(only & (whole.bits[at] as number));
  }
  return own > 0 && its >= CUT * own;
}

/** Every three letters that follow each other in a line, which also serves where no space parts words.
 * An empty line has none. Each is one bit, at the same place in all lines: they are held against each
 * other by the thousand while the window waits. */
interface Pieces {
  bits: Uint32Array;
  size: number;
}

function piecesOf(before: Line[], after: Line[]): { ones: Pieces[]; others: Pieces[] } {
  const places = new Map<string, number>();
  const placesOf = ({ text }: Line): Set<number> => {
    const line = text.replace(/\n$/, "");
    const found = new Set<number>();
    const add = (piece: string) => {
      const place = places.get(piece) ?? places.size;
      places.set(piece, place);
      found.add(place);
    };
    for (let at = 0; at < line.length - 2; at++) add(line.slice(at, at + 3));
    if (found.size === 0 && line !== "") add(line);
    return found;
  };
  const [ones, others] = [before.map(placesOf), after.map(placesOf)];
  const asBits = (found: Set<number>): Pieces => {
    const bits = new Uint32Array(Math.ceil(places.size / 32));
    for (const place of found)
      bits[place >> 5] = (bits[place >> 5] as number) | (1 << (place & 31));
    return { bits, size: found.size };
  };
  return { ones: ones.map(asBits), others: others.map(asBits) };
}

function together(one: Pieces, other: Pieces): Pieces {
  const bits = one.bits.map((its, at) => its | (other.bits[at] as number));
  return { bits, size: one.size + other.size - inBoth(one, other) };
}

/** How much of what these have in common is beyond what any two lines may have: nothing, or less, where
 * the one is not the other. */
const beyondChance = (both: number, one: Pieces, other: Pieces): number =>
  both - (ALIKE * (one.size + other.size)) / 2;

function inBoth(one: Pieces, other: Pieces): number {
  let both = 0;
  for (let at = 0; at < one.bits.length; at++)
    both += bitsIn((one.bits[at] as number) & (other.bits[at] as number));
  return both;
}

/** How many of these 32 bits are set: counted by two, then by four, then by eight, and added up. */
function bitsIn(bits: number): number {
  const twos = bits - ((bits >>> 1) & 0x55555555);
  const fours = (twos & 0x33333333) + ((twos >>> 2) & 0x33333333);
  return Math.imul((fours + (fours >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
}
