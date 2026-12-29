// Where words that are read somewhere else stand in a text. They were read as they are printed, and the
// text has codes, signs that make letters strong or slanted, and line ends of its own. This leads a person
// to them and says nothing of whether they are right: whether a paper has the words that an answer claims
// is the engine's to say.

import type { Span } from "../findings/lines.ts";

/** A code of the text, and what the reader sees there. */
export interface Shown extends Span {
  shows: string;
}

/** A letter with what stands on it, as one. */
const LETTERS = /\P{M}\p{M}*|\p{M}+/gu;
/** What Markdown writes and does not print. Left out of both, a sign that is printed is no hindrance. */
const UNPRINTED = /^[*_^~`\\]$/;
const ALIKE: readonly (readonly [RegExp, string])[] = [
  [/^\s$/, " "],
  [/^[‘’‚‛′]$/, "'"],
  [/^[“”„‟″«»]$/, '"'],
  [/^[‐‑‒–—―−]$/, "-"],
];
/** Of these, several one after the other are as one. */
const RUNS = " -";

/** A text as it is printed, a unit at a time, each with its place in what is written. */
interface Printed {
  signs: string;
  places: readonly Span[];
}

/** Every place where the text has these words, in its order. `codesOf` gives the codes that a text has. */
export function wordsIn(
  text: string,
  words: string,
  codesOf: (one: string) => readonly Shown[],
): Span[] {
  const asked = printed(words, codesOf(words)).signs.trim();
  if (asked === "") return [];
  const { signs, places } = printed(text, codesOf(text));
  const found: Span[] = [];
  for (let at = signs.indexOf(asked); at >= 0; at = signs.indexOf(asked, at + asked.length)) {
    const [first, last] = [places[at], places[at + asked.length - 1]];
    if (first && last) found.push({ from: first.from, to: last.to });
  }
  return found;
}

function printed(text: string, codes: readonly Shown[]): Printed {
  const signs: string[] = [];
  const places: Span[] = [];
  const add = (sign: string, place: Span) => {
    if (RUNS.includes(sign) && signs.at(-1) === sign) return;
    signs.push(sign);
    places.push(place);
  };
  const write = (from: number, to: number) => {
    for (const { 0: letter, index } of text.slice(from, to).matchAll(LETTERS)) {
      const place = { from: from + index, to: from + index + letter.length };
      for (const sign of signsOf(letter)) add(sign, place);
    }
  };
  let end = 0;
  for (const { from, to, shows } of codes) {
    write(end, from);
    for (const [letter] of shows.matchAll(LETTERS)) {
      for (const sign of signsOf(letter)) add(sign, { from, to });
    }
    end = to;
  }
  write(end, text.length);
  return { signs: signs.join(""), places };
}

/** What stands for a letter where two texts are held to each other: a raised 2 is a 2. */
function signsOf(letter: string): string[] {
  if (UNPRINTED.test(letter)) return [];
  const alike = ALIKE.find(([one]) => one.test(letter));
  // A unit at a time, as a text is searched.
  return (alike?.[1] ?? letter.normalize("NFKC")).split("");
}
