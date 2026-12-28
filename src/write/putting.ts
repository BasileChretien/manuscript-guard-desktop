// "Put a result here" and "Cite a work": what there is to choose, and what a choice does to the text. How
// the text names each is the engine's.

import type { Format } from "../engine/texts.ts";
import type { Span } from "../findings/lines.ts";
import { codesIn, hasCitation } from "./codes.ts";
import type { Offers } from "./offers.ts";
import type { Result, Usable, Work } from "./usable.ts";

export type What = "result" | "work";

/** The text on the screen, and what is selected in it: nothing, where only the cursor is. */
export interface Here extends Span {
  text: string;
}

/** What is written, and over which part of the text. */
export interface Change extends Span {
  text: string;
}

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

/** What names this one at the cursor, or in the place of what is selected. `offers` is what the engine
 * offers at that cursor. */
export function putting(
  here: Here,
  of: Result | Work,
  format: Format,
  offers: Offers | null,
): Change {
  const { from, to } = here;
  const place = offers?.works === (of.kind === "work") ? offers : null;
  if (of.kind !== "work") return named(place, of) ?? { from, to, text: of.written };
  const alone = { from, to, text: of.written };
  const isWhole = place?.all.some(({ text }) => text === here.text.slice(place.from, place.to));
  if (format === "latex") return place ? inLatex(here.text, place, of, isWhole === true) : alone;
  // Half a key is what the person is looking for. A whole one is a work that stays.
  if (place && !isWhole) return named(place, of) ?? alone;
  const behind = place ? { from: place.to, to: place.to } : { from, to };
  return inBrackets(here.text, behind, of) ?? { ...behind, text: of.written };
}

/** As the engine writes it at the place it offers it for. */
function named(place: Offers | null, { name }: Result | Work): Change | null {
  const one = place?.all.find((offer) => offer.name === name);
  return place && one ? { from: place.from, to: place.to, text: one.text } : null;
}

/** Among the keys of a citation in LaTeX, which have commas between them. */
function inLatex(text: string, place: Offers, work: Work, isWhole: boolean): Change {
  const change = named(place, work) ?? { from: place.from, to: place.to, text: work.name };
  if (isWhole) return { from: place.to, to: place.to, text: `,${change.text}` };
  const isBefore = /^\s*[^\s,}]/.test(text.slice(place.to));
  return isBefore ? { ...change, text: `${change.text},` } : change;
}

/** What stands in brackets, in one paragraph. With an address after it, it is a link. */
const BRACKETS = /(?<![\\^])\[(?:[^[\]\n]|\n(?![ \t]*\n))*\](?![[({:])/g;

/** Among the works of a citation in Markdown, which have semicolons between them, or `null` where the
 * cursor is in none. */
function inBrackets(text: string, { from, to }: Span, { written }: Work): Change | null {
  const group = [...text.matchAll(BRACKETS)]
    .map(({ index, 0: all }) => ({ from: index + 1, to: index + all.length - 1 }))
    .find((one) => one.from <= from && to <= one.to);
  if (!group || !hasCitation(text.slice(group.from, group.to))) return null;
  const work = written.slice(1, -1);
  if (from < to) return { from, to, text: work };
  // The one the cursor is at, with its page and what stands before it.
  const start = Math.max(group.from, text.lastIndexOf(";", from - 1) + 1);
  const next = text.indexOf(";", from);
  const end = next < 0 ? group.to : Math.min(next, group.to);
  if (text.slice(start, from).trim()) {
    const at = start + text.slice(start, end).trimEnd().length;
    return { from: at, to: at, text: `; ${work}` };
  }
  const before = start === from && start > group.from ? " " : "";
  const after = text.slice(from, end).trim() ? "; " : "";
  return { from, to, text: `${before}${work}${after}` };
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
