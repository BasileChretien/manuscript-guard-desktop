// What a choice under "Put a result here" or "Cite a work" writes over, and what the text says then. `|` is
// the cursor, or an end of what is selected.

import { describe, expect, test } from "vitest";
import type { Format } from "../../src/engine/texts.ts";
import { type Choice, choicesOf, placeFor, putting } from "../../src/write/putting.ts";
import { readUsable, type Usable } from "../../src/write/usable.ts";
import { USABLE } from "../support/usable.ts";

const written = {
  results: USABLE.results.map((one) => ({ ...one, written: `\\mg{${one.name}}` })),
  works: USABLE.works.map((one) => ({ ...one, written: `\\cite{${one.name}}` })),
};
const USABLES: Record<Format, Usable> = {
  markdown: readUsable(USABLE) as Usable,
  latex: readUsable({ ...USABLE, ...written }) as Usable,
};

/** The text once this one is chosen, and what of it was written over. */
function put(marked: string, name: string, format: Format): { text: string; over: string } {
  const [before = "", ...rest] = marked.split("|");
  const [over = "", after = ""] = rest.length > 1 ? rest : ["", ...rest];
  const text = before + over + after;
  const here = { text, from: before.length, to: before.length + over.length };
  const usable = USABLES[format];
  const what = usable.works.has(name) ? "work" : "result";
  const { of } = choicesOf(usable, what).find((one) => one.name === name) as Choice;
  const place = placeFor(here, what, format, usable);
  const change = putting(place, of);
  return {
    text: text.slice(0, change.from) + change.text + text.slice(change.to),
    over: text.slice(place.from, place.to),
  };
}

/** Before, after, and what the person is told that it takes the place of. */
type Row = readonly [before: string, after: string, over?: string];

function each(format: Format, name: string, rows: readonly Row[]): void {
  for (const [before, after, over = ""] of rows)
    test(JSON.stringify(before), () => {
      expect(put(before, name, format)).toEqual({ text: after, over });
    });
}

const AGE = "results.age.mean";

