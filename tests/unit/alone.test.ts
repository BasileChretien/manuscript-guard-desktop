import { describe, expect, test } from "vitest";
import type { Format } from "../../src/engine/texts.ts";
import { aloneAt, isIn, suits } from "../../src/write/alone.ts";

const CODES = { markdown: "{{statement.ai_use}}", latex: "\\mg{statement.ai_use}" };

/** The text with the code put in it, where `|` is the cursor. The code is written `@@`. */
function put(marked: string, format: Format = "markdown"): string | null {
  return putAt(marked.replace("|", ""), marked.indexOf("|"), format);
}

function putAt(text: string, at: number, format: Format): string | null {
  const change = aloneAt({ text, from: at, to: at }, CODES[format], format);
  if (!change) return null;
  const now = text.slice(0, change.from) + change.text + text.slice(change.to);
  // The person goes on behind it.
  expect(now.slice(0, change.cursor).endsWith(CODES[format])).toBe(true);
  return now.replace(CODES[format], "@@");
}

describe("in Markdown it stands on a line of its own", () => {
  test.each([
    [
      "behind the paragraph the cursor is in",
      "One |two.\n\nThree.\n",
      "One two.\n\n@@\n\nThree.\n",
    ],
    ["of more than one line", "One\n|two\nthree.\n\nFour.\n", "One\ntwo\nthree.\n\n@@\n\nFour.\n"],
    ["the last one", "One.|\n", "One.\n\n@@\n"],
    ["the last one, that nothing ends", "One.|", "One.\n\n@@"],
    ["on the empty line where it is", "One.\n\n|\n\nTwo.\n", "One.\n\n@@\n\nTwo.\n"],
    ["on the only empty line there is", "One.\n|\nTwo.\n", "One.\n\n@@\n\nTwo.\n"],
    ["on a line of spaces, which would make a listing of it", "One.\n\n    |\n", "One.\n\n@@\n"],
    ["in a text that is empty", "|", "@@"],
    ["at the start of a text", "|One.\n", "One.\n\n@@\n"],
    [
      "behind a heading, before what is under it",
      "# Use| of AI\nOne.\n",
      "# Use of AI\n\n@@\n\nOne.\n",
    ],
    [
      "behind a heading that is underlined",
      "Use| of AI\n===\n\nOne.\n",
      "Use of AI\n===\n\n@@\n\nOne.\n",
    ],
    ["behind the spaces of the last line", "One.  |\n\nTwo.\n", "One.  \n\n@@\n\nTwo.\n"],
  ])("%s", (_, before, after) => {
    expect(put(before)).toBe(after);
  });

  test.each([
    [
      "a listing",
      "```r\nx <- 1|\n\ny <- 2\n```\n\nTwo.\n",
      "```r\nx <- 1\n\ny <- 2\n```\n\n@@\n\nTwo.\n",
    ],
    ["the empty line of a listing", "~~~\na\n|\nb\n~~~\n", "~~~\na\n\nb\n~~~\n\n@@\n"],
    ["a list", "1. one|\n\n2. two\n\nThree.\n", "1. one\n\n2. two\n\n@@\n\nThree.\n"],
    ["a quotation", "> one|\n>\n> two\n\nThree.\n", "> one\n>\n> two\n\n@@\n\nThree.\n"],
    ["a comment", "<!-- one|\n\ntwo -->\n\nThree.\n", "<!-- one\n\ntwo -->\n\n@@\n\nThree.\n"],
    [
      "a comment in a sentence",
      "One| <!-- a\n\nb --> two.\n\nThree.\n",
      "One <!-- a\n\nb --> two.\n\n@@\n\nThree.\n",
    ],
    [
      "a note of two paragraphs",
      "[^1]: one|\n\n    two\n\nThree.\n",
      "[^1]: one\n\n    two\n\n@@\n\nThree.\n",
    ],
    [
      "a term and what it means",
      "Term|\n\n:   what it is\n\nTwo.\n",
      "Term\n\n:   what it is\n\n@@\n\nTwo.\n",
    ],
    [
      "a part in LaTeX",
      "\\begin{table}\na|\n\nb\n\\end{table}\n\nTwo.\n",
      "\\begin{table}\na\n\nb\n\\end{table}\n\n@@\n\nTwo.\n",
    ],
    [
      "a table with an empty line between its rows",
      "-------\nA   B\n--- ---\na|   b\n\nc   d\n-------\n\nTwo.\n",
      "-------\nA   B\n--- ---\na   b\n\nc   d\n-------\n\n@@\n\nTwo.\n",
    ],
    [
      "settings further on",
      "One.\n\n---\na: 1|\n\nb: 2\n---\n\nTwo.\n",
      "One.\n\n---\na: 1\n\nb: 2\n---\n\n@@\n\nTwo.\n",
    ],
  ])("and never inside %s", (_, before, after) => {
    expect(put(before)).toBe(after);
  });

  test("a line that is under a heading begins no table", () => {
    expect(put("One\n-----\nTwo|.\n\nThree\n-----\n\nFour.\n")).toBe(
      "One\n-----\nTwo.\n\n@@\n\nThree\n-----\n\nFour.\n",
    );
  });

  test("a comment that a listing shows is none", () => {
    expect(put("One| `<!--`.\n\nTwo `-->`.\n")).toBe("One `<!--`.\n\n@@\n\nTwo `-->`.\n");
  });

  test.each([
    ["the first line", "|---\ntitle: One\n---\n\nTwo.\n"],
    ["the settings, past an empty line", "---\ntitle: One\n\nauthor: |Two\n---\n\nThree.\n"],
    ["the line that ends them", "---\ntitle: One\n...|\n\nThree.\n"],
  ])("there is no place for it at %s of the settings", (_, marked) => {
    expect(put(marked)).toBeNull();
  });

  test("behind the settings there is, and two rules are no settings", () => {
    expect(put("---\ntitle: One\n---\n|\nTwo.\n")).toBe("---\ntitle: One\n---\n\n@@\n\nTwo.\n");
    expect(put("---\n\nOne|.\n\n---\n\nTwo.\n")).toBe("---\n\nOne.\n\n@@\n\n---\n\nTwo.\n");
  });
});

