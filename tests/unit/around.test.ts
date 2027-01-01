import { expect, test } from "vitest";
import { aroundIn, isSameAround } from "../../src/write/around.ts";

const TEXT = "# Methods\n\nWe read it. We counted it,\nand then again.\n\nThe rest.\n";

test("the paragraph of a passage is what stands between two empty lines", () => {
  expect(aroundIn(TEXT, "We counted")).toEqual({
    before: "We read it. ",
    after: " it,\nand then again.",
  });
  expect(aroundIn(TEXT, "# Methods")).toEqual({ before: "", after: "" });
  expect(aroundIn(TEXT, "The rest.")).toEqual({ before: "", after: "" });
  // A line with spaces alone is empty to who reads it.
  expect(aroundIn("One.\n \t\nTwo words.\n  \nThree.", "Two")).toEqual({
    before: "",
    after: " words.",
  });
});

test("where it stands twice, or nowhere, which is meant is not known", () => {
  expect(aroundIn(TEXT, "We")).toBeNull();
  expect(aroundIn(TEXT, "They")).toBeNull();
});

test("a long paragraph is cut on both sides, between words, and never in half a character", () => {
  const long = "letter ".repeat(300);
  const around = aroundIn(`${long}HERE ${long}`, "HERE");
  expect(around?.before).toMatch(/^… letter( letter)* $/);
  expect(around?.after).toMatch(/^ letter( letter)*…$/);
  expect(around?.before.length).toBeLessThan(610);
  expect(around?.after.length).toBeLessThan(610);
  // Nowhere a space, as in Japanese, and letters of two halves.
  const plain = aroundIn(`${"𠮷".repeat(500)}a${"𠮷".repeat(500)}`, "a");
  expect(plain?.before).toMatch(/^…/);
  expect(plain?.after).toMatch(/…$/);
  expect([plain?.before, plain?.after].every((one) => one?.isWellFormed())).toBe(true);
});

test("two are the same where both sides are", () => {
  const one = { before: "a", after: "b" };
  expect(isSameAround(one, { ...one })).toBe(true);
  expect(isSameAround(one, { ...one, after: "c" })).toBe(false);
  expect(isSameAround(one, { ...one, before: "c" })).toBe(false);
  expect(isSameAround(one, null)).toBe(false);
  expect(isSameAround(null, null)).toBe(true);
});
