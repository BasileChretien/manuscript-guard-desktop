// The letter of a journal, divided into the points of its reviewers. The engine divides it, and the
// person puts that right here: they join, split, rename and leave out. Each of these gives another
// division of the same letter: the texts of its pieces, one after the other, are always the whole of it.
// Whether a name is one that a round can take is the engine's to say, when the points are put in it.

import { every } from "../build/told.ts";
import { isObject, isText } from "../findings/findings.ts";

const SCHEMA = "manuscript-guard/letter/1";

/** What could be otherwise, in the engine's words. */
export interface Doubt {
  code: string;
  says: string;
}

export interface Name {
  reviewer: string;
  id: string;
}

/** What a point is known by. */
type Known = Name & {
  /** The number that the reviewer wrote, at the start of the text. It is no part of the comment. */
  label: string;
};

export type PointOf = Known & {
  kind: "point";
  text: string;
  doubts: Doubt[];
};

export type LeftOutOf = {
  kind: "left-out";
  text: string;
  doubts: Doubt[];
  /** Why it is no point, in the engine's words, or `null` where the person left it out. */
  says: string | null;
  /** The point it was, where the person left it out, and what was not sure of that. The engine reads
   * nothing of this. */
  was?: Known & { doubts: Doubt[] };
};

export type Piece = PointOf | LeftOutOf;

/** It has the shape that the engine gives, and takes again. */
export interface Division {
  schema: string;
  pieces: Piece[];
  /** What is not sure of the letter as a whole. */
  doubts: Doubt[];
  /** What the letter hides from its reader, in the engine's words. */
  screened: { said: string[] };
}

/** The division as the engine gave it, or as it was kept, or `null` where it cannot be read. */
export function readDivision(json: unknown): Division | null {
  if (!isObject(json) || json.schema !== SCHEMA || !isObject(json.screened)) return null;
  const { said } = json.screened;
  const pieces = every(json.pieces, readPiece);
  const doubts = every(json.doubts, readDoubt);
  if (!pieces || !doubts || !Array.isArray(said) || !said.every(isText)) return null;
  return { schema: SCHEMA, pieces, doubts, screened: { said } };
}

function readPiece(json: unknown): Piece | null {
  if (!isObject(json) || !isText(json.text)) return null;
  const { kind, text } = json;
  const says = json.says ?? null;
  const doubts = every(json.doubts, readDoubt);
  if (!doubts) return null;
  if (kind === "left-out") {
    const was = readWas(json.was);
    return says === null || isText(says) ? { kind, text, doubts, says, ...(was && { was }) } : null;
  }
  const known = readKnown(json);
  return kind === "point" && known ? { kind, text, doubts, ...known } : null;
}

function readKnown(json: unknown): Known | null {
  if (!isObject(json)) return null;
  const { reviewer, id, label } = json;
  return isPlain(reviewer) && isPlain(id) && isPlain(label) ? { reviewer, id, label } : null;
}

/** One that was kept before its doubts were has none here. */
function readWas(json: unknown): LeftOutOf["was"] | null {
  const known = readKnown(json);
  return known && { ...known, doubts: (isObject(json) && every(json.doubts, readDoubt)) || [] };
}

/** Most points of a letter without numbers have no label, and a name can be empty as it is typed. */
const isPlain = (one: unknown): one is string => typeof one === "string";

function readDoubt(json: unknown): Doubt | null {
  if (!isObject(json) || !isText(json.code) || !isText(json.says)) return null;
  return { code: json.code, says: json.says };
}

/** The letter. */
export const whole = ({ pieces }: Division): string => pieces.map(({ text }) => text).join("");

const isPoint = (piece: Piece | undefined): piece is PointOf => piece?.kind === "point";

/** The point that the one at `at` can be joined with, which can be another reviewer's. */
export function nextPoint({ pieces }: Division, at: number): PointOf | null {
  return isPoint(pieces[at]) ? (pieces.slice(at + 1).find(isPoint) ?? null) : null;
}

/** The point at `at` with the next one, and all that is between them. */
export function join(division: Division, at: number): Division {
  const { pieces } = division;
  const [one, next] = [pieces[at], nextPoint(division, at)];
  if (!isPoint(one) || !next) return division;
  const end = pieces.indexOf(next) + 1;
  return become(division, at, end, { ...one, ...together(pieces.slice(at, end)) });
}

/** What was left out at `at` is added to the point above it. */
export function takeIn(division: Division, at: number): Division {
  const { pieces } = division;
  const above = pieces[at - 1];
  if (above?.kind !== "point" || pieces[at]?.kind !== "left-out") return division;
  return become(division, at - 1, at + 1, { ...above, ...together(pieces.slice(at - 1, at + 1)) });
}