/** Each part is one that pandoc 3.9 reads as a whole, and the place is behind the part the cursor is in,
 * wherever in it that is. Pandoc read the rest as before with the statement at each of these places, but
 * for what holds paragraphs (below), and `\path`, which it does not read. */
function whole(
  parts: readonly string[],
  format: Format = "markdown",
  around: readonly [string, string] = ["", "\n"],
) {
  const [top, end] = around;
  const text = top + parts.join("\n\n") + end;
  let from = top.length;
  for (const [place, part] of parts.entries()) {
    const to = from + part.length;
    const isLast = place === parts.length - 1;
    const gap = isLast && end !== "\n" ? "\n" : "";
    const expected = `${text.slice(0, to)}\n\n@@${gap}${text.slice(to)}`;
    // From its first letter to its last, or to the empty line below it.
    for (let at = from; at <= to + (isLast ? 0 : 1); at += 1) {
      expect(putAt(text, at, format)).toBe(expected);
    }
    from = to + 2;
  }
}

const FIRST = "First words here.";
const LAST = "Last words here.";
const PIPES = "| a | b |\n|---|---|\n| 1 | 2 |";
const GRID = "+---+---+\n| a | b |\n+===+===+\n| 1 | 2 |\n+---+---+";
const SIMPLE = "Group   Age\n-----   ---\nA       63\nB       61";

