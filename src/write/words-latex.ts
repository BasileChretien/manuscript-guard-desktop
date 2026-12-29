// What a text in LaTeX prints otherwise than it is written, as far as words are looked for in it. The
// engine reads a claim in the text as it is printed (`text/latex/printed.py` there), and what it accepts
// has to be found here.

import type { Usable } from "./usable.ts";
import { POINTER, type Shown } from "./words.ts";

/** What each command of an accent sets on its letter. */
const ACCENTS: Readonly<Record<string, string>> = {
  ...{ "`": "\u0300", "'": "\u0301", "^": "\u0302", "~": "\u0303", "=": "\u0304", u: "\u0306" },
  ...{ ".": "\u0307", '"': "\u0308", r: "\u030a", H: "\u030b", v: "\u030c", d: "\u0323" },
  ...{ c: "\u0327", k: "\u0328", b: "\u0331" },
};
const LETTERS: Readonly<Record<string, string>> = {
  ...{ ss: "ß", ae: "æ", AE: "Æ", oe: "œ", OE: "Œ", aa: "å", AA: "Å" },
  ...{ o: "ø", O: "Ø", l: "ł", L: "Ł", i: "ı", j: "ȷ" },
};

const { raw } = String;
const VALUE = raw`\\mg\s*(?:\[[^\]\n]*\]\s*)?\{\s*(?<value>[^\s{}]+)\s*\}`;
/** A formula of a line. One in dollars ends with its paragraph at most: a dollar can be left alone. */
const FORMULA = raw`(?<formula>\$(?:\\[^]|[^\\$\n]|\n(?!\s*\n))+\$|\\\([^]*?\\\))`;
/** One on lines of its own, which the engine reads past. */
const DISPLAYED = raw`(?<displayed>\$\$(?:\\[^]|[^\\$])+\$\$|\\\[[^]*?\\\]|\\begin\s*\{(?<maths>(?:equation|align|gather|multline|eqnarray|displaymath|flalign|alignat)\*?)\}[^]*?\\end\s*\{\k<maths>\})`;
/** Of these, what is in their first braces is not printed. */
const UNPRINTED = raw`\\(?:label|index|url|href|(?:text|page)?color|colorbox|[hv]space\*?|[A-Za-z]*[cC]ite[A-Za-z]*\*?)\s*(?:\[[^\]]*\]\s*)*\{[^{}]*\}`;
/** In this order: a sign after a backslash is of its command. */
const WRITTEN = new RegExp(
  [
    raw`(?<space>~|\\\\|\\[,;: ])`,
    raw`\\(?<sign>[%&#$_{}])`,
    "%[^\n]*",
    DISPLAYED,
    FORMULA,
    VALUE,
    raw`\\(?<accent>[\`'^"~=.]|[uvHcdbrk](?![A-Za-z]))[ \t]*(?:\{[ \t]*\\?(?<braced>[A-Za-z])[ \t]*\}|\\?(?<bare>[A-Za-z]))`,
    raw`\\(?<letter>${Object.keys(LETTERS).join("|")})(?![A-Za-z])(?:[ \t]*\{\}|[ \t]+(?=[A-Za-z]))?`,
    raw`\\(?<pointer>(?:auto|page|eq|[cCv])?ref)\*?\s*\{[^{}]*\}`,
    raw`(?<dots>\\l?dots(?![A-Za-z]))`,
    "(?<quotes>``|'')",
    "(?<quote>`)",
    UNPRINTED,
    raw`\\[A-Za-z@]+\*?`,
    raw`\\[-/!]|[{}]`,
  ].join("|"),
  "g",
);

/** The codes of this text, and what a page shows there. */
export function latexIn(text: string, usable: Usable | null): Shown[] {
  return [...text.matchAll(WRITTEN)].flatMap(({ 0: whole, index: from, groups = {} }) =>
    groups.formula === undefined
      ? [{ from, to: from + whole.length, shows: shownFor(groups, usable) }]
      : inFormula(whole, from, usable),
  );
}

function shownFor(groups: Partial<Record<string, string>>, usable: Usable | null): string {
  const { space, displayed, sign, value, accent, braced, bare, letter, pointer } = groups;
  const { dots, quotes, quote } = groups;
  if (space || displayed) return " ";
  if (sign) return sign;
  if (value) return printedAs(value, usable);
  if (accent) return `${braced ?? bare}${ACCENTS[accent]}`;
  if (letter) return LETTERS[letter] ?? "";
  if (pointer) return pointer === "eqref" ? `(${POINTER})` : POINTER;
  if (dots) return "…";
  return quotes ? '"' : quote ? "'" : "";
}

/** Without what is known of it, it is shown as it is named. */
function printedAs(name: string, usable: Usable | null): string {
  const value = usable?.results.get(name);
  return value ? (value.shown ?? "") : name;
}

/** The engine reads a formula as it is typed, with its values in it. */
function inFormula(whole: string, from: number, usable: Usable | null): Shown[] {
  const [edge, end] = [whole.startsWith("$") ? 1 : 2, from + whole.length];
  const values = [...whole.matchAll(new RegExp(VALUE, "g"))].map((one) => ({
    from: from + one.index,
    to: from + one.index + one[0].length,
    shows: printedAs(one.groups?.value ?? "", usable),
  }));
  return [
    { from, to: from + edge, shows: "" },
    ...values,
    { from: end - edge, to: end, shows: "" },
  ];
}
