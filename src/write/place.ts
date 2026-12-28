// What a result or a work that is chosen takes the place of: the name the cursor or the selection is in, a
// number, or nothing. It is read from the text itself, and always whole: half a name or half a number that
// stayed would be another one.

import type { Format } from "../engine/texts.ts";
import type { Span } from "../findings/lines.ts";

/** The text on the screen, and what is selected in it: nothing, where only the cursor is. */
export interface Here extends Span {
  text: string;
}

/** What is written over, and how the one that is chosen is written there. */
export interface Place extends Span {
  /** What keeps it apart from what stands before it and after it. */
  before: string;
  after: string;
  /** Its whole code, as the engine writes it; a citation in the sentence, `@smith2020`; its name there,
   * in braces of its own where it needs them; or its name in braces that are there. */
  as: "code" | "inText" | "name" | "braced";
  /** Where the person goes on: behind the code it is in, and never before where they were. */
  end: number;
}

/** A part of the text of which a choice leaves nothing or all, but for what is in its `inner` parts. */
export interface Whole extends Span {
  inner: readonly Span[];
}

export const span = (from: number, to = from): Span => ({ from, to });

export const placed = ({ from, to }: Span, as: Place["as"], before = "", after = ""): Place => ({
  from,
  to,
  before,
  after,
  as,
  end: to,
});

/** Whether this place is between its ends, and at neither. */
export const isInside = ({ from, to }: Span, at: number): boolean => from < at && at < to;

export const holds = (outer: Span, inner: Span): boolean =>
  outer.from <= inner.from && inner.to <= outer.to;

/** With all of each part that one of its ends would cut in two. */
export function widened({ from, to }: Span, parts: readonly Span[]): Span {
  const cut = parts.find(
    (one) => (isInside(one, from) || isInside(one, to)) && !(from <= one.from && one.to <= to),
  );
  if (!cut) return span(from, to);
  return widened(span(Math.min(from, cut.from), Math.max(to, cut.to)), parts);
}

/** The paragraphs that this is in. No code goes past an empty line, so nothing else has to be read. */
export function paragraphsAt(text: string, { from, to }: Span): Span {
  const lineOf = (at: number) => (at > 0 ? text.lastIndexOf("\n", at - 1) + 1 : 0);
  let start = lineOf(from);
  while (start > 0 && text.slice(lineOf(start - 1), start).trim() !== "") start = lineOf(start - 1);
  const empty = /\n[ \t]*\n/g;
  empty.lastIndex = to;
  return span(start, empty.exec(text)?.index ?? text.length);
}

/** The code of a result, and the name in it. */
export interface Binding extends Span {
  name: Span;
}

const BINDING = {
  markdown: /(\{\{\s*)([^{}\n]*?)\s*\}\}/g,
  // A stop with no more of a name after it is the sentence's: `\footnote{They were \mg{results.a.}`.
  latex: /(\\mg\s*(?:\[[^\]\n]*\]\s*)?\{\s*)((?:[^\s{}]*[^\s{}.,;:])?)\s*\}/g,
};

export function bindingsIn(text: string, format: Format): Binding[] {
  return [...text.matchAll(BINDING[format])].map((one) => {
    const [all, opens = "", name = ""] = one;
    const from = one.index + opens.length;
    return { from: one.index, to: one.index + all.length, name: span(from, from + name.length) };
  });
}

/** A number with its sign, the marks between its digits and its power, as either format has it. Japanese
 * and Chinese have it right behind a word. A dash behind a name or another number is no sign. A comma
 * behind decimals is between two numbers, `63.4,70.2`, but not behind the thousands of `1.234,56`. */
const NUMBER =
  /(?<!\p{N})(?:(?<![\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{N}\])}%.–-])[-−])?(?:(?<![\p{L}\p{N}])\.)?\p{Nd}+(?:(?:[.·．\u00a0\u2009\u202f]|(?<!(?<!\p{L})[.．](?:\p{Nd}{1,2}|\p{Nd}{4,}|\p{Nd}+(?=[,，]\p{Nd}+[.．]\p{Nd})))[,，]|\\,|\{,\})\p{Nd}+)*(?:[eE][-+−]?\p{Nd}+)?/gu;

/** The numbers of a text, but for those in these parts: the digits of a name are no number, nor is what
 * stands behind them a part of one. */
export function numbersIn(text: string, parts: readonly Span[]): Span[] {
  const inOrder = [...parts].sort((one, other) => one.from - other.from);
  let end = 0;
  const between = inOrder.map(({ from, to }) => {
    const start = Math.max(from, end);
    const words = text.slice(end, start) + "x".repeat(Math.max(to - start, 0));
    end = Math.max(end, to);
    return words;
  });
  const read = between.join("") + text.slice(end);
  return [...read.matchAll(NUMBER)].map(({ index, 0: all }) => span(index, index + all.length));
}
