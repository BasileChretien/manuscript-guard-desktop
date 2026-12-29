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
/** Stands in a text for the number of a table, a figure or a section, which is counted as the paper is
 * built: a sign of no writing, as the engine has it. */
export const POINTER = "\ue000";
/** What a reference can print too before its number, as the engine has them (`gates/revision.py`). */
const NAMES =
  "[Tt]ables?|[Ff]igures?|[Ff]igs?\\.|[Ss]ections?|[Ss]ecs?\\.|[Ee]quations?|[Ee]qs?\\.|" +
  "[Aa]ppendix|[Aa]ppendices|[Cc]hapters?|[Ll]istings?|[Aa]lgorithms?";
/** A number, in brackets or not, with that name before it and a letter behind it: "Fig. 2a", "(4)". */
const NUMBERED = new RegExp(
  `(?:(?<![\\w.])(?<name>${NAMES}) )?(?<opened>\\()?(?<![\\w.])` +
    "[A-Z]?\\d+(?:[.:]\\d+)*(?<letter>[A-Za-z]?)(?!\\w)(?<closed>\\))?",
  "g",
);

/** A text as it is printed, a unit at a time, each with its place in what is written. */
interface Printed {
  signs: string;
  places: readonly Span[];
}

/** Every place where the text has these words, in its order. `codesOf` gives the codes that the text has,
 * and `inWords` those of the words, where they are written otherwise. */
export function wordsIn(
  text: string,
  words: string,
  codesOf: (one: string) => readonly Shown[],
  inWords = codesOf,
): Span[] {
  const asked = printed(words, inWords(words)).signs.trim();
  if (asked === "") return [];
  const { signs, places } = printed(text, codesOf(text));
  return [...signs.matchAll(asRead(asked))].flatMap(({ 0: read, index }) => {
    const [first, last] = [places[index], places[index + read.length - 1]];
    return first && last ? [{ from: first.from, to: last.to }] : [];
  });
}

/** These signs, where a number of theirs can be one that is not in the text yet. */
function asRead(asked: string): RegExp {
  const parts: string[] = [];
  let end = 0;
  for (const { 0: all, index, groups = {} } of asked.matchAll(NUMBERED)) {
    parts.push(
      plain(asked.slice(end, index)),
      `(?:${[all, ...forms(groups)].map(plain).join("|")})`,
      // The letter of a part goes with its reference: "2a" is not the first signs of part b.
      groups.letter ? `(?<!${POINTER}(?=[A-Za-z]))` : "",
    );
    end = index + all.length;
  }
  return new RegExp(parts.join("") + plain(asked.slice(end)), "g");
}

const plain = (signs: string) => signs.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");

/** What a reference can stand for, with what is typed round it. */
function forms({ name, opened = "", letter = "", closed = "" }: Partial<Record<string, string>>) {
  const numbers = [POINTER, POINTER + letter];
  const all = numbers.map((one) => opened + one + closed);
  // One to an equation prints the brackets itself.
  if (opened && closed) all.push(...numbers);
  return name ? [...all, ...all.map((one) => `${name} ${one}`)] : all;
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