describe("what pandoc reads as one part is never cut, though the parser of the editor ends it", () => {
  test.each([
    [
      "a formula with a line that begins with +",
      "$$\ny = \\beta_0\n+ \\beta_1 x_1\n+ \\beta_2 x_2\n$$",
    ],
    ["a formula with a line of =", "$$\ny\n=\nx + 1\n$$"],
    ["a formula with a line that begins with -", "$$\ny = a\n- b\n$$"],
    ["a formula under a line of text", "The model was\n$$\ny = a + b\n$$\nwhere a is one."],
    ["a sentence with a line that begins with +", "We compared drug A\n+ drug B with placebo."],
    ["a sentence with a line that begins with -", "The range was 3\n- 5 days in all."],
    [
      "a sentence with a line that begins with a year",
      "The trial ended in\n1990. It had two arms.",
    ],
    ["a sentence with a line that begins with >", "Those with a score\n> 5 were left out."],
    ["a sentence with a line that begins with #", "We took sample\n# 5 as the first."],
    ["a simple table", SIMPLE],
    ["a simple table with its title below", `${SIMPLE}\n\nTable: Baseline.`],
    [
      "a table of dashes with its title below",
      "-----------------\nGroup    Age\n        mean\n------- ---------\nA       63\n\nB       61\n-----------------\n\nTable: Baseline.",
    ],
    ["a table of pipes with its title below", `${PIPES}\n\n: Baseline. {#tbl-one}`],
    ["a grid", GRID],
    ["a list numbered (1)", "(1) Adults.\n\n(2) Consent given.\n\n(3) No cancer."],
    ["a list numbered a.", "a.  Adults.\n\nb.  Consent given."],
    ["a list numbered i)", "i) Adults.\n\nii) Consent given."],
    ["a list numbered #.", "#. Adults.\n\n#. Consent given."],
    ["a list numbered (@)", "(@) Adults.\n\n(@later) Consent given."],
    ["a list with more under an item", "1. one\n\n    more of one\n\n2. two"],
    ["a list in a list", "- one\n    - a\n\n    - b\n\n- two"],
    ["a list whose marks are not the same", "- one\n\n* two\n\n+ three"],
    ["a note of two paragraphs", "[^1]: The note.\n\n    More of the note."],
    ["a comment", "<!-- one\n\ntwo -->"],
    ["lines that stay lines", "| One line\n| and another"],
    ["a figure", "![A caption.](a.png){#fig-a\nwidth=50%}"],
    [
      "a table in LaTeX",
      "\\begin{table}\n\\begin{tabular}{l}\na\n\nb\n\\end{tabular}\n\\end{table}",
    ],
    ["a quotation that goes on without its mark", "> one\ntwo\n> three"],
    ["the address of a link", "[a]: http://a.org\n    'A title'"],
  ])("%s", (_, part) => {
    whole([FIRST, part, LAST]);
  });

  test.each([
    ["of pipes", "Table: Baseline characteristics.", PIPES],
    ["of pipes, named in small letters", "table: Baseline characteristics.", PIPES],
    ["of pipes, with a colon and no space", ":Baseline characteristics.", PIPES],
    ["in a grid", "Table: Baseline.", GRID],
    ["that is simple", "Table: Baseline.", SIMPLE],
    ["that is simple and has no heads", "Table: Baseline.", "-----   ---\nA       63\n-----   ---"],
    ["whose title has two lines", "Table: Baseline of\nall who took part.", PIPES],
    ["of one column", "Table: Ages.", "Age\n---\n63\n61"],
  ])("a title above a table %s", (_, title, table) => {
    whole([FIRST, `${title}\n\n${table}`, LAST]);
    // Also with nothing before it, and with spaces in the empty line.
    whole([`${title}\n\n${table}`, LAST]);
    whole([FIRST, `${title}\n \t\n${table}`, LAST]);
  });

  test("a title is that of one table, the one below it or else the one above", () => {
    const [one, two] = ["Table: One.", "Table: Two."];
    whole([`${one}\n\n${PIPES}`, `${two}\n\n${PIPES}`, LAST]);
    whole([`${PIPES}\n\n${one}`, `${GRID}\n\n${two}`, LAST]);
    whole([PIPES, GRID, `${SIMPLE}\n\n${one}`, "Results\n-------", LAST]);
    whole([`${one}\n\n${SIMPLE}`, "Results\n-------", LAST]);
    whole(["Results\n-------", `${one}\n\n${PIPES}`, "::: {#refs}\nOne.\n:::", LAST]);
    whole([PIPES, "::: {#refs}\nOne.\n:::", LAST]);
    // With a colon alone it can be what a term means, so that it goes with a paragraph above it.
    whole([`${FIRST}\n\n: One.\n\n${PIPES}`, LAST]);
  });

  // What stands right above a part is none of it, and does not hide what it is.
  test.each([
    ["the mark of a div", "::: {.wide}", "\n:::"],
    ["the mark of a div in a div", "::::: {.wide}\n::: {#tbl-one}", "\n:::\n:::::"],
    ["a comment", "<!-- the first table -->", ""],
    ["a comment of two lines", "<!-- the first\ntable -->", ""],
    ["a tag", '<div class="wide">', "\n</div>"],
  ])("under %s", (_, above, below) => {
    whole([FIRST, `${above}\n${PIPES}\n\nTable: Baseline.${below}`, LAST]);
    whole([FIRST, `${above}\n${PIPES}\n\n: Baseline. {#tbl-one}${below}`, LAST]);
    whole([FIRST, `${above}\nTable: Baseline.\n\n${PIPES}${below}`, LAST]);
    whole([FIRST, `${above}\nTable: Baseline.\n\n${SIMPLE}${below}`, LAST]);
    whole([FIRST, `${above}\n(1) Adults.\n\n(2) Consent given.${below}`, LAST]);
    whole([FIRST, `${above}\n${PIPES}\n\nTable: One.`, `${GRID}\n\nTable: Two.${below}`, LAST]);
  });

  test("a div that is closed past an empty line has a place before that", () => {
    whole([FIRST, `::: {.wide}\n${PIPES}\n\nTable: Baseline.`, ":::", LAST]);
    whole([FIRST, `::: {.wide}\nTable: Baseline.\n\n${SIMPLE}`, ":::", LAST]);
    whole([FIRST, "::: {.box}\n(1) Adults.\n\n(2) Consent given.", ":::", LAST]);
  });

  test("a rule, or settings further down, are no table that waits for its title", () => {
    const titled = `Table: Baseline.\n\n${PIPES}`;
    whole([FIRST, "---", titled, LAST]);
    whole([FIRST, "-----", titled, LAST]);
    whole([FIRST, "---\nnote: a\n---", titled, LAST]);
    whole([FIRST, "---\nnote: a\nother: b\n...", titled, LAST]);
    whole([titled, LAST], "markdown", ["---\ntitle: a\n---\n\n", "\n"]);
    // Pandoc makes a table of them for a title above that has none.
    whole([FIRST, "Table: Baseline.\n\n---\nnote: a\n---", LAST]);
  });

  test("what is not of one kind is not taken for one part", () => {
    whole([FIRST, "- one\n- two", "1. one\n2. two", LAST]);
    whole([FIRST, "Table 1 has them all.", PIPES, LAST]);
    whole(["# One", "## Two", "Three\n---", "- - -", LAST]);
    // Right under a heading there is a place, and right under a line of text a heading is text.
    expect(put("# One|\n## Two\nThree.\n")).toBe("# One\n\n@@\n\n## Two\nThree.\n");
    expect(put("One|\n---\nTwo.\n")).toBe("One\n---\n\n@@\n\nTwo.\n");
    expect(put("# One|\n---\nTwo.\n")).toBe("# One\n---\n\n@@\n\nTwo.\n");
    expect(put("One|\n# Two\nThree.\n")).toBe("One\n# Two\nThree.\n\n@@\n");
  });

  // It prints as a paragraph there, and the person is shown where it goes.
  test("between the paragraphs that something else holds there is a place", () => {
    whole([FIRST, "::: {#refs}\nOne.", "Two.\n:::", LAST]);
    whole([FIRST, "<div>", "One.", "</div>", LAST]);
    whole([`${FIRST}\n\n: One.`, "Case\n\n: Another.", LAST]);
  });
});

