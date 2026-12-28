import { expect, test } from "vitest";
import { codesIn, commentsIn } from "../../src/write/codes.ts";
import { readUsable, type Usable } from "../../src/write/usable.ts";
import { USABLE } from "../support/usable.ts";

const usable = readUsable(USABLE) as Usable;
/** Each code that is found, as it is written, and what is shown there. */
const found = (text: string) =>
  codesIn(text, usable).map(({ from, to, shows }) => [text.slice(from, to), shows]);

test("a result is shown as its value, wherever the text names it", () => {
  expect(found("Mean {{results.age.mean}} (from {{ results.age.low }}).")).toEqual([
    ["{{results.age.mean}}", "63.4"],
    ["{{ results.age.low }}", "61.9"],
  ]);
  expect(found("平均年齢は{{results.age.mean}}歳であった。")).toEqual([
    ["{{results.age.mean}}", "63.4"],
  ]);
  expect(found("{{lit.age.mean}}{{num.table.baseline}}")).toEqual([
    ["{{lit.age.mean}}", "58.2"],
    ["{{num.table.baseline}}", "1"],
  ]);
});

test("what the engine does not list stays as it is written", () => {
  for (const text of [
    ...[
      "{{results.age.meen}}",
      "{{results.age.mean}",
      "{results.age.mean}",
      "{{RESULTS.age.mean}}",
    ],
    ...["{{}}", "results.age.mean", "@nobody2020", "[@nobody2020]", "{{results.age.mean.}}"],
  ]) {
    expect(found(text)).toEqual([]);
  }
});

test("a table says its number and its title, and one with neither stays a code", () => {
  expect(found("{{table.baseline}}")).toEqual([["{{table.baseline}}", "Table 1: Who took part"]]);
  expect(found("{{figure.flow}}")).toEqual([]);
});

test("a step prints nothing, and is shown by its name, so that nobody deletes it unseen", () => {
  expect(found("We fitted it.{{method.model}}")).toEqual([["{{method.model}}", "method.model"]]);
});

test("a work is shown by its authors and year, and the rest of its citation stays", () => {
  const smith = ["@smith2020", "Smith and Ito, 2020"];
  expect(found("as before [@smith2020].")).toEqual([smith]);
  expect(found("[see @smith2020, p. 4; -@tanaka2021]")).toEqual([
    smith,
    ["@tanaka2021", "田中, 2021"],
  ]);
  // What ends a sentence is not of the key.
  expect(found("As in @smith2020. And @smith2020: so.")).toEqual([smith, smith]);
  expect(found("@{doi:10.1016/S0140-6736(20)30183-5}")).toEqual([
    ["@{doi:10.1016/S0140-6736(20)30183-5}", "Huang et al., 2020"],
  ]);
  expect(found("@{smith2020}さん")).toEqual([["@{smith2020}", "Smith and Ito, 2020"]]);
});

test("results and works are given in the order of the text, as the editor needs them", () => {
  expect(found("[@smith2020] {{results.age.mean}} @tanaka2021")).toEqual([
    ["@smith2020", "Smith and Ito, 2020"],
    ["{{results.age.mean}}", "63.4"],
    ["@tanaka2021", "田中, 2021"],
  ]);
});

test("an address is no citation, nor is a longer key the shorter one", () => {
  for (const text of [
    ...["write to name@smith2020", "x.@smith2020", "`@smith2020`", "\\@smith2020"],
    ...["@smith2020b", "@smith2020は", "@{ smith2020 }", "@smith2020-1"],
  ]) {
    expect(found(text)).toEqual([]);
  }
  // After an ellipsis it is one.
  expect(found("so...@smith2020")).toHaveLength(1);
});

const hidden = (text: string, isCode: (at: number) => boolean = () => false) =>
  commentsIn(text, isCode).map(({ from, to }) => text.slice(from, to));

test("a comment goes to its end, past an empty line, and what follows it on its line is none", () => {
  expect(hidden("<!-- check --> The mean. <!-- a\n\nb --> So.")).toEqual([
    "<!-- check -->",
    "<!-- a\n\nb -->",
  ]);
  expect(hidden("<!-- `a --> `<!-- b -->")).toEqual(["<!-- `a -->", "<!-- b -->"]);
  // In one, another begins none.
  expect(hidden("<!-- a <!-- b --> c -->")).toEqual(["<!-- a <!-- b -->"]);
});

test("what the build prints is no comment, though it begins like one", () => {
  for (const text of [
    ...["<!-- with no end", "\\<!-- a -->", "<!--> a -->", "<!---> a -->"],
    ...["<!-- a -- > b -->", "<!-- a --!> b -->"],
  ]) {
    expect(hidden(text), text).toEqual([]);
  }
  expect(hidden("\\\\<!-- a -->")).toEqual(["<!-- a -->"]);
  const code = "`<!--` is 5. <!-- a -->";
  expect(hidden(code, (at) => at < 6)).toEqual(["<!-- a -->"]);
  // One that begins nothing hides no other.
  expect(hidden("<!-- a --!> <!-- b -->")).toEqual(["<!-- b -->"]);
});