describe("a work in Markdown", () => {
  describe("stands by itself where no work is cited", () => {
    each("markdown", "tanaka2021", [
      ["As before|.", "As before[@tanaka2021]."],
      ["As before |.", "As before [@tanaka2021]."],
      ["|", "[@tanaka2021]"],
      ["As before |(Tanaka 2021)|.", "As before [@tanaka2021].", "(Tanaka 2021)"],
      ["[in 2020|]", "[in 2020[@tanaka2021]]"],
      ["[me@smith2020.org|]", "[me@smith2020.org[@tanaka2021]]"],
      ["As @smith2020.|", "As @smith2020.[@tanaka2021]"],
      ["**@smith2020**|", "**@smith2020**[@tanaka2021]"],
      ["^[See @smith2020.|]", "^[See @smith2020.[@tanaka2021]]"],
      ["[@smith2020] and | [@smith2020]", "[@smith2020] and [@tanaka2021] [@smith2020]"],
    ]);
  });

  describe("leaves a footnote or other brackets behind a citation as they are", () => {
    each("markdown", "tanaka2021", [
      ["As @smith2020|[^1].", "As @smith2020 [@tanaka2021] [^1]."],
      ["As @smith2020[^1]|.", "As @smith2020[^1] [@tanaka2021]."],
      ["As @smith2020 [p. 4|][^1].", "As @smith2020 [p. 4; @tanaka2021][^1]."],
      ["[@smith2020|][^1]", "[@smith2020; @tanaka2021][^1]"],
      ["[@smith2020]|[^1]", "[@smith2020; @tanaka2021][^1]"],
      ["[@smith2020][^1]|", "[@smith2020][^1] [@tanaka2021]"],
      ["|[@smith2020]|[^1]", "[@tanaka2021] [^1]", "[@smith2020]"],
      ["[@smith2020|][see text]", "[@smith2020; @tanaka2021][see text]"],
      ["@smith2020 [p. 4|][see text]", "@smith2020 [p. 4; @tanaka2021][see text]"],
    ]);
  });

  describe("is kept from brackets that would make a link of it, and from a footnote's sign", () => {
    each("markdown", "tanaka2021", [
      ["As before |(see text).", "As before [@tanaka2021] (see text)."],
      ["As before |[see text].", "As before [@tanaka2021] [see text]."],
      ["As before |{.a}.", "As before [@tanaka2021] {.a}."],
      ["As before |{{results.age.low}}.", "As before [@tanaka2021]{{results.age.low}}."],
      ["[see text]|.", "[see text] [@tanaka2021]."],
      ["As before^|.", "As before^ [@tanaka2021]."],
      ["As before\\|.", "As before\\ [@tanaka2021]."],
      ["As |before|(see text).", "As [@tanaka2021] (see text).", "before"],
      ["[@smith2020]|before|.", "[@smith2020] [@tanaka2021].", "before"],
    ]);
  });

  describe("joins the citation the cursor is in or beside", () => {
    each("markdown", "tanaka2021", [
      ["[@smith2020|]", "[@smith2020; @tanaka2021]"],
      ["[@smi|th2020]", "[@smith2020; @tanaka2021]"],
      ["[@smith2020.|]", "[@smith2020.; @tanaka2021]"],
      ["[@{smith2020}|]", "[@{smith2020}; @tanaka2021]"],
      ["[@{smith2020|}]", "[@{smith2020}; @tanaka2021]"],
      ["[@smith2020|]: so", "[@smith2020; @tanaka2021]: so"],
      ["So [@smith2020|]: so", "So [@smith2020; @tanaka2021]: so"],
      ["[@smith2020|]; so", "[@smith2020; @tanaka2021]; so"],
      ["[@smith2020|]{{results.age.mean}}", "[@smith2020; @tanaka2021]{{results.age.mean}}"],
      ["[@smith2020]|", "[@smith2020; @tanaka2021]"],
      ["|[@smith2020]", "[@tanaka2021; @smith2020]"],
      ["[|@smith2020]", "[@tanaka2021; @smith2020]"],
      ["[see @smith2020, p. |4]", "[see @smith2020, p. 4; @tanaka2021]"],
      ["[@smith2020, p. 4 |]", "[@smith2020, p. 4; @tanaka2021 ]"],
      ["[@nobody2020, p. 4|]", "[@nobody2020, p. 4; @tanaka2021]"],
      ["[see| @smith2020; @smith2020 ]", "[see @smith2020; @tanaka2021; @smith2020 ]"],
      ["[see\n@smith2020|]", "[see\n@smith2020; @tanaka2021]"],
      ["[-|@smith2020]", "[-@smith2020; @tanaka2021]"],
      ["[@smith2020; |@smith2020]", "[@smith2020; @tanaka2021; @smith2020]"],
      ["[@smith2020;| @smith2020]", "[@smith2020; @tanaka2021; @smith2020]"],
      ["[@smith2020; |]", "[@smith2020; @tanaka2021]"],
      ["[@smith2020;|]", "[@smith2020; @tanaka2021]"],
      ["[@smith2020; see |]", "[@smith2020; see @tanaka2021]"],
      ["[@smith2020; see|]", "[@smith2020; see @tanaka2021]"],
      ["[@smith2020; see |too]", "[@smith2020; see @tanaka2021 too]"],
    ]);
  });

  describe("joins one in the sentence, with its page", () => {
    each("markdown", "tanaka2021", [
      ["As @smith2020| says", "As @smith2020 [@tanaka2021] says"],
      ["As @smi|th2020 says", "As @smith2020 [@tanaka2021] says"],
      ["As @smith2020|.", "As @smith2020 [@tanaka2021]."],
      ["As @smith2020|(so)", "As @smith2020 [@tanaka2021] (so)"],
      ["@smith2020| [p. 4]", "@smith2020 [p. 4; @tanaka2021]"],
      ["@smith2020 |[p. 4]", "@smith2020 [p. 4; @tanaka2021]"],
      ["@smith2020  | [p. 4]", "@smith2020   [p. 4; @tanaka2021]"],
      ["@smith2020 [p. 4|]", "@smith2020 [p. 4; @tanaka2021]"],
      ["@smith2020 [|p. 4]", "@smith2020 [p. 4; @tanaka2021]"],
      ["@smith2020 [p. 4]|", "@smith2020 [p. 4; @tanaka2021]"],
      ["@smith2020\n[p. 4|]", "@smith2020\n[p. 4; @tanaka2021]"],
      ["@smith2020 [p. |4; @smith2020]", "@smith2020 [p. 4; @tanaka2021; @smith2020]"],
      ["@smith2020 [|]", "@smith2020 [@tanaka2021]"],
      ["@smith2020| [@smith2020]", "@smith2020 [@tanaka2021; @smith2020]"],
      ["[see @smith2020|](a.md)", "[see @smith2020 [@tanaka2021]](a.md)"],
      ["[see @smith2020|]{.a}", "[see @smith2020 [@tanaka2021]]{.a}"],
      ["\\[@smith2020|]", "\\[@smith2020 [@tanaka2021]]"],
      ["[a\n\n@smith2020|]", "[a\n\n@smith2020 [@tanaka2021]]"],
      // Of the paragraph before it, it has no page.
      ["@smith2020\n\n[p. 4|]", "@smith2020\n\n[p. 4[@tanaka2021]]"],
    ]);
  });

  describe("takes the place of a name that no work has", () => {
    each("markdown", "tanaka2021", [
      ["As before [@smi|].", "As before [@tanaka2021].", "smi"],
      ["As before [@|].", "As before [@tanaka2021]."],
      ["[@smith2020; @|]", "[@smith2020; @tanaka2021]"],
      ["[@nobody2020|]", "[@tanaka2021]", "nobody2020"],
      ["[@no|body2020, p. 4]", "[@tanaka2021, p. 4]", "nobody2020"],
      ["[@{nobody 2020|}]", "[@{nobody 2020}; @tanaka2021]"],
      ["[@{nobody|]", "[@tanaka2021]", "{nobody"],
      ["As @smi| says", "As @tanaka2021 says", "smi"],
      ["As @nobody2020|.", "As @tanaka2021.", "nobody2020"],
      ["As [@{no|body}].", "As [@tanaka2021].", "{nobody}"],
      // Out of its braces the letter behind it would be one of the key.
      ["@{nobody|}s so", "@{tanaka2021}s so", "nobody"],
      ["@nobody2020| [p. 4]", "@tanaka2021 [p. 4]", "nobody2020"],
    ]);
  });

  describe("takes the place of what is selected, and of all of a name", () => {
    each("markdown", "tanaka2021", [
      ["[@|nobody2020|]", "[@tanaka2021]", "nobody2020"],
      ["[@no|bod|y2020]", "[@tanaka2021]", "nobody2020"],
      ["As @|nobody2020| says", "As @tanaka2021 says", "nobody2020"],
      ["As |@smith2020| says", "As @tanaka2021 says", "@smith2020"],
      ["As |@{smith2020}|s so", "As @tanaka2021 s so", "@{smith2020}"],
      ["As @{|smith|2020}s so", "As @{tanaka2021}s so", "smith2020"],
      ["As |@smi|th2020 says", "As @tanaka2021 says", "@smith2020"],
      ["|@smith2020 [p. 4]|", "@tanaka2021", "@smith2020 [p. 4]"],
      ["@smi|th2020 [p.| 4]", "@tanaka2021", "@smith2020 [p. 4]"],
      ["@smith2020 [|p. 4|]", "@smith2020 [@tanaka2021]", "p. 4"],
      ["@smith2020 [p. |4|]", "@smith2020 [p.; @tanaka2021]", " 4"],
      ["|[@smith2020]|", "[@tanaka2021]", "[@smith2020]"],
      ["[|@smith2020|]", "[@tanaka2021]", "@smith2020"],
      ["[|@smith2020, p. 4|]", "[@tanaka2021]", "@smith2020, p. 4"],
      ["[@smith2020, |p. 4|]", "[@smith2020; @tanaka2021]", ", p. 4"],
      // What stands behind it would be a part of the key.
      ["[|@smith2020, pp. 3|-5]", "[@tanaka2021 -5]", "@smith2020, pp. 3"],
      ["[|@smith2020, |pp. 3]", "[@tanaka2021 pp. 3]", "@smith2020, "],
      ["[see| @smith2020|]", "[see @tanaka2021]", " @smith2020"],
      ["[-|@smith2020|]", "[-@tanaka2021]", "@smith2020"],
      ["[|@smith2020|, p. 4]", "[@tanaka2021, p. 4]", "@smith2020"],
      ["|@smith2020 [p. 4]|x", "@tanaka2021 x", "@smith2020 [p. 4]"],
      ["[@smith2020|; @smith2020|]", "[@smith2020; @tanaka2021]", "; @smith2020"],
      ["[|see| @smith2020]", "[@tanaka2021; @smith2020]", "see"],
      ["[|see |@smith2020]", "[@tanaka2021; @smith2020]", "see "],
      ["[@smith2020;| @smith2020|]", "[@smith2020; @tanaka2021]", " @smith2020"],
      ["a|s [@smi|th2020] says", "a[@tanaka2021] says", "s [@smith2020]"],
      ["n = |63|.4", "n = [@tanaka2021]", "63.4"],
      ["n = |{{results.age|.low}}.", "n = [@tanaka2021].", "{{results.age.low}}"],
    ]);
  });

  describe("goes behind a number or a value the cursor is in", () => {
    each("markdown", "tanaka2021", [
      ["n = 6|3.4.", "n = 63.4[@tanaka2021]."],
      ["n = {{results.age|.low}}.", "n = {{results.age.low}}[@tanaka2021]."],
    ]);
  });
});

