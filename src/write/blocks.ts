// The parts of a text that a paragraph of its own can stand between, and in none of which one can: a
// paragraph, a heading, a list with all in it, a listing. It is read for a place to be shown to the person
// before anything is put there, and says nothing of what is printed.

import { parser } from "@lezer/markdown";
import type { Format } from "../engine/texts.ts";
import type { Span } from "../findings/lines.ts";
import { commentsIn } from "./codes.ts";
import { isInside } from "./place.ts";

export interface Blocks {
  /** Where the text of the paper is, without the settings above it, or what LaTeX has around it. */
  body: Span;
  /** In their order, each to the end of its last line. */
  blocks: readonly Span[];
}

export const blocksOf = (text: string, format: Format): Blocks =>
  format === "latex" ? latexBlocks(text) : markdownBlocks(text);

/** What the line of this place begins and ends with. */
export function lineAt(text: string, at: number): Span {
  const end = text.indexOf("\n", at);
  return { from: text.lastIndexOf("\n", at - 1) + 1, to: end < 0 ? text.length : end };
}

/** These in their order, with one that shares a line with the last, or goes on with it, made one with it. */
function joined(spans: readonly Span[], goesOn: (one: Span) => boolean): Span[] {
  const all: Span[] = [];
  for (const one of [...spans].sort((first, other) => first.from - other.from)) {
    const last = all.at(-1);
    if (!last || (one.from > last.to && !goesOn(one))) all.push(one);
    else all[all.length - 1] = { from: last.from, to: Math.max(last.to, one.to) };
  }
  return all;
}

/** The settings of a file, at its top. A line of dashes with an empty line below is a rule. */
const SETTINGS = /^\uFEFF?---[ \t]*\n(?![ \t]*\n)(?:[\s\S]*?\n)?(?:---|\.{3})[ \t]*(?:\n|$)/;
/** What pandoc reads past an empty line, and the parser does not: settings further on, LaTeX, and a table
 * between two lines of dashes. */
const WHOLE = [
  /(?<=\n[ \t]*\n)---[ \t]*\n[^\s:#][^\n]*?:(?:[ \t][^\n]*)?\n(?:[\s\S]*?\n)?(?:---|\.{3})[ \t]*(?=\n|$)/g,
  /^\\begin\{(\w+\*?)\}[\s\S]*?\\end\{\1\}/gm,
  /(?<![^\n]\n)^ {0,3}-{4,}[ -]*\n(?=[^\n]*\S)[\s\S]*?\n {0,3}-{4,}[ -]*(?=\n[ \t]*(?:\n|$)|$(?![\s\S]))/gm,
];
/** A line that goes on with what stands above it, past an empty line: more of a note or of a list, what a
 * term means, or the title of a table. */
const GOES_ON = /^(?:[ \t]|[:~][ \t]|Table:)/;

function markdownBlocks(text: string): Blocks {
  const start = SETTINGS.exec(text)?.[0].length ?? 0;
  const read = text.slice(start);
  const parts: Span[] = [];
  const listings: Span[] = [];
  parser.parse(read).iterate({
    enter: ({ name, from, to, node }) => {
      if (node.parent && !node.parent.parent) parts.push({ from, to });
      if (/^(?:InlineCode|FencedCode|CodeBlock)$/.test(name)) listings.push({ from, to });
    },
  });
  const isListed = (at: number) => listings.some((one) => one.from <= at && at < one.to);
  const whole = [
    ...commentsIn(read, isListed),
    ...WHOLE.flatMap((one) => [...read.matchAll(one)]).map(({ index, 0: all }) => ({
      from: index,
      to: index + all.length,
    })),
  ];
  const lines = [...parts, ...whole].map(({ from, to }) => ({
    from: lineAt(read, from).from,
    to: lineAt(read, Math.max(from, to - 1)).to,
  }));
  const blocks = joined(lines, ({ from, to }) => GOES_ON.test(read.slice(from, to)));
  return {
    body: { from: start, to: text.length },
    blocks: blocks.map(({ from, to }) => ({ from: from + start, to: to + start })),
  };
}

const HEADING =
  "\\\\(?:part|chapter|(?:sub){0,2}section|(?:sub)?paragraph)\\*?[ \\t]*(?:\\[[^\\]\\n]*\\])?\\{(?:[^{}\\n]|\\{[^{}\\n]*\\})*\\}[ \\t]*(?:\\\\label\\{[^}\\n]*\\})?[ \\t]*(?:%[^\\n]*)?";
const TOKENS = new RegExp(
  [
    `(?<heading>^[ \\t]*${HEADING}$)`,
    // What a listing shows is no LaTeX.
    "\\\\begin\\s*\\{(?<shows>(?:verbatim|Verbatim|lstlisting|minted|comment)\\*?)\\}[\\s\\S]*?\\\\end\\s*\\{\\k<shows>\\}",
    "%[^\\n]*",
    "(?<opens>\\\\begin\\s*\\{[^{}]*\\}|\\{)",
    "(?<closes>\\\\end\\s*\\{[^{}]*\\}|\\})",
    "\\\\[\\s\\S]",
    "(?<empty>\\n(?:[ \\t]*\\n)+)",
  ].join("|"),
  "gm",
);

/** Where a command stands that is in no comment, or -1. */
function commandAt(text: string, command: RegExp): number {
  const found = new RegExp(`^(?:[^%\\\\\\n]|\\\\[^\\n])*?(${command.source})`, "m").exec(text);
  return found ? found.index + found[0].length - (found[1]?.length ?? 0) : -1;
}

function latexBlocks(text: string): Blocks {
  const begins = commandAt(text, /\\begin\s*\{document\}/);
  const start = begins < 0 ? 0 : text.indexOf("}", begins) + 1;
  const ends = commandAt(text.slice(start), /\\end\s*\{document\}/);
  const body = { from: start, to: ends < 0 ? text.length : start + ends };
  const read = text.slice(body.from, body.to);
  const blocks: Span[] = [];
  let from = 0;
  let depth = 0;
  const cut = (to: number, next: number) => {
    const part = read.slice(from, to);
    const words = part.trimEnd().length;
    const first = part.length - part.trimStart().length;
    if (words > 0) blocks.push({ from: from + first, to: from + words });
    from = next;
  };
  for (const { index, 0: all, groups = {} } of read.matchAll(TOKENS)) {
    const end = index + all.length;
    if (groups.opens) depth += 1;
    else if (groups.closes) depth = Math.max(0, depth - 1);
    else if (depth === 0 && groups.empty) cut(index, end);
    else if (depth === 0 && groups.heading) {
      cut(index, index);
      cut(end, end);
    }
  }
  cut(read.length, read.length);
  // What nothing ends has no place behind it.
  const last = depth > 0 ? blocks.pop() : undefined;
  return {
    body: last ? { from: body.from, to: body.from + last.from } : body,
    blocks: blocks.map((one) => ({ from: one.from + body.from, to: one.to + body.from })),
  };
}

export const isIn = ({ from, to }: Span, at: number): boolean =>
  at === from || at === to || isInside({ from, to }, at);
