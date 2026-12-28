// Where Markdown cites, and what a work that is chosen takes the place of there. Pandoc prints it: what it
// does with each of these was tried.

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

/** A citation key with its `@`, begun or whole, listed or not. It is in no word, such as an e-mail
 * address, nor after a full stop that is no ellipsis, and a mark is in it only before a letter. */
const KEY =
  /(?<![\p{L}\p{N}`\\])(?<!(?<!\.)(?:\.{3})*\.{1,2})@(?:\{(?:[^\s{}]|\{[^\s{}]*\})+\}|\{[^\s{}[\]();,]*|[\p{L}\p{N}_](?:[\p{L}\p{N}_]|[:.#$%&+?<>~/-](?=[\p{L}\p{N}_])|[:/](?=\/))*)?/gu;

interface Key extends Span {
  name: string;
}

function keysIn(text: string): Key[] {
  return [...text.matchAll(KEY)].map(({ index, 0: all }) => ({
    ...span(index, index + all.length),
    name: all.replace(/^@\{?|\}$/g, ""),
  }));
}

/** What stands in brackets, in one paragraph. With an address or a class after it, it is no citation, nor
 * is the sign of a footnote, `[^1]`. */
const BRACKETS = /(?<![\\^])\[(?!\^)(?:[^[\]\n]|\n(?![ \t]*\n))*\](?!\(|\{(?!\{))/g;

/** Works that are cited together, in brackets. */
interface Group {
  /** All of it, with the key in the sentence that the brackets belong to: `@smith2020 [p. 4]`. */
  whole: Span;
  brackets: Span;
  /** Whether they begin with the page of that key. */
  isOfKey: boolean;
}

function groupsIn(text: string, all: readonly Key[]): Group[] {
  const keys = all.filter(({ name }) => name !== "");
  /** The first key that begins behind the bracket that opens. Both are read in their order. */
  let next = 0;
  return [...text.matchAll(BRACKETS)].flatMap(({ index, 0: whole }) => {
    const brackets = span(index, index + whole.length);
    while ((keys[next]?.from ?? index) < index) next += 1;
    const first = keys[next];
    const holdsKey = first !== undefined && holds(brackets, first);
    const last = keys[next - 1];
    const isBeside =
      last && last.to <= index && /^[ \t]*\n?[ \t]*$/.test(text.slice(last.to, index));
    if (!holdsKey && !isBeside) return [];
    const isOfKey = !holdsKey || text.slice(index, first.from).includes(";");
    return [
      {
        whole: span(isBeside ? last.from : index, brackets.to),
        brackets,
        isOfKey: isBeside === true && isOfKey,
      },
    ];
  });
}

const inner = ({ brackets: { from, to } }: Group): Span => span(from + 1, to - 1);

/** The citations of a text. */
export function citedInMarkdown(text: string): Whole[] {
  const keys = keysIn(text);
  return [
    ...groupsIn(text, keys).map((one) => ({ ...one.whole, inner: [inner(one)] })),
    ...keys.map(({ from, to }) => ({ from, to, inner: [] })),
  ];
}

/** `isKnown` says whether a work has this name. */
export function placeInMarkdown(here: Here, isKnown: (name: string) => boolean): Place {
  const { text, from, to } = here;
  const isAt = from === to;
  const keys = keysIn(text);
  const key = keys.find((one) => (isAt ? one.from < from && from <= one.to : holds(one, here)));
  // One that is there stays, and the other is cited with it. Any other is what the person looks for.
  if (key && !(isAt && isKnown(key.name))) {
    if (!isAt && from === key.from) return placed(key, "inText", "", spaceAt(text, key.to));
    // Without its braces, a letter behind it would be one of the key.
    const needsBraces = text[key.to - 1] === "}" && spaceAt(text, key.to) !== "";
    return needsBraces
      ? { ...placed(span(key.from + 2, key.to - 1), "braced"), end: key.to }
      : placed(span(key.from + 1, key.to), "name");
  }
  const groups = groupsIn(text, keys);
  if (!isAt) return placeOfSelected(here, keys, groups);
  const group =
    groups.find(({ brackets }) => brackets.from <= from && from <= brackets.to) ??
    groups.find(({ whole }) => isInside(whole, from));
  if (group) return among(text, from, keys, group);
  if (key) return apart(text, span(key.to), " ");
  const bindings = bindingsIn(text, "markdown");
  const cut = [...bindings, ...numbersIn(text, bindings)].find((one) => isInside(one, from));
  return apart(text, span(cut?.to ?? from));
}

function placeOfSelected(here: Here, keys: readonly Key[], groups: readonly Group[]): Place {
  const { text } = here;
  const bindings = bindingsIn(text, "markdown");
  const parts = [...keys, ...bindings, ...numbersIn(text, [...keys, ...bindings])];
  const group = groups.find((one) => holds(inner(one), here));
  if (group) return instead(text, widened(here, parts), keys, group);
  const cited = groups.find(
    ({ whole, brackets }) => holds(whole, here) && whole.from < brackets.from,
  );
  if (cited && !holds(cited.brackets, here))
    return placed(cited.whole, "inText", "", spaceAt(text, cited.whole.to));
  return apart(text, widened(here, [...parts, ...groups.map(({ whole }) => whole)]));
}

/** Among the works of a citation, which have semicolons between them: beside the one the cursor is at,
 * with its page and what stands before it. */
function among(text: string, cursor: number, keys: readonly Key[], group: Group): Place {
  const inside = inner(group);
  const at = Math.min(Math.max(cursor, inside.from), inside.to);
  const part = partAt(text, span(at), group);
  const isFirst = part.from === inside.from;
  const isPage = group.isOfKey && isFirst && text.slice(part.from, part.to).trim() !== "";
  const start = part.from === at && !isFirst ? " " : "";
  if (!isPage && !hasKey(keys, part)) {
    // Only words that stand before a work, which are then those of this one.
    const before = spaceBefore(text.slice(part.from, at)) || start;
    return placed(span(at), "inText", before, /^\S/.test(text.slice(at, part.to)) ? " " : "");
  }
  if (!isPage && !text.slice(part.from, at).trim())
    return placed(span(at), "inText", start, semicolonAt(text, at));
  const end = part.from + text.slice(part.from, part.to).trimEnd().length;
  return placed(span(end), "inText", "; ");
}

/** In the place of a part of a citation. Without a semicolon pandoc would print one work and lose the
 * other. */
function instead(text: string, over: Span, keys: readonly Key[], group: Group): Place {
  const part = partAt(text, over, group);
  const before = text.slice(part.from, over.from);
  const isFirst = part.from === inner(group).from;
  const isPage = group.isOfKey && isFirst && before.trim() !== "";
  const isBeside = hasKey(keys, span(over.to, part.to));
  const after = isBeside ? semicolonAt(text, over.to) : spaceAt(text, over.to);
  if (isPage || hasKey(keys, span(part.from, over.from))) {
    const from = part.from + before.replace(/[\s,]+$/, "").length;
    return placed(span(from, over.to), "inText", "; ", after);
  }
  const space = before === "" && !isFirst ? " " : spaceBefore(before);
  return placed(over, "inText", space, after);
}

/** Between a word and a key, which would be none there: `me@smith2020` is an address. */
const spaceBefore = (words: string): string => (/[^\s([{“"'-]$/.test(words) ? " " : "");

/** Between a key and what would be read as more of it. */
const spaceAt = (text: string, at: number): string =>
  /^[:.#$%&+?<>~/-]?[\p{L}\p{N}_]/u.test(text.slice(at, at + 3)) ? " " : "";

const semicolonAt = (text: string, at: number): string => (/\s/.test(text.charAt(at)) ? ";" : "; ");

/** What stands between the semicolons around this. */
function partAt(text: string, { from, to }: Span, group: Group): Span {
  const inside = inner(group);
  const next = text.indexOf(";", to);
  return span(
    Math.max(inside.from, text.lastIndexOf(";", from - 1) + 1),
    next < 0 ? inside.to : Math.min(next, inside.to),
  );
}

const hasKey = (keys: readonly Key[], part: Span): boolean =>
  keys.some((one) => one.name !== "" && holds(part, one));

/** A citation of its own. Right against other brackets it would be a link, and after `^` a footnote. */
function apart(text: string, over: Span, before = ""): Place {
  const isBehind = /[\]\\^]$/.test(text.slice(Math.max(0, over.from - 1), over.from));
  const isAhead = /^(?:[[(]|\{(?!\{))/.test(text.slice(over.to, over.to + 2));
  return placed(over, "code", before || (isBehind ? " " : ""), isAhead ? " " : "");
}