test("a file that begins with an empty line takes it there", () => {
  expect(put("|\nOne.\n")).toBe("@@\n\nOne.\n");
  expect(put("|\n\nOne.\n")).toBe("@@\n\nOne.\n");
  expect(put("\n|One.\n")).toBe("\nOne.\n\n@@\n");
  expect(put("|\nOne.\n", "latex")).toBe("@@\n\nOne.\n");
});

describe("in LaTeX it stands on a line of its own", () => {
  const paper = (body: string) =>
    `\\documentclass{article}\n\n\\begin{document}\n${body}\n\\end{document}\n`;

  test.each([
    ["behind the paragraph", "One| two.\n\nThree.", "One two.\n\n@@\n\nThree."],
    ["before the end of the document", "One.\n\nTwo|.", "One.\n\nTwo.\n\n@@\n"],
    ["behind a heading", "\\section{Use| of AI}\nOne.", "\\section{Use of AI}\n\n@@\n\nOne."],
    [
      "behind a heading with its name",
      "\\section*{Use| of \\emph{AI}}\\label{ai} % a\nOne.",
      "\\section*{Use of \\emph{AI}}\\label{ai} % a\n\n@@\n\nOne.",
    ],
    ["on an empty line", "One.\n|\nTwo.", "One.\n\n@@\n\nTwo."],
    [
      "behind a paragraph that a heading ends",
      "One|.\n\\section{Two}\nThree.",
      "One.\n\n@@\n\n\\section{Two}\nThree.",
    ],
  ])("%s", (_, before, after) => {
    expect(put(paper(before), "latex")).toBe(paper(after));
  });

  test.each([
    [
      "a list",
      "\\begin{itemize}\n\\item one|\n\n\\item two\n\\end{itemize}\n\nThree.",
      "\\begin{itemize}\n\\item one\n\n\\item two\n\\end{itemize}\n\n@@\n\nThree.",
    ],
    [
      "a list in a list",
      "\\begin{a}\n\\begin{b}\none|\n\n\\end{b}\n\n\\end{a}\n\nTwo.",
      "\\begin{a}\n\\begin{b}\none\n\n\\end{b}\n\n\\end{a}\n\n@@\n\nTwo.",
    ],
    [
      "a note of two paragraphs",
      "One\\footnote{a|\n\nb} two.\n\nThree.",
      "One\\footnote{a\n\nb} two.\n\n@@\n\nThree.",
    ],
    [
      "a listing, whatever it shows",
      "\\begin{verbatim}\n\\end{b}|\n\n{ %\n\\end{verbatim}\n\nTwo.",
      "\\begin{verbatim}\n\\end{b}\n\n{ %\n\\end{verbatim}\n\n@@\n\nTwo.",
    ],
  ])("and never inside %s", (_, before, after) => {
    expect(put(paper(before), "latex")).toBe(paper(after));
  });

  test.each([
    ["an address", "See \\url{https://osf.io/a%20b} for it."],
    ["an address with a name", "See \\href{https://osf.io/a%20b}{the plan} for it."],
    ["an address that is no link", "See \\nolinkurl{https://osf.io/a%20b} for it."],
    ["the name of a file", "See \\path{a%b} for it."],
    ["what is shown as it is typed", "We wrote \\verb|{| and \\verb*+%+ in {R}."],
  ])("%s takes nothing with it", (_, part) => {
    whole(["One.", part, "Three."], "latex");
    whole(["One.", part, "Three."], "latex", ["\\begin{document}\n", "\n\\end{document}\n"]);
  });

  test("a brace that is printed, or in a comment, opens nothing", () => {
    expect(put(paper("One| \\{ two. % {\n\nThree."), "latex")).toBe(
      paper("One \\{ two. % {\n\n@@\n\nThree."),
    );
  });

  test.each([
    [
      "before the document begins",
      "\\documentclass{a}|\n\n\\begin{document}\nOne.\n\\end{document}\n",
    ],
    ["behind its end", "\\begin{document}\nOne.\n\\end{document}\n\nTwo|.\n"],
    [
      "in what nothing ends",
      "\\begin{document}\n\\begin{abstract}\nOne|.\n\nTwo.\n\\end{document}\n",
    ],
  ])("there is no place for it %s", (_, marked) => {
    expect(put(marked, "latex")).toBeNull();
  });

  test("a file that is a part of the paper has no beginning, and the end on its line is not taken", () => {
    expect(put("One|.\n", "latex")).toBe("One.\n\n@@\n");
    expect(put("\\begin{document}One|.\\end{document}", "latex")).toBe(
      "\\begin{document}One.\n\n@@\n\n\\end{document}",
    );
    // What a comment says of the document neither begins nor ends it.
    expect(put("% \\begin{document}\nOne|.\n", "latex")).toBe("% \\begin{document}\nOne.\n\n@@\n");
  });
});

