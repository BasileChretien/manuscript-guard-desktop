// Where a text names a result or cites a work, of those the engine lists, and what is shown there. What is
// not in its list stays as it is written: what is wrong with it is a finding.

import type { Span } from "../findings/lines.ts";
import type { Result, Usable, Work } from "./usable.ts";

/** A result or a work, at a place of the text. */
export interface Code extends Span {
  of: Result | Work;
  /** What is shown there. */
  shows: string;
  /** Whether more of a name could be typed at its end: a citation key has nothing that closes it. */
  open: boolean;
}

/** `{{results.age.mean}}`, spaced or not. */
const BINDING = /\{\{\s*([a-z][a-z0-9_.]*)\s*\}\}/g;
/** A citation key after its `@`, in braces or plain, as pandoc reads one: not in a word, such as an
 * e-mail address, nor after a full stop that is no ellipsis. */
const CITED =
  /(?<![\p{L}\p{N}`\\])(?<!(?<!\.)(?:\.{3})*\.{1,2})@(?:\{((?:[^\s{}]|\{[^\s{}]*\})+)\}|([A-Za-z][\p{L}\p{N}_:.#$%&+?<>~/-]*))/gu;
/** What ends a sentence, and is no part of a plain key before it. */
const ENDS = /[.,;:]+$/;

/** The results and the works this text names, by where they stand. */
export function codesIn(text: string, { results, works }: Usable): Code[] {
  const bound = [...text.matchAll(BINDING)].flatMap((one) => {
    const of = results.get(one[1] ?? "");
    const shows = of ? shownFor(of) : null;
    if (!of || shows === null) return [];
    return [{ from: one.index, to: one.index + one[0].length, of, shows, open: false }];
  });
  const cited = [...text.matchAll(CITED)].flatMap((one) => {
    const [whole, braced, plain = ""] = one;
    const key = braced ?? plain.replace(ENDS, "");
    const of = works.get(key);
    if (!of) return [];
    const length = braced === undefined ? key.length + 1 : whole.length;
    const open = braced === undefined;
    return [{ from: one.index, to: one.index + length, of, shows: of.shown, open }];
  });
  return [...bound, ...cited].sort((one, other) => one.from - other.from);
}

/** Whether any work is cited in these words, listed or not. */
export const hasCitation = (words: string): boolean => words.search(CITED) >= 0;

/** What can begin a comment, and what a backslash makes a plain letter. */
const OPENS = /\\[\s\S]|<!--(?!-?>)/g;
/** Where one ends too early for pandoc, which then prints all of it. */
const ENDS_EARLY = /--(?:[ \t\n\f\r]+|!)>/;

/** The comments of a text, as the engine and pandoc read them: each to the first `-->`, past empty lines
 * too. `isCode` says where a listing is, in which none begins. */
export function commentsIn(text: string, isCode: (at: number) => boolean): Span[] {
  const found: Span[] = [];
  let end = 0;
  for (const { 0: opens, index: from } of text.matchAll(OPENS)) {
    if (from < end || opens !== "<!--" || isCode(from)) continue;
    const close = text.indexOf("-->", from + opens.length);
    if (close < 0) break;
    if (ENDS_EARLY.test(text.slice(from + opens.length, close))) continue;
    end = close + "-->".length;
    found.push({ from, to: end });
  }
  return found;
}

/** What stands for a result in the text, or `null` where nothing can: a table with neither a number yet
 * nor a title. */
function shownFor({ kind, name, shown, title }: Result): string | null {
  // It prints nothing. Shown as nothing, it could be deleted by somebody who never saw it.
  if (kind === "step") return name;
  if (kind === "table" || kind === "figure")
    return [shown, title].filter(Boolean).join(": ") || null;
  return shown || null;
}
