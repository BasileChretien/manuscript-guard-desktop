import { describe, expect, test } from "vitest";
import type { Format } from "../../src/engine/texts.ts";
import { aloneAt, isIn, suits } from "../../src/write/alone.ts";

const CODES = { markdown: "{{statement.ai_use}}", latex: "\\mg{statement.ai_use}" };

/** The text with the code put in it, where `|` is the cursor. The code is written `@@`. */
function put(marked: string, format: Format = "markdown"): string | null {
  const at = marked.indexOf("|");
  const text = marked.replace("|", "");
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