test("a key with a mark in it keeps its braces, wherever it stands", () => {
  const key = "doi:10.1016/S0140-6736(20)30183-5";
  for (const [before, after] of [
    ["As |.", `As [@{${key}}].`],
    ["[@|]", `[@{${key}}]`],
    ["[@smith2020|]", `[@smith2020; @{${key}}]`],
    ["As |@smith2020|.", `As @{${key}}.`],
    ["As @{nobody|}s.", `As @{${key}}s.`],
  ] as const)
    expect(put(before, key, "markdown").text, before).toBe(after);
  expect(put(`[@{${key}}|]`, "tanaka2021", "markdown").text).toBe(`[@{${key}}; @tanaka2021]`);
  expect(put("\\cite{|}", key, "latex").text).toBe(`\\cite{${key}}`);
});

describe("a result in Markdown", () => {
  describe("stands where the cursor is, right against no number and no key", () => {
    each("markdown", AGE, [
      ["Aged | years.", "Aged {{results.age.mean}} years."],
      ["Aged |63.4| years.", "Aged {{results.age.mean}} years.", "63.4"],
      ["Aged |63.4|% or so", "Aged {{results.age.mean}}% or so", "63.4"],
      ["n = 5|", "n = 5 {{results.age.mean}}"],
      ["They were 5.|", "They were 5. {{results.age.mean}}"],
      ["They left.|", "They left. {{results.age.mean}}"],
      ["They left,| or so", "They left, {{results.age.mean}} or so"],
      ["|5 of them", "{{results.age.mean}} 5 of them"],
      ["n = |.5", "n = {{results.age.mean}} .5"],
      ["n = |n = |5", "n = {{results.age.mean}} 5", "n = "],
      ["{{results.age.low}}|", "{{results.age.low}} {{results.age.mean}}"],
      ["|{{results.age.low}}", "{{results.age.mean}} {{results.age.low}}"],
      ["{{results.age.low}}–|", "{{results.age.low}}–{{results.age.mean}}"],
      ["As @smith2020| says", "As @smith2020 {{results.age.mean}} says"],
      ["As @nobody| says", "As @nobody {{results.age.mean}} says"],
      ["|@smith2020", "{{results.age.mean}} @smith2020"],
      ["[@smith2020, |]", "[@smith2020, {{results.age.mean}}]"],
    ]);
  });

  describe("cuts no citation in two", () => {
    each("markdown", AGE, [
      ["[@smi|th2020]", "[@smith2020 {{results.age.mean}}]"],
      ["@smith2020 |[p. 4]", "@smith2020 [p. 4] {{results.age.mean}}"],
      ["[@smith2020, p. |4|]", "[@smith2020, p. {{results.age.mean}}]", "4"],
      ["a|s [@smi|th2020] says", "a{{results.age.mean}} says", "s [@smith2020]"],
    ]);
  });

  describe("takes the place of a name that is there or was begun", () => {
    each("markdown", AGE, [
      ["Aged {{|", "Aged {{results.age.mean}}"],
      ["Aged {{age| years.", "Aged {{results.age.mean}} years.", "age"],
      ["Aged {{mean age| years.", "Aged {{results.age.mean}} years.", "mean age"],
      ["Aged {{res|ults.n. So", "Aged {{results.age.mean}}. So", "results.n"],
      ["Aged {{|years.", "Aged {{results.age.mean}} years."],
      ["Aged {{|}} years.", "Aged {{results.age.mean}} years."],
      ["Aged {{age|} years.", "Aged {{results.age.mean}} years.", "age}"],
      ["Aged {{results.age.low|}} years.", "Aged {{results.age.mean}} years.", "results.age.low"],
      ["Aged {{ re|sults.n }} years.", "Aged {{ results.age.mean }} years.", "results.n"],
      ["Aged {|{results.n}} years.", "Aged {{results.age.mean}} years.", "results.n"],
      ["Aged {{|results.n|}} years.", "Aged {{results.age.mean}} years.", "results.n"],
      ["Aged {{results.|n|}} years.", "Aged {{results.age.mean}} years.", "results.n"],
      ["Aged |{{results.n}}| years.", "Aged {{results.age.mean}} years.", "{{results.n}}"],
      ["Ag|ed {{results|.n}} years.", "Ag{{results.age.mean}} years.", "ed {{results.n}}"],
    ]);
  });

  describe("takes the place of a whole number", () => {
    each("markdown", AGE, [
      ["Aged |63|.4 years.", "Aged {{results.age.mean}} years.", "63.4"],
      ["Aged 63.|4| years.", "Aged {{results.age.mean}} years.", "63.4"],
      ["Aged 6|3.4 years.", "Aged {{results.age.mean}} years.", "63.4"],
      ["|Aged 63|.4 years.", "{{results.age.mean}} years.", "Aged 63.4"],
      ["n = |1|,234.", "n = {{results.age.mean}}.", "1,234"],
      ["n = |1|\u202f234.", "n = {{results.age.mean}}.", "1\u202f234"],
      ["p = .|05|.", "p = {{results.age.mean}}.", ".05"],
      ["p < 2.5e|-3|.", "p < {{results.age.mean}}.", "2.5e-3"],
      ["by -|3|.2 or", "by {{results.age.mean}} or", "-3.2"],
      ["by −|3|.2 or", "by {{results.age.mean}} or", "−3.2"],
      ["(-|3|.2)", "({{results.age.mean}})", "-3.2"],
      ["|10|.5mg", "{{results.age.mean}}mg", "10.5"],
      // Japanese and Chinese have no space before a number.
      ["平均|63|.4歳", "平均{{results.age.mean}}歳", "63.4"],
      ["差は−|3|.2点", "差は{{results.age.mean}}点", "−3.2"],
      ["平均|６３|．４歳", "平均{{results.age.mean}}歳", "６３．４"],
      ["平均６|３．４歳", "平均{{results.age.mean}}歳", "６３．４"],
      ["the end.|05| so", "the end. {{results.age.mean}} so", "05"],
      // The dash of a span of numbers is no sign, nor is that of a name.
      ["3-|5|.2", "3-{{results.age.mean}}", "5.2"],
      ["{{results.n}}-|5|.2", "{{results.n}}-{{results.age.mean}}", "5.2"],
      ["COVID-|1|9", "COVID-{{results.age.mean}}", "19"],
      ["In |2020|, 5", "In {{results.age.mean}}, 5", "2020"],
      // Two numbers with no space between them, and one as it is written in many countries.
      ["(|63|.4,70.2)", "({{results.age.mean}},70.2)", "63.4"],
      ["(63.4,|70|.2)", "(63.4, {{results.age.mean}})", "70.2"],
      ["(|0|.012,0.034)", "({{results.age.mean}},0.034)", "0.012"],
      ["(|63|.4,70)", "({{results.age.mean}},70)", "63.4"],
      ["（|６３|．４，７０．２）", "（{{results.age.mean}}，７０．２）", "６３．４"],
      ["(.|05|,0.06)", "({{results.age.mean}},0.06)", ".05"],
      ["No.|1|,234 of", "No. {{results.age.mean}} of", "1,234"],
      ["n = |1|.234,56.", "n = {{results.age.mean}}.", "1.234,56"],
      ["n = |1|,234.56.", "n = {{results.age.mean}}.", "1,234.56"],
      // The digits of a key and those behind it are no number.
      ["@smith2020,5|0|", "@smith2020, {{results.age.mean}}", "50"],
    ]);
  });
});

