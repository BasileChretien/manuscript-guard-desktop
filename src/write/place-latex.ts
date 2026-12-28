// Where LaTeX cites, and what a work that is chosen takes the place of there.

import type { Span } from "../findings/lines.ts";
import {
  bindingsIn,
  type Here,
  holds,
  isInside,
  numbersIn,
  type Place,
  placed,
  span,
  type Whole,
  widened,
} from "./place.ts";

/** A command that cites, its pages in brackets and the keys in its braces, over one line or more. */
const CITATION =
  /(\\[A-Za-z]*[cC]ite[A-Za-z]*\*?\s*)((?:\[[^\]]*\]\s*){0,2})\{((?:[^{}\n]|\n(?![ \t]*\n))*)\}/g;

interface Citation extends Whole {
  keys: Span;
}

function citationsIn(text: string): Citation[] {
  return [...text.matchAll(CITATION)].flatMap((one) => {
    const [all, command = "", pages = "", listed = ""] = one;
    const from = one.index + command.length;
    const keys = span(from + pages.length + 1, from + pages.length + 1 + listed.length);
    if (!isClosed(text, keys)) return [];
    const inner = [...pages.matchAll(/\[([^\]]*)\]/g)].map(({ index, 1: page = "" }) =>
      span(from + index + 1, from + index + 1 + page.length),
    );
    return [{ from: one.index, to: one.index + all.length, keys, inner }];
  });
}

/** Whether the brace after these keys is theirs. In `\footnote{See \citet{ev.}` it is that of the note:
 * the paragraph has one too few, and what stands there is no list of keys. */
function isClosed(text: string, keys: Span): boolean {
  const listed = uncommented(text.slice(keys.from, keys.to));
  const isList = listed.split(",").every((one) => /^\s*(?:\S*[^\s.;:!?])?\s*$/.test(one));
  if (isList) return true;
  const start = text.lastIndexOf("\n\n", keys.from) + 1;
  const end = text.indexOf("\n\n", keys.to);
  const paragraph = text.slice(start, end < 0 ? text.length : end).replace(/\\[{}]/g, "");
  return paragraph.split("{").length <= paragraph.split("}").length;
}

const COMMENT = /%[^\n]*\n?/g;
/** With spaces where a comment is. */
const uncommented = (words: string): string =>
  words.replace(COMMENT, (all) => " ".repeat(all.length));

const commentsIn = (text: string, { from, to }: Span): Span[] =>
  [...text.slice(from, to).matchAll(COMMENT)].map(({ index, 0: all }) =>
    span(from + index, from + index + all.length),
  );

/** The citations of a text. */
export const citedInLatex = (text: string): Whole[] => citationsIn(text);

/** `isKnown` says whether a work has this name. */
export function placeInLatex(here: Here, isKnown: (name: string) => boolean): Place {
  const { text, from, to } = here;
  const citations = citationsIn(text);
  const bindings = bindingsIn(text, "latex");
  const parts = [...bindings, ...numbersIn(text, [...bindings, ...citations])];
  if (from < to) {
    const citation = citations.find(({ keys }) => holds(keys, here));
    if (citation) return instead(text, here, citation.keys);
    return placed(widened(here, [...parts, ...citations]), "code");
  }
  const citation = citations.find((one) => one.from <= from && from <= one.to);
  if (citation) {
    const { keys } = citation;
    // From the command or its pages it goes behind the keys that are there.
    const at = from === citation.from ? keys.from : from < keys.from ? keys.to : from;
    return among(text, Math.min(at, keys.to), keys, isKnown);
  }
  return (
    begunAt(text, from, isKnown) ??
    placed(span(parts.find((one) => isInside(one, from))?.to ?? from), "code")
  );
}

/** The words of this part, by where they stand. */
const wordsIn = (text: string, { from, to }: Span): Span[] =>
  [...uncommented(text.slice(from, to)).matchAll(/[^\s,]+/g)].map(({ index, 0: word }) =>
    span(from + index, from + index + word.length),
  );

/** Among the keys of a citation, which have commas between them. */
function among(text: string, at: number, keys: Span, isKnown: (name: string) => boolean): Place {
  const listed = uncommented(text.slice(keys.from, keys.to));
  const next = listed.indexOf(",", at - keys.from);
  const part = span(
    keys.from + listed.lastIndexOf(",", at - keys.from - 1) + 1,
    next < 0 ? keys.to : keys.from + next,
  );
  const words = wordsIn(text, part);
  const isNamed = ({ from, to }: Span) => isKnown(text.slice(from, to));
  const before = words.filter((one) => one.from < at || (one.from === at && !isNamed(one)));
  const last = before.at(-1);
  if (!last) {
    const comment = commentsIn(text, keys).find((one) => isInside(one, at));
    return placed(span(comment?.to ?? at), "name", "", words.length > 0 ? "," : "");
  }
  const after = words.length > before.length ? "," : "";
  if (isNamed(last) || last.to < at) return placed(span(last.to), "name", ",", after);
  // All that was typed to look for it.
  const typed = before.slice(before.findLastIndex(isNamed) + 1);
  return placed(
    span(typed[0]?.from ?? last.from, last.to),
    "name",
    typed.length < before.length ? "," : "",
    after,
  );
}

/** In the place of some of the keys. */
function instead(text: string, here: Here, keys: Span): Place {
  const over = widened(here, [...wordsIn(text, keys), ...commentsIn(text, keys)]);
  const before = uncommented(text.slice(keys.from, over.from)).trimEnd();
  const after = uncommented(text.slice(over.to, keys.to)).trimStart();
  return placed(over, "name", /[^,]$/.test(before) ? "," : "", /^[^,]/.test(after) ? "," : "");
}

/** A citation of which the braces are not closed yet, up to the cursor. */
const BEGUN =
  /\\[A-Za-z]*[cC]ite[A-Za-z]*\*?\s*(?:\[[^\]]*\]\s*){0,2}\{(?:[^{}]*,)?\s*([^{},\n]*)$/;

function begunAt(text: string, at: number, isKnown: (name: string) => boolean): Place | null {
  const paragraph = text.slice(text.lastIndexOf("\n\n", at - 1) + 1, at);
  const typed = BEGUN.exec(paragraph)?.[1];
  if (typed === undefined) return null;
  const rest = typed ? (/^(?:[^\s{},]*[\p{L}\p{N}])?/u.exec(text.slice(at))?.[0] ?? "") : "";
  const over = span(at - typed.length, at + rest.length);
  const behind = text.slice(over.to);
  const next = /^\s*,\s*([^\s{},]+)/.exec(behind)?.[1] ?? "";
  const after = /^\s*\}/.test(behind) || isKnown(next) ? "" : "}";
  if (isKnown(text.slice(over.from, over.to))) return placed(span(over.to), "name", ",", after);
  return placed(over, "name", "", after);
}
