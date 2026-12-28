// What a result that is chosen takes the place of: a name that is there or was begun, a number, or nothing.

import type { Format } from "../engine/texts.ts";
import type { Span } from "../findings/lines.ts";
import {
  type Binding,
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

/** `cited` are the citations of the text. */
export function placeOfResult(here: Here, format: Format, cited: readonly Whole[]): Place {
  const { text, from, to } = here;
  const bindings = bindingsIn(text, format);
  const isAt = from === to;
  const binding = bindings.find((one) => (isAt ? isInside(one, from) : holds(one, here)));
  if (binding && !holds(here, binding)) return { ...placed(binding.name, "name"), end: binding.to };
  const begun = isAt ? begunAt(text, from, format) : null;
  if (begun) return begun;
  const around = cited.filter(({ inner }) => !inner.some((one) => holds(one, here)));
  // In a citation it would make another key, so it goes behind.
  const citation = isAt ? around.find((one) => isInside(one, from)) : undefined;
  if (citation) return apart(text, span(citation.to), bindings, " ");
  const numbers = numbersIn(text, [...bindings, ...cited.filter(({ inner }) => !inner.length)]);
  const over = widened(here, [...bindings, ...around, ...numbers]);
  const isAtKey = cited.some((one) => one.inner.length === 0 && one.to === over.from);
  return apart(text, over, bindings, isAtKey ? " " : "");
}

/** What was typed of a name before the cursor, and is not closed yet. */
const BEGUN = {
  markdown: /\{\{\s*([^{}\n]*)$/,
  latex: /\\mg\s*(?:\[[^\]\n]*\]\s*)?\{\s*([^{}\n]*)$/,
};

function begunAt(text: string, at: number, format: Format): Place | null {
  const line = text.slice(text.lastIndexOf("\n", at - 1) + 1, at);
  const typed = BEGUN[format].exec(line)?.[1];
  if (typed === undefined) return null;
  const rest = typed ? (/^(?:\.*[a-z0-9_]+)*/.exec(text.slice(at))?.[0] ?? "") : "";
  const over = span(at - typed.length, at + rest.length);
  const behind = text.slice(over.to);
  const closed = /^\s*\}/.exec(behind)?.[0] ?? "";
  if (format === "latex")
    return { ...placed(over, "name", "", closed ? "" : "}"), end: over.to + closed.length };
  const isWord = /^[\p{L}\p{N}]/u.test(behind);
  return placed(span(over.from, over.to + closed.length), "name", "", isWord ? "}} " : "}}");
}

/** Two numbers with nothing between them would be read as one, and so would a number and a key. */
function apart(text: string, over: Span, bindings: readonly Binding[], before: string): Place {
  const { from, to } = over;
  const isBehind =
    /[\p{N}.,·]$/u.test(text.slice(Math.max(0, from - 1), from)) ||
    bindings.some((one) => one.to === from);
  const isAhead =
    /^(?:[.,·]?\p{N}|-?@)/u.test(text.slice(to, to + 2)) || bindings.some((one) => one.from === to);
  return placed(over, "code", before || (isBehind ? " " : ""), isAhead ? " " : "");
}