describe("a work in LaTeX", () => {
  describe("stands by itself where no work is cited", () => {
    each("latex", "tanaka2021", [
      ["As before |.", "As before \\cite{tanaka2021}."],
      ["As before |(Tanaka 2021)|.", "As before \\cite{tanaka2021}.", "(Tanaka 2021)"],
      ["[see @smith2020|]", "[see @smith2020\\cite{tanaka2021}]"],
      ["n = 6|3.4.", "n = 63.4\\cite{tanaka2021}."],
      ["n = |63|.4.", "n = \\cite{tanaka2021}.", "63.4"],
      ["n = \\mg{results|.n}.", "n = \\mg{results.n}\\cite{tanaka2021}."],
      ["n = \\mg{|results.n|}.", "n = \\cite{tanaka2021}.", "\\mg{results.n}"],
    ]);
  });

  describe("stands among the keys of the citation the cursor is in or beside", () => {
    each("latex", "tanaka2021", [
      ["\\cite{smith2020|}", "\\cite{smith2020,tanaka2021}"],
      ["\\cite{smi|th2020}", "\\cite{smith2020,tanaka2021}"],
      ["\\cite{smith2020 |}", "\\cite{smith2020,tanaka2021 }"],
      ["\\cite{smith2020,|}", "\\cite{smith2020,tanaka2021}"],
      ["\\cite{smith2020, |}", "\\cite{smith2020, tanaka2021}"],
      ["\\cite{|smith2020}", "\\cite{tanaka2021,smith2020}"],
      ["\\cite{|, smith2020}", "\\cite{tanaka2021, smith2020}"],
      ["\\cite{smith2020|, smith2020}", "\\cite{smith2020,tanaka2021, smith2020}"],
      ["\\cite{smith2020,\n  smith2020|}", "\\cite{smith2020,\n  smith2020,tanaka2021}"],
      [
        "\\cite{smith2020,% the first, of two\n  |}",
        "\\cite{smith2020,% the first, of two\n  tanaka2021}",
      ],
      ["\\citep[see][p. 4]{smith2020|}", "\\citep[see][p. 4]{smith2020,tanaka2021}"],
      ["\\citep[see][p. |4]{smith2020}", "\\citep[see][p. 4]{smith2020,tanaka2021}"],
      ["\\cit|e{smith2020}", "\\cite{smith2020,tanaka2021}"],
      ["\\cite|{smith2020}", "\\cite{smith2020,tanaka2021}"],
      ["\\cite|{}", "\\cite{tanaka2021}"],
      ["\\cite{smith2020}|", "\\cite{smith2020,tanaka2021}"],
      ["|\\cite{smith2020}", "\\cite{tanaka2021,smith2020}"],
      ["\\cite{smith2020|", "\\cite{smith2020,tanaka2021}"],
      ["\\cite{smith2020,% on|e\n smith2020}", "\\cite{smith2020,% one\ntanaka2021, smith2020}"],
      ["\\cite{smith2020% on|e\n}", "\\cite{smith2020,tanaka2021% one\n}"],
      ["\\cite{smith2020 | smith2020}", "\\cite{smith2020,tanaka2021,  smith2020}"],
    ]);
  });

  describe("takes the place of a name that no work has", () => {
    each("latex", "tanaka2021", [
      ["\\cite{|}", "\\cite{tanaka2021}"],
      ["\\cite{smi|}", "\\cite{tanaka2021}", "smi"],
      ["\\cite{no|body2020, smith2020}", "\\cite{tanaka2021, smith2020}", "nobody2020"],
      ["\\cite{smith2020,\nnobody|}", "\\cite{smith2020,\ntanaka2021}", "nobody"],
      ["\\cite{on visits|}", "\\cite{tanaka2021}", "on visits"],
      ["\\cite{smith2020 smi|}", "\\cite{smith2020 ,tanaka2021}", "smi"],
      ["\\cite{smi| smith2020}", "\\cite{tanaka2021, smith2020}", "smi"],
      ["\\cite{smi| says", "\\cite{tanaka2021} says", "smi"],
      ["\\cite{|", "\\cite{tanaka2021}"],
      ["\\footnote{See \\cite{smi|.}", "\\footnote{See \\cite{tanaka2021}.}", "smi"],
      [
        "\\footnote{See \\cite{smi| and so on.}",
        "\\footnote{See \\cite{tanaka2021} and so on.}",
        "smi",
      ],
      ["\\footnote{See \\cite{smi|}.}", "\\footnote{See \\cite{tanaka2021}.}", "smi"],
      [
        "\\footnote{See \\cite{smi|, as said.}",
        "\\footnote{See \\cite{tanaka2021}, as said.}",
        "smi",
      ],
      ["\\cite{smi|, smith2020", "\\cite{tanaka2021, smith2020", "smi"],
      // The brace that is there closes one of the two, and which is not for a choice to say.
      ["\\footnote{See \\cite{smith2020|}", "\\footnote{See \\cite{smith2020,tanaka2021}"],
      [
        "\\footnote{See \\cite{on visits. smi|}",
        "\\footnote{See \\cite{tanaka2021}",
        "on visits. smi",
      ],
      // The person went on from this one, so it is not what they look for.
      ["\\cite{nobody |}", "\\cite{nobody,tanaka2021 }"],
    ]);
  });

  describe("takes the place of what is selected, and of all of a name", () => {
    each("latex", "tanaka2021", [
      ["\\cite{|smith2020|}", "\\cite{tanaka2021}", "smith2020"],
      ["\\cite{sm|ith|2020}", "\\cite{tanaka2021}", "smith2020"],
      ["\\footnote{See \\cite{|smith2020|}", "\\footnote{See \\cite{tanaka2021}", "smith2020"],
      ["\\cite{smith2020, |smith2020|}", "\\cite{smith2020, tanaka2021}", "smith2020"],
      ["\\cite{smith2020|, smith2020|}", "\\cite{smith2020,tanaka2021}", ", smith2020"],
      ["\\cite{|smith2020, |smith2020}", "\\cite{tanaka2021,smith2020}", "smith2020, "],
      ["\\cite{|smith2020|, smith2020}", "\\cite{tanaka2021, smith2020}", "smith2020"],
      ["\\cite{a,% o|ne, two\n b|, c}", "\\cite{a,tanaka2021, c}", "% one, two\n b"],
      ["|\\cite{smith2020}|", "\\cite{tanaka2021}", "\\cite{smith2020}"],
      ["|\\cite|{smith2020}", "\\cite{tanaka2021}", "\\cite{smith2020}"],
      ["\\cite[p. |4|]{smith2020}", "\\cite{tanaka2021}", "\\cite[p. 4]{smith2020}"],
      ["a|s \\cite{smi|th2020} says", "a\\cite{tanaka2021} says", "s \\cite{smith2020}"],
    ]);
  });
});