/** What is not sure of one of them is not sure of them together: whether it is settled is the person's to
 * say (`settle`). */
const together = (pieces: readonly Piece[]) => ({
  text: pieces.map(({ text }) => text).join(""),
  doubts: unsureOf(...pieces),
});

/** What is not sure of these in a point, each thing once. One that was left out asks for no look, and what
 * was not sure of it comes back with its words. */
function unsureOf(...pieces: readonly Piece[]): Doubt[] {
  const doubts = pieces.flatMap((piece) => {
    return (piece.kind === "left-out" && piece.was ? piece.was : piece).doubts;
  });
  return [...new Map(doubts.map((doubt) => [doubt.code, doubt])).values()];
}

/** The point at `at` as two, the second of which begins here in its text. What was not sure of it can be
 * so of each of them, and both keep it. */
export function split(division: Division, at: number, offset: number): Division {
  const one = division.pieces[at];
  if (one?.kind !== "point") return division;
  const begins = Math.max(offset, 0);
  const [text, rest] = [one.text.slice(0, begins), one.text.slice(begins)];
  if (!hasWords(text, one.label) || rest.trim() === "") return division;
  const second = { ...one, text: rest, label: "", id: free(division, one) };
  return become(division, at, at + 1, { ...one, text }, second);
}

/** Whether there are words in it beside the reviewer's number. */
const hasWords = (text: string, label: string): boolean =>
  text.trimStart().slice(label.trim().length).trim() !== "";

/** Where in its text a second point could begin: at each of its sentences but the first. */
export function startsIn(piece: Piece): { offset: number; words: string }[] {
  if (piece.kind !== "point") return [];
  return [...SENTENCES.segment(piece.text)]
    .filter(({ index, segment }) => {
      return segment.trim() !== "" && hasWords(piece.text.slice(0, index), piece.label);
    })
    .map(({ index, segment }) => ({ offset: index, words: segment.trim() }));
}

/** A letter can be in any language, and does not say which. */
const SENTENCES = new Intl.Segmenter(undefined, { granularity: "sentence" });

export function leaveOut(division: Division, at: number): Division {
  const one = division.pieces[at];
  if (one?.kind !== "point") return division;
  const { text, reviewer, id, label, doubts } = one;
  const was = { reviewer, id, label, doubts };
  return become(division, at, at + 1, { kind: "left-out", text, doubts: [], says: null, was });
}

/** What was left out at `at` as a point: the one it was, or a new one. */
export function makePoint(division: Division, at: number): Division {
  const one = division.pieces[at];
  if (one?.kind !== "left-out") return division;
  const { text, was } = one;
  const known = was
    ? { ...was, id: isTaken(division, was) ? free(division, was) : was.id }
    : newAt(division, at);
  return become(division, at, at + 1, { kind: "point", text, ...known, doubts: unsureOf(one) });
}

/** By the reviewer of the point nearest above it, or else below. */
function newAt(division: Division, at: number): Known {
  const { pieces } = division;
  const near = pieces.slice(0, at).findLast(isPoint) ?? pieces.slice(at).find(isPoint);
  return near
    ? { reviewer: near.reviewer, id: free(division, near), label: "" }
    : { reviewer: "reviewer-1", id: "1.1", label: "" };
}

/** A name after this one's that no point of the reviewer has: 1.2b after 1.2. */
function free(division: Division, { reviewer, id }: Name): string {
  const letters = [..."bcdefghijklmnopqrstuvwxyz"].map((letter) => `${id}${letter}`);
  const name = letters.find((one) => !isTaken(division, { reviewer, id: one }));
  return name ?? free(division, { reviewer, id: `${id}z` });
}

const isTaken = ({ pieces }: Division, { reviewer, id }: Name): boolean =>
  pieces.some((one) => one.kind === "point" && one.reviewer === reviewer && one.id === id);

export function rename(division: Division, at: number, { reviewer, id }: Name): Division {
  const one = division.pieces[at];
  if (one?.kind !== "point") return division;
  const name = { reviewer: reviewer.trim(), id: id.trim() };
  return become(division, at, at + 1, { ...one, ...name });
}

/** The person has looked at it, and it is right. */
export function settle(division: Division, at: number): Division {
  const one = division.pieces[at];
  return one ? become(division, at, at + 1, { ...one, doubts: [] }) : division;
}

/** The division with these pieces in the place of those from `from` up to `to`. */
const become = (division: Division, from: number, to: number, ...pieces: Piece[]): Division => ({
  ...division,
  pieces: division.pieces.toSpliced(from, to - from, ...pieces),
});
