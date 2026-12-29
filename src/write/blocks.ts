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
  // Nothing stands before the start, and a search from before it would find an empty line there.
  const from = at > 0 ? text.lastIndexOf("\n", at - 1) + 1 : 0;
  return { from, to: end < 0 ? text.length : end };
}

/** These in their order, with one that goes on with the last made one with it. */
function joined(
  spans: readonly Span[],
  goesOn: (one: Span, last: Span | undefined) => boolean,
): Span[] {
  const all: Span[] = [];
  for (const one of spans) {
    const last = all.at(-1);
    if (goesOn(one, last) && last) {
      all[all.length - 1] = { from: last.from, to: Math.max(last.to, one.to) };
    } else all.push(one);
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
/** A heading. What is right under it is apart from it, and right under anything else goes on with that,
 * though the parser may begin a list or a quotation there. */
const HEADED = /^(?:#{1,6}(?:[ \t][^\n]*)?|[^\n]+\n(?:=+|-+)[ \t]*)$/;
/** What makes a heading of the line right above it, whatever that begins with. */
const UNDERLINE = /^(?:=+|-+)[ \t]*(?:\n|$)/;
/** A line that goes on with what stands above it, past an empty line: more of a note or of a list, or what
 * a term means. */
const GOES_ON = /^(?:[ \t]|[:~][ \t])/;
/** The title of a table, which stands above it or else below. */
const TITLE = /^ {0,3}(?:[Tt]able:|:[^\p{P}])/u;
/** A table has a line of dashes under its heads, or at its top with a row under it. */
const TABLE = /^(?:[^\n]*\S[^\n]*\n(?=[^\n]*-)[-:|+ \t]+(?:\n|$)|(?=[^\n]*-)[-:|+ \t]+\n[^\n]*\S)/;
/** Settings have one too. Pandoc makes a table of them only where a title above still wants one. */
const SET = /^---[ \t]*\n[\s\S]*\n(?:---|\.{3})[ \t]*$/;
/** Lines that can stand right above a part and are none of it: the mark of a div, a comment, a tag. */
const ABOVE = /^(?:(?: {0,3}:{3,}[^\n]*|<!--[\s\S]*?-->[ \t]*|<[^<>\n]*>[ \t]*)\n)+/;
/** An item of a list, by its mark or by its number. The parser knows some of the numbers, and takes another
 * mark for another list. */
const ITEMS = [
  /^ {0,3}[-+*][ \t]/,
  /^ {0,3}\(?(?:\d+|[a-zA-Z]|[ivxlcdm]+|[IVXLCDM]+|#|@[\w-]*)[.)][ \t]/,
];

/** The parts of a text by the lines of what was read in it. */
function parted(read: string, lines: readonly Span[]): Span[] {
  const says = (one: Span | undefined) => (one ? read.slice(one.from, one.to) : "");
  const together = joined(lines, (one, last) => {
    if (!last || one.from > last.to + 1) return false;
    return one.from <= last.to || !HEADED.test(says(last)) || UNDERLINE.test(says(one));
  });
  // What the last one still wants: a title its table, a table its title, or the head of a table its rows.
  let wants: "table" | "title" | "rows" | null = null;
  const bare = (one: Span | undefined) => says(one).replace(ABOVE, "");
  return joined(together, (one, last) => {
    const now = bare(one);
    const had = wants;
    if (had === "rows" && last && one.from === last.to + 1) {
      wants = null;
      return true;
    }
    const isHeading = HEADED.test(now);
    // One line with dashes under it is a heading, but for the table that a title waits for.
    const isTable = TABLE.test(now) && (had === "table" || !(isHeading || SET.test(now)));
    if (TITLE.test(now)) wants = had === "title" ? null : "table";
    else if (had === "table") wants = isTable && isHeading ? "rows" : null;
    else wants = isTable ? "title" : null;
    if ((had === "title" && TITLE.test(now)) || (had === "table" && isTable)) return true;
    return GOES_ON.test(now) || ITEMS.some((item) => item.test(now) && item.test(bare(last)));
  });
}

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
  const lines = [...parts, ...whole]
    .map(({ from, to }) => ({
      from: lineAt(read, from).from,
      to: lineAt(read, Math.max(from, to - 1)).to,
    }))
    .sort((one, other) => one.from - other.from);
  const blocks = parted(read, lines);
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
    // In an address a % is a letter, and in what is shown as it is typed so is a brace.
    "\\\\(?:url|nolinkurl|path|href)\\s*\\{[^{}]*\\}",
    "\\\\verb\\*?(?<as>[^\\w\\s*])[^\\n]*?\\k<as>",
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
