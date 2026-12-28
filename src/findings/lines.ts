// Where on its line the words of a finding stand. `check --json` counts lines and columns from 1, and a
// column in characters. The language server counts both from 0, and a column in the halves in which
// JavaScript and the editor count too, of which 😀 has two.

/** A line of a text and the words on it, as `check --json` counts them: the first character and the last,
 * each `null` where it is not known. */
export interface OnLine {
  line: number;
  first: number | null;
  last: number | null;
}

/** Some of a text, as the editor counts. */
export interface Span {
  from: number;
  to: number;
}

/** A text by its lines, which end at a line feed and nowhere else, as for the engine and the editor. */
export class Lines {
  readonly text: string;
  readonly #starts: readonly number[];

  constructor(text: string) {
    this.text = text;
    const starts = [0];
    for (let end = text.indexOf("\n"); end >= 0; end = text.indexOf("\n", end + 1)) {
      starts.push(end + 1);
    }
    this.#starts = starts;
  }

  /** Where these words are. With no first character known, it is all that is written on the line. With
   * no last one, it is the word that begins there. A line there is not is none. */
  span({ line, first, last }: OnLine): Span | null {
    const start = this.#starts[line - 1];
    if (start === undefined) return null;
    const words = this.#line(line - 1);
    if (first === null) {
      const from = start + words.length - words.trimStart().length;
      return { from, to: Math.max(from, start + words.trimEnd().length) };
    }
    const from = units(words, first - 1);
    const to = last === null ? from + wordAt(words, from) : units(words, last);
    return { from: start + from, to: start + Math.max(from, to) };
  }

  /** The words from here to there on this line, counted as the language server counts. */
  onLine(line: number, start: number, end: number): OnLine {
    const words = this.#line(line);
    const first = characters(words.slice(0, start)) + 1;
    return { line: line + 1, first, last: Math.max(first, characters(words.slice(0, end))) };
  }

  /** Where this is in the text, counted as the language server counts, or `null` where it is not in it. */
  offset({ line, character }: { line: number; character: number }): number | null {
    const start = this.#starts[line];
    return start === undefined || character > this.#line(line).length ? null : start + character;
  }

  /** The other way: the line this place is on, and how far on it. */
  place(offset: number): { line: number; character: number } {
    const next = this.#starts.findIndex((start) => start > offset);
    const line = (next < 0 ? this.#starts.length : next) - 1;
    return { line, character: offset - (this.#starts[line] ?? 0) };
  }

  #line(at: number): string {
    const [start, next] = [this.#starts[at], this.#starts[at + 1]];
    if (start === undefined) return "";
    return this.text.slice(start, next === undefined ? undefined : next - 1);
  }
}

const characters = (words: string): number => [...words].length;

/** How many halves this many characters have. */
function units(words: string, count: number): number {
  let at = 0;
  for (let left = count; left > 0 && at < words.length; left--) {
    at += (words.codePointAt(at) ?? 0) > 0xffff ? 2 : 1;
  }
  return at;
}

/** How long the word is that begins there, without a mark that only follows it. */
const wordAt = (words: string, from: number): number =>
  /^\S+?(?=[,;:.)\]]*(\s|$))/.exec(words.slice(from))?.[0].length ?? 0;
