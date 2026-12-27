// Two versions of one text, side by side, for a person to choose from: what is in both, and each place
// where they differ, with the whole lines around it. Every choice gives a text that can be saved.

import { differences } from "./differences.ts";

export type Side = "mine" | "theirs";

/** A piece of a version, and whether only this one has it. */
export interface Piece {
  text: string;
  own: boolean;
}

/** A place where the versions differ. A side that has nothing there has no piece. */
export interface Apart {
  /** The line it begins at in mine, from 1. */
  line: number;
  mine: Piece[];
  theirs: Piece[];
}

/** A text as what stands in both versions and what does not, one after the other. */
export type Stretch = string | Apart;

interface Place {
  from: number;
  to: number;
  pieces: { from: number; to: number; insert: string }[];
}

export function compared(mine: string, theirs: string): Stretch[] {
  const stretches: Stretch[] = [];
  let at = 0;
  let line = 1;
  const pass = (to: number) => {
    line += linesIn(mine.slice(at, to));
    at = to;
  };
  for (const place of placesOf(mine, theirs)) {
    if (place.from > at) stretches.push(mine.slice(at, place.from));
    pass(place.from);
    stretches.push({ line, ...sidesOf(mine, place) });
    pass(place.to);
  }
  if (at < mine.length) stretches.push(mine.slice(at));
  return stretches;
}

export const apartIn = (stretches: readonly Stretch[]): Apart[] =>
  stretches.filter((one) => typeof one !== "string");

/** The text with this side at each place, in their order. */
export function chosen(stretches: readonly Stretch[], sides: readonly Side[]): string {
  let next = 0;
  return stretches
    .map((one) => {
      if (typeof one === "string") return one;
      const side = sides[next++];
      if (side === undefined) throw new Error("a place has no side");
      return textOf(one[side]);
    })
    .join("");
}

export const textOf = (pieces: readonly Piece[]): string => pieces.map(({ text }) => text).join("");

const linesIn = (text: string): number => text.split("\n").length - 1;

/** What differs, with the lines it is in. What shares a line is one place. */
function placesOf(mine: string, theirs: string): Place[] {
  const places: Place[] = [];
  for (const piece of differences(mine, theirs)) {
    const { from, to } = linesAround(mine, piece);
    const last = places.at(-1);
    // Two that only touch are two, so that a word of mine is not given up for a paragraph of theirs
    // after it. Where whole lines went and others came in their place, it is one.
    if (last && (from < last.to || (from === last.to && from === to && isGone(last)))) {
      last.to = Math.max(last.to, to);
      last.pieces.push(piece);
    } else places.push({ from, to, pieces: [piece] });
  }
  return places;
}

/** Whether these lines are not in the other version at all. */
const isGone = ({ from, to, pieces: [first, second] }: Place): boolean =>
  second === undefined && first?.from === from && first.to === to && first.insert === "";

function linesAround(text: string, { from, to, insert }: Place["pieces"][number]) {
  const begins = (at: number) => at === 0 || text[at - 1] === "\n";
  const start = begins(from) ? from : text.lastIndexOf("\n", from - 1) + 1;
  // Whole lines that came or went have no other line in them.
  const whole = begins(from) && (insert === "" || insert.endsWith("\n"));
  if (whole && begins(to)) return { from: start, to };
  const end = text.indexOf("\n", to > from && begins(to) ? to - 1 : to);
  return { from: start, to: end < 0 ? text.length : end + 1 };
}

function sidesOf(text: string, { from, to, pieces }: Place): Pick<Apart, Side> {
  const mine: Piece[] = [];
  const theirs: Piece[] = [];
  let at = from;
  const both = (end: number) => {
    const same = { text: text.slice(at, end), own: false };
    mine.push(same);
    theirs.push(same);
  };
  for (const piece of pieces) {
    both(piece.from);
    mine.push({ text: text.slice(piece.from, piece.to), own: true });
    theirs.push({ text: piece.insert, own: true });
    at = piece.to;
  }
  both(to);
  const said = (side: Piece[]) => side.filter((one) => one.text !== "");
  return { mine: said(mine), theirs: said(theirs) };
}