describe("a result in LaTeX", () => {
  each("latex", AGE, [
    ["Aged | years.", "Aged \\mg{results.age.mean} years."],
    ["Aged \\mg{|} years.", "Aged \\mg{results.age.mean} years."],
    ["Aged \\mg{|", "Aged \\mg{results.age.mean}"],
    ["Aged \\mg{age| years.", "Aged \\mg{results.age.mean} years.", "age"],
    ["Aged \\mg{mean age|} years.", "Aged \\mg{results.age.mean} years.", "mean age"],
    ["Aged \\mg{results.n|} years.", "Aged \\mg{results.age.mean} years.", "results.n"],
    ["Aged \\mg{|results.n|} years.", "Aged \\mg{results.age.mean} years.", "results.n"],
    ["Aged \\m|g{results.n} years.", "Aged \\mg{results.age.mean} years.", "results.n"],
    ["Aged \\mg[1]{results.n|} years.", "Aged \\mg[1]{results.age.mean} years.", "results.n"],
    ["Aged |\\mg{results.n}| years.", "Aged \\mg{results.age.mean} years.", "\\mg{results.n}"],
    ["\\textbf{\\mg{results.n|}}", "\\textbf{\\mg{results.age.mean}}", "results.n"],
    ["\\footnote{They were \\mg{age|.}", "\\footnote{They were \\mg{results.age.mean}.}", "age"],
    ["\\mg{results.n}|", "\\mg{results.n} \\mg{results.age.mean}"],
    ["n = 5|", "n = 5 \\mg{results.age.mean}"],
    ["Aged |63|.4 years.", "Aged \\mg{results.age.mean} years.", "63.4"],
    ["n = |1|\\,234.", "n = \\mg{results.age.mean}.", "1\\,234"],
    ["n = $-|3|{,}2$", "n = $\\mg{results.age.mean}$", "-3{,}2"],
    ["\\cite{smi|th2020}", "\\cite{smith2020} \\mg{results.age.mean}"],
    ["\\cite{|smith2020|}", "\\mg{results.age.mean}", "\\cite{smith2020}"],
    ["\\cite[p. |]{smith2020}", "\\cite[p. \\mg{results.age.mean}]{smith2020}"],
    ["\\cite[p. |4|]{smith2020}", "\\cite[p. \\mg{results.age.mean}]{smith2020}", "4"],
  ]);
});

