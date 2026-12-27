import { expect, test } from "vitest";
import { Lines } from "../../src/findings/lines.ts";

const TEXT = "# 結果 😀\n\n  Of 😀 120 (n = 45), some.  \nno end";
const lines = new Lines(TEXT);
const words = (line: number, first: number | null, last: number | null) => {
  const span = lines.span({ line, first, last });
  return span && TEXT.slice(span.from, span.to);
};

test("the words of a finding are found by their characters, as the engine counts them", () => {
  expect(words(3, 8, 10)).toBe("120");
  expect(words(1, 3, 4)).toBe("結果");
  expect(words(1, 6, 6)).toBe("😀");
  expect(words(4, 4, 6)).toBe("end");
});

test("with no last character known it is the word there, and with none at all the line", () => {
  expect(words(3, 17, null)).toBe("45");
  expect(words(3, 22, null)).toBe("some");
  expect(words(4, 4, null)).toBe("end");
  expect(words(3, 11, null)).toBe("");
  expect(words(3, null, null)).toBe("Of 😀 120 (n = 45), some.");
  expect(words(2, null, null)).toBe("");
});

test("nothing is made of a line there is not, and of a column past its end the end is", () => {
  expect(words(5, 1, 2)).toBeNull();
  expect(words(0, 1, 2)).toBeNull();
  expect(lines.span({ line: 4, first: 40, last: 41 })).toEqual({
    from: TEXT.length,
    to: TEXT.length,
  });
});

test("what the language server counts is counted as the check does", () => {
  // Its line 2 has 😀 before the number, which it counts twice.
  expect(lines.onLine(2, 8, 11)).toEqual({ line: 3, first: 8, last: 10 });
  expect(lines.onLine(2, 8, 8)).toEqual({ line: 3, first: 8, last: 8 });
  expect(lines.onLine(9, 1, 2)).toEqual({ line: 10, first: 1, last: 1 });
});
