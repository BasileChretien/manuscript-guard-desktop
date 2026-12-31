// "Put a result here" and "Cite a work": what there is to choose, and what a choice does to the text. How
// the text names each is the engine's.

import type { Format } from "../engine/texts.ts";
import type { Span } from "../findings/lines.ts";
import { codesIn } from "./codes.ts";
import { type Here, type Place, paragraphsAt } from "./place.ts";
import { citedInLatex, placeInLatex } from "./place-latex.ts";
import { citedInMarkdown, placeInMarkdown } from "./place-markdown.ts";
import { placeOfResult } from "./place-result.ts";
import type { Result, Usable, Work } from "./usable.ts";

export type What = "result" | "work";

/** What is written, and over which part of the text. */
export interface Change extends Span {
  text: string;
  /** Where the cursor is then. */
  cursor: number;
}

/** What makes the one text of the other, in one piece. No sign that takes two units is cut in half. */
export function changeTo(was: string, now: string): Omit<Change, "cursor"> {
  const most = Math.min(was.length, now.length);
  let from = 0;
  while (from < most && was[from] === now[from]) from += 1;
  if (isHalf(was, from) || isHalf(now, from)) from -= 1;
  let end = 0;
  while (end < most - from && was.at(-1 - end) === now.at(-1 - end)) end += 1;
  if (isHalf(was, was.length - end) || isHalf(now, now.length - end)) end -= 1;
  return { from, to: was.length - end, text: now.slice(from, now.length - end) };
}

/** Whether a sign that takes two units is on both sides of this place. */
const isHalf = (text: string, at: number): boolean =>
  /^[\uD800-\uDBFF][\uDC00-\uDFFF]$/.test(text.slice(Math.max(0, at - 1), at + 1));

/** One that can be chosen. */
export interface Choice {
  of: Result | Work;
  name: string;
  /** What the reader sees there, where that is anything. */
  shown: string;
  /** What is searched in. */
  searched: string;
}

export function choicesOf({ results, works }: Usable, what: What): Choice[] {
  const all = what === "work" ? [...works.values()] : [...results.values()];
  return all.map((of) => ({
    of,
    name: of.name,
    shown: of.shown ?? "",
    searched: [of.name, of.shown, of.title].filter(Boolean).join(" "),
  }));
}

/** What one that is chosen takes the place of. It is the same whichever is chosen, so that the person is
 * shown it before. `usable` says which works there are: one that is cited stays, and the other joins it. */
export function placeFor(here: Here, what: What, format: Format, { works }: Usable): Place {
  const isLatex = format === "latex";
  const { from: start, to: end } = paragraphsAt(here.text, here);
  const read = { text: here.text.slice(start, end), from: here.from - start, to: here.to - start };
  const place =
    what === "result"
      ? placeOfResult(read, format, (isLatex ? citedInLatex : citedInMarkdown)(read.text))
      : (isLatex ? placeInLatex : placeInMarkdown)(read, (name) => works.has(name));
  return {
    ...place,
    ...{ from: start + place.from, to: start + place.to },
    end: Math.max(start + place.end, here.to),
  };
}

export function putting({ from, to, before, after, as, end }: Place, of: Result | Work): Change {
  const text = before + writtenAs(as, of) + after;
  return { from, to, text, cursor: from + text.length + end - to };
}

function writtenAs(as: Place["as"], { kind, name, written }: Result | Work): string {
  if (as === "code") return written;
  // The key of `[@smith2020]`, which has braces of its own where a mark is in it. LaTeX has none.
  if (as === "braced" || kind !== "work" || !written.startsWith("[")) return name;
  return written.slice(as === "inText" ? 1 : 2, -1);
}

/** What stands beside the cursor, or is selected, as the reader would see it. */
export interface Around {
  before: string;
  over: string;
  after: string;
}

/** How many letters are shown of each. */
const BESIDE = 40;

/** The line the cursor is in, for the person to see where that is. `usable` says what its codes stand
 * for. */
export function around({ text, from, to }: Here, usable: Usable | null): Around {
  const start = text.lastIndexOf("\n", from - 1) + 1;
  const next = text.indexOf("\n", to);
  const read = (one: number, other: number) => shown(text.slice(one, other), usable);
  return {
    before: endOf(read(start, from)),
    over: startOf(read(from, to)),
    after: startOf(read(to, next < 0 ? text.length : next)),
  };
}

const WORDS = new Intl.Segmenter(undefined, { granularity: "word" });

/** The word that would be cut in two at this place. The end of a number would read as another number. */
function wordAt(words: string, place: number): Span | null {
  const word = WORDS.segment(words).containing(place);
  if (!word || word.index === place) return null;
  return { from: word.index, to: word.index + word.segment.length };
}

function startOf(words: string): string {
  const letters = [...words];
  if (letters.length <= BESIDE) return words;
  const end = letters.slice(0, BESIDE).join("").length;
  return `${words.slice(0, wordAt(words, end)?.from || end)}…`;
}

function endOf(words: string): string {
  const letters = [...words];
  if (letters.length <= BESIDE) return words;
  const start = words.length - letters.slice(-BESIDE).join("").length;
  const next = wordAt(words, start)?.to ?? start;
  return `…${words.slice(next < words.length ? next : start)}`;
}

/** These words, with a value where a code stands. */
function shown(words: string, usable: Usable | null): string {
  const codes = usable ? codesIn(words, usable) : [];
  const read = codes.reduceRight(
    (all, { from, to, shows }) => all.slice(0, from) + shows + all.slice(to),
    words,
  );
  return read.replaceAll("\n", " ");
}