test("only the paragraphs it is in are read, of a text of any length", () => {
  const around = (marked: string) => `First @a.\n\n${marked}\n \t\n[@b] and\n\nLast.\n`;
  for (const [format, before, after] of [
    ["markdown", "One\n[@smith2020|] two\nthree", "One\n[@smith2020; @tanaka2021] two\nthree"],
    ["markdown", "One @smith2020|", "One @smith2020 [@tanaka2021]"],
    ["markdown", "|", "[@tanaka2021]"],
    ["markdown", "One |two.\n\nAnd @smi|th2020 so", "One [@tanaka2021] so"],
    ["latex", "One\n\\cite{smith2020,\n a|} two", "One\n\\cite{smith2020,\n tanaka2021} two"],
  ] as const)
    expect(put(around(before), "tanaka2021", format).text).toBe(around(after));
  expect(put("\n|", "tanaka2021", "markdown").text).toBe("\n[@tanaka2021]");
  expect(put("|\n", "tanaka2021", "markdown").text).toBe("[@tanaka2021]\n");
  // As long as a book, and all of it is selected: a window that stands still would be closed.
  const long = "Aged {{results.n}} (6.4), as before [@smith2020, p. 4] and @a [p. 3].\n\n".repeat(
    4_000,
  );
  const began = performance.now();
  expect(put(`|${long}|`, AGE, "markdown").text).toBe("{{results.age.mean}}");
  expect(put(`${long}|`, AGE, "markdown").text).toBe(`${long}{{results.age.mean}}`);
  expect(performance.now() - began).toBeLessThan(3_000);
});

test("a name is looked for only among those of its own kind", () => {
  // `results.n` is the name of no work.
  expect(put("[@results.n|]", "tanaka2021", "markdown").text).toBe("[@tanaka2021]");
  expect(put("[@table.baseline|]", "tanaka2021", "markdown").over).toBe("table.baseline");
});
