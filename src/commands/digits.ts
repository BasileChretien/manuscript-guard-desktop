// A number as a person types it. A keyboard gives the digits of its own script, such as ９０
// or ٩٠, and they are the same number.

const DIGIT = /^\p{Nd}$/u;

/** The whole number a text is, or `null` where it is none. */
export const wholeNumber = (text: string): number | null => numberLike(/^[+-]?\d+$/, text);

/** The number a text is, whole or with decimals, or `null` where it is none. The decimals come after a
 * point: a comma is what many write for it, and what others write between the thousands. */
export function anyNumber(text: string): number | null {
  const found = numberLike(/^[+-]?\d+(\.\d+)?$/, text.replace("٫", "."));
  return found !== null && Number.isFinite(found) ? found : null;
}

function numberLike(shape: RegExp, text: string): number | null {
  const plain = text
    .trim()
    .normalize("NFKC")
    .replace(/\p{Nd}/gu, digit);
  // Normalized, ² would be a 2.
  return shape.test(plain) && !/\p{No}/u.test(text) ? Number(plain) : null;
}

/** The digits of a script stand in a row, from its 0 to its 9, or in several such rows. */
function digit(one: string): string {
  const code = one.codePointAt(0) ?? 0;
  let before = 0;
  while (DIGIT.test(String.fromCodePoint(code - before - 1))) before += 1;
  return String(before % 10);
}