test("what is selected stays, and it stands behind that", () => {
  const text = "One two.\n\nThree.\n";
  expect(aloneAt({ text, from: 0, to: 12 }, "@@", "markdown")).toEqual({
    from: 16,
    to: 16,
    text: "\n\n@@",
    cursor: 20,
  });
});

test("a code is one of its own format", () => {
  expect(suits(CODES.markdown, "markdown")).toBe(true);
  expect(suits(CODES.latex, "latex")).toBe(true);
  expect(suits(CODES.latex, "markdown")).toBe(false);
  expect(suits(CODES.markdown, "latex")).toBe(false);
});

test("a text has it, however it is spaced, and a comment has not", () => {
  expect(isIn("One. {{ statement.ai_use }}\n", CODES.markdown, "markdown")).toBe(true);
  expect(isIn("One. \\mg{ statement.ai_use }\n", CODES.latex, "latex")).toBe(true);
  expect(isIn("One. {{statement.ai_use.more}}\n", CODES.markdown, "markdown")).toBe(false);
  expect(isIn("One. <!-- {{statement.ai_use}} -->\n", CODES.markdown, "markdown")).toBe(false);
  expect(isIn("One. % \\mg{statement.ai_use}\n", CODES.latex, "latex")).toBe(false);
  expect(isIn("5\\% \\mg{statement.ai_use}\n", CODES.latex, "latex")).toBe(true);
});
