import { describe, expect, test } from "vitest";
import type { Usable } from "../../src/write/usable.ts";
import { readUsable } from "../../src/write/usable.ts";
import { wordsIn } from "../../src/write/words.ts";
import { latexIn } from "../../src/write/words-latex.ts";
import { CLAIMS } from "../support/claims-in-latex.ts";
import { USABLE } from "../support/usable.ts";

const usable = readUsable(USABLE) as Usable;
const { raw } = String;
/** Where a text in LaTeX has these words, as they are written there. */
const found = (words: string, text: string, listed: Usable | null = usable) =>
  wordsIn(
    text,
    words,
    (one) => latexIn(one, listed),
    () => [],
  ).map(({ from, to }) => text.slice(from, to));

describe("words that a page shows are found in a text in LaTeX", () => {
  test.each([
    ["with the spaces of a page", "We gave 5 mg daily.", raw`We gave 5~mg daily.`],
    ["with a thin space", "We gave 5 mg daily.", raw`We gave 5\,mg daily.`],
    ["with a space after a full stop", "Smith et al. say", raw`Smith et al.\ say`],
    ["over a line that is broken", "one two", raw`one\\two`],
    ["that are slanted", "grown in vitro first", raw`grown \emph{in vitro} first`],
    ["that are slanted from here on", "grown in vitro first", raw`grown {\it in vitro} first`],
    [
      "that are strong in others",
      "grown in vitro first",
      raw`grown \textit{in \textbf{vitro}} first`,
    ],
    ["that have a colour", "grown in vitro first", raw`grown \textcolor{red}{in vitro} first`],
    ["that lead to a page", "a named page", raw`a \href{https://example.org/a}{named} page`],
    ["in quotation marks", "called “cases” here", "called ``cases'' here"],
    ["in single ones", "called ‘cases’ here", "called `cases' here"],
    ["with a percentage", "fell by 5% here", raw`fell by 5\% here`],
    ["with a dash", "3–5 days", "3--5 days"],
    ["with dots", "and so on…", raw`and so on\ldots`],
    ["in braces", "in {bold} here", raw`in \{bold\} here`],
    ["with a formula", "was lower (p < 0.05).", raw`was lower ($p < 0.05$).`],
    ["with one in brackets", "was lower (p < 0.05).", raw`was lower (\(p < 0.05\)).`],
    ["as the formula is typed", raw`was \alpha here`, raw`was $\alpha$ here`],
    ["with a value", "was 63.4 years", raw`was \mg{results.age.mean} years`],
    ["with one of more spaces", "was 63.4 years", raw`was \mg[x]{ results.age.mean } years`],
    ["with one in a formula", "where n = 63.4 here", raw`where $n = \mg{results.age.mean}$ here`],
    ["that are raised", "kg/m2 here", raw`kg/m\textsuperscript{2} here`],
    ["beside a comment", "It rose in all.", "It rose% why\n in all."],
    ["after one behind a percentage", "of 5% in all", `${raw`of 5\% in % why`}\nall`],
    ["beside a label", "We gave it", raw`We gave\label{given} it`],
    ["with an accent", "Müller, Chrétien, naïve", raw`M\"uller, Chr\'{e}tien, na\"{\i}ve`],
    ["with a letter that is a command", "Straße, Søren", raw`Stra\ss e, S\o ren`],
    ["where a word can be divided", "cooperate now", raw`co\-operate now`],
  ])("%s", (_, words, text) => expect(found(words, text)).toHaveLength(1));

  test.each(CLAIMS)("as the engine says of it: %s", (claim, text, isAccepted) =>
    expect(found(claim, text)).toHaveLength(isAccepted ? 1 : 0),
  );

  test("the letter of a part is selected with it, and leads to no other part", () => {
    const text = raw`as shown in Figure~\ref{km}b. Later, as shown in Figure~\ref{km}a.`;
    expect(found("as shown in Figure 2a", text)).toEqual([raw`as shown in Figure~\ref{km}a`]);
    // The engine accepts the figure alone, wherever a part of it is named.
    expect(found("as shown in Figure 2", text)).toHaveLength(2);
  });

  test("and all of what is written there is selected", () => {
    expect(found("in vitro first", raw`grown \emph{in vitro} first, then`)).toEqual([
      raw`in vitro} first`,
    ]);
    expect(found("was 63.4", raw`It was \mg{results.age.mean}.`)).toEqual([
      raw`was \mg{results.age.mean}`,
    ]);
  });

  test("where the number of a table is known once the paper is built", () => {
    expect(found("see Table 2 here", raw`see Table~\ref{tab:a} here`)).toHaveLength(1);
    expect(found("see Table S1.2 here", raw`see Table~\ref{tab:a} here`)).toHaveLength(1);
    expect(found("see Table 2 here", raw`see \autoref{tab:a} here`)).toHaveLength(1);
    expect(found("see Fig. 2 here", raw`see \cref{fig:a} here`)).toHaveLength(1);
    expect(found("see Equation (2) here", raw`see Equation~\eqref{eq:a} here`)).toHaveLength(1);
    expect(found("see Table 2 here", raw`see Table 2 here`)).toHaveLength(1);
    // No word but the one before the number stands for it, and nothing that is no number does.
    expect(found("do see Table 2 here", raw`\ref{tab:a} here`)).toEqual([]);
    expect(found("see Table two here", raw`see Table~\ref{tab:a} here`)).toEqual([]);
  });

  test("but not those of a comment, nor others than it has", () => {
    expect(found("It fell.", "% It fell.\nIt rose.")).toEqual([]);
    expect(found("was 63.5 years", raw`was \mg{results.age.mean} years`)).toEqual([]);
    expect(found("5 mg daily", raw`5~g daily`)).toEqual([]);
  });

  test("a sign that is left open spoils no other paragraph", () => {
    const text = `${raw`It cost 5$ in all.`}\n\n${raw`We gave 5~mg ($p < 0.05$).`}`;
    expect(found("We gave 5 mg (p < 0.05).", text)).toHaveLength(1);
  });

  test("before the values are listed, those with none in them are found", () => {
    expect(found("We gave 5 mg", "We gave 5~mg", null)).toHaveLength(1);
    expect(found("was 63.4", raw`was \mg{results.age.mean}`, null)).toEqual([]);
  });
});
