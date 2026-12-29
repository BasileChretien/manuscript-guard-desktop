import { describe, expect, test } from "vitest";
import { wordsIn } from "../../src/write/words.ts";

/** Where these words stand in the text, as they are written there. */
const found = (words: string, text: string, codes: Parameters<typeof wordsIn>[2] = () => []) =>
  wordsIn(text, words, codes).map(({ from, to }) => text.slice(from, to));

describe("words that an answer says the text has are found in it", () => {
  test("as they are written, each time they are there, and nothing where they are not", () => {
    const text = "We counted. Then we counted.\n";
    expect(found("counted.", text)).toEqual(["counted.", "counted."]);
    expect(wordsIn(text, "counted.", () => [])[1]).toEqual({ from: 20, to: 28 });
    expect(found("we asked", text)).toEqual([]);
    // A capital can be all that was changed.
    expect(found("we Counted", text)).toEqual([]);
  });

  test("over the end of a line, and with other spaces than the text has", () => {
    expect(found("A case was any adult.", "A case\r\nwas  any\u00a0adult.")).toEqual([
      "A case\r\nwas  any\u00a0adult.",
    ]);
    expect(found("  any adult.\n", "was any adult. They")).toEqual(["any adult."]);
  });

  test("with the quotation marks, the dashes and the raised letters of a printed page", () => {
    expect(found("the “first” 3–5 days’ rest", `the "first" 3--5 days' rest`)).toHaveLength(1);
    expect(found("10² mg", "10^2^ mg")).toEqual(["10^2^ mg"]);
    expect(found("H2O", "H~2~O")).toEqual(["H~2~O"]);
  });

  test("in words that the text makes strong or slanted, and beside a sign it escapes", () => {
    expect(found("in vivo, and only there", "*in vivo*, and **only** there")).toEqual([
      "in vivo*, and **only** there",
    ]);
    expect(found("P* was 3", String.raw`P\* was 3`)).toEqual([String.raw`P\* was 3`]);
  });

  test("where the text has the code of a value, which is shown there", () => {
    const text = "The mean was {{results.age.mean}} years [@doe2020].";
    const codes = (one: string) =>
      one === text
        ? [
            { from: 13, to: 33, shows: "63.4" },
            { from: 41, to: 49, shows: "Doe 2020" },
          ]
        : [];
    expect(found("was 63.4 years", text, codes)).toEqual(["was {{results.age.mean}} years"]);
    // Half a value cannot be selected.
    expect(found("mean was 63", text, codes)).toEqual(["mean was {{results.age.mean}}"]);
    expect(found("was 63.5 years", text, codes)).toEqual([]);
    // An answer may write the code itself, which is shown as the same.
    const same = (one: string) =>
      one === text ? codes(text) : [{ from: 4, to: 24, shows: "63.4" }];
    expect(found("was {{results.age.mean}} years", text, same)).toHaveLength(1);
  });

  test("in any writing, and a sign of two halves is one", () => {
    expect(found("女性は半数。", "# 結果\n\n女性は半数。\n")).toEqual(["女性は半数。"]);
    expect(found("𝛽 was", "The 𝛽 was")).toEqual(["𝛽 was"]);
  });

  test("and words that say nothing are nowhere", () => {
    expect(found("", "We counted.")).toEqual([]);
    expect(found(" * \n", "We * counted.")).toEqual([]);
  });
});
