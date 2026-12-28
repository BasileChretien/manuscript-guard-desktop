// What the engine offers where the person types: the results after `{{`, and the works after `@`. The
// engine says where there is a list, what a choice takes the place of and what it writes there. This reads
// its answer, and finds in the list what was typed.

import { Lines } from "../findings/lines.ts";

/** One that can be chosen. */
export interface Offer {
  /** What the engine calls it. */
  name: string;
  /** What the reader sees there. A step of the analysis prints nothing. */
  shown: string;
  /** What the engine says of it, a line for each thing. */
  about: string;
  /** What is searched in. */
  searched: string;
  /** What is written. */
  text: string;
}

export interface Offers {
  /** What a choice takes the place of. */
  from: number;
  to: number;
  all: readonly Offer[];
  /** Whether these are works, whose keys have no space in them. */
  works: boolean;
}

/** What a work is among the kinds of the protocol: a reference. */
const REFERENCE = 18;

/** The engine's answer for this text, or `null` where it has nothing to offer there. An answer that
 * cannot be read offers nothing: the person types on, and the finding of a wrong name is there. */
export function readOffers(said: unknown, text: string): Offers | null {
  if (!isObject(said) || !Array.isArray(said.items)) return null;
  const read = said.items.map(readOffer);
  const [first] = read;
  if (!first || !read.every((one) => one !== null)) return null;
  const lines = new Lines(text);
  const [from, to] = [lines.offset(first.start), lines.offset(first.end)];
  if (from === null || to === null || from > to) return null;
  const all = read.map(({ offer }) => offer);
  return { from, to, all, works: first.works };
}

/** What one is looked for by. */
type Sought = Pick<Offer, "name" | "shown" | "searched">;

interface Place {
  line: number;
  character: number;
}

function readOffer(
  one: unknown,
): { offer: Offer; start: Place; end: Place; works: boolean } | null {
  if (!isObject(one) || !isObject(one.textEdit) || !isObject(one.textEdit.range)) return null;
  const { label: name, detail: shown, documentation: about, filterText: searched, kind } = one;
  const { newText: text, range } = one.textEdit;
  if (!isText(name) || !isText(shown) || !isText(about) || !isText(searched)) return null;
  const { start, end } = range;
  if (!isText(text) || !isPlace(start) || !isPlace(end)) return null;
  return { offer: { name, shown, about, searched, text }, start, end, works: kind === REFERENCE };
}

/** Those that have every word of what was typed. First the one that is called just that, or whoever knows
 * a name would be given another that begins with it, then the others that begin with it. Neither capitals
 * nor accents matter: a name is found by whoever cannot type it. */
export function sought<One extends Sought>(all: readonly One[], typed: string): One[] {
  const whole = folded(typed);
  const words = whole.split(/\s+/).filter(Boolean);
  const [first] = words;
  if (first === undefined) return [...all];
  const rank = ({ name, shown }: One): number => {
    if (name === typed) return 0;
    if (folded(name) === whole) return 1;
    return [name, shown].some((one) => folded(one).startsWith(first)) ? 2 : 3;
  };
  return all
    .filter((offer) => {
      const searched = folded(offer.searched);
      return words.every((word) => searched.includes(word));
    })
    .map((offer) => ({ offer, rank: rank(offer) }))
    .sort((one, other) => one.rank - other.rank)
    .map(({ offer }) => offer);
}

const folded = (words: string): string =>
  words.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

const isObject = (one: unknown): one is Record<string, unknown> =>
  typeof one === "object" && one !== null && !Array.isArray(one);
const isText = (one: unknown): one is string => typeof one === "string";
const isPlace = (one: unknown): one is Place =>
  isObject(one) && Number.isInteger(one.line) && Number.isInteger(one.character);
