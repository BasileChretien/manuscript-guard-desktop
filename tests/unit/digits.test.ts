import { expect, test } from "vitest";
import { wholeNumber } from "../../src/commands/digits.ts";

test("the ten digits of every script are read as what they are", () => {
  const all = Array.from({ length: 0x20000 }, (_, code) => code)
    .filter((code) => code < 0xd800 || code > 0xdfff)
    .map((code) => String.fromCodePoint(code))
    .filter((one) => /^\p{Nd}$/u.test(one));
  expect(all.length).toBeGreaterThan(600);
  // They stand in tens, from 0 to 9.
  expect(all.map(wholeNumber)).toEqual(all.map((_, at) => at % 10));
});
