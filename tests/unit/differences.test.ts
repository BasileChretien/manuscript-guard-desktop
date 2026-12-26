import { describe, expect, test } from "vitest";
import { type Difference, differences } from "../../src/write/differences.ts";

/** Numbers that look like chance and are the same at each run. */
function chance(seed: number) {
  let at = seed;
  return (below: number) => {
    at = (at * 48271) % 2147483647;
    return at % below;
  };
}

/** The text these make of this one. They are in order, and none goes over another. */
function made(was: string, pieces: Difference[]): string {
  let text = "";
  let done = 0;
  for (const { from, to, insert } of pieces) {
    expect(from).toBeGreaterThanOrEqual(done);
    expect(to).toBeGreaterThanOrEqual(from);
    text += was.slice(done, from) + insert;
    done = to;
  }
  return text + was.slice(done);
}

describe("what differs", () => {
  test("makes the one text of the other, exactly", () => {
    const next = chance(7);
    const text = () => Array.from({ length: next(14) }, () => "ab \n\n😀歳\r"[next(9)]).join("");
    for (let time = 0; time < 5000; time++) {
      const [was, now] = [text(), text()];
      expect(made(was, differences(was, now))).toBe(now);
    }
  });

  test("is nothing between a text and itself", () => {
    for (const text of ["", "\n", "One.\n\nTwo.\n"]) expect(differences(text, text)).toEqual([]);
  });

  test("is only the word, where a word was changed", () => {
    expect(differences("One.\n\nOf 120 patients.\n", "One.\n\nOf 121 patients.\n")).toEqual([
      { from: 11, to: 12, insert: "1" },
    ]);
  });

  test("is whole lines, where a paragraph was put before one that begins like it", () => {
    const [first, new_, second] = ["First.\n\n", "The new one.\n\n", "The second.\n"];
    expect(differences(first + second, first + new_ + second)).toEqual([
      { from: first.length, to: first.length, insert: new_ },
    ]);
    // And where that one was changed as well: what it begins with is left alone.
    const now = `${first}${new_}The second, longer.\n`;
    const pieces = differences(first + second, now);
    expect(made(first + second, pieces)).toBe(now);
    const at = first.length;
    expect(pieces.filter(({ from }) => from > at && from < at + "The second".length)).toEqual([]);
  });

  /** Papers of the same few words, whose paragraphs all begin with the same one. That one is nowhere
   * else, and they are long enough that one that was changed is closer to itself than to another. */
  function papers(seed: number, known: string[], space: string) {
    const next = chance(seed);
    const words = (many: number) =>
      Array.from({ length: many }, () => known[1 + next(known.length - 1)] as string);
    const paragraph = () => [known[0], ...words(25 + next(40))].join(space);
    /** The same paragraph, with some of it changed after its first word. */
    const revised = (text: string, times: number) => {
      const all = space ? text.split(space) : (text.match(/.{1,2}/gu) as string[]);
      for (let time = 0; time < times; time++) {
        all.splice(1 + next(all.length - 1), next(3), ...words(1 + next(4)));
      }
      return all.join(space);
    };
    return { next, paragraph, revised };
  }
  const ENGLISH = "The patients who received treatment improved more than others at a year".split(
    " ",
  );
  const JAPANESE = "患者 治療 改善 平均 年齢 一年 両群 差は なく 認め られた 対照".split(" ");
  const mine = 10;
  const startOf = (paper: string[], paragraph: number) =>
    paper.slice(0, paragraph).join("\n\n").length + 2;

  test("never cuts a paragraph that nobody touched, however much of the paper was revised", () => {
    const { next, paragraph, revised } = papers(11, ENGLISH, " ");
    for (let time = 0; time < 200; time++) {
      const paper = Array.from({ length: 20 }, paragraph);
      const other = paper.map((one, at) => (at !== mine && next(3) === 0 ? revised(one, 2) : one));
      other.splice(mine, 0, paragraph());
      const pieces = differences(paper.join("\n\n"), other.join("\n\n"));
      expect(made(paper.join("\n\n"), pieces)).toBe(other.join("\n\n"));
      const from = startOf(paper, mine);
      const to = from + (paper[mine] as string).length;
      expect(pieces.filter((piece) => piece.from < to && piece.to > from)).toEqual([]);
      expect(pieces.filter((piece) => piece.from > from && piece.from < to)).toEqual([]);
    }
  });

  test("puts a new paragraph before one that was changed too, and never into it", () => {
    for (const [known, space] of [
      [ENGLISH, " "],
      [JAPANESE, ""],
    ] as const) {
      const { next, paragraph, revised } = papers(13, known, space);
      for (let time = 0; time < 200; time++) {
        const paper = Array.from({ length: 20 }, paragraph);
        const other = paper.map((one, at) => (at === mine ? revised(one, 1 + next(4)) : one));
        other.splice(mine, 0, paragraph());
        const pieces = differences(paper.join("\n\n"), other.join("\n\n"));
        expect(made(paper.join("\n\n"), pieces)).toBe(other.join("\n\n"));
        // How far what is at its start is moved is how long all that was put before it is.
        const before = pieces.filter((piece) => piece.to <= startOf(paper, mine));
        const moved = before.reduce(
          (sum, { from, to, insert }) => sum + insert.length - (to - from),
          0,
        );
        expect(startOf(paper, mine) + moved).toBe(startOf(other, mine + 1));
      }
    }
  });

  test("is found, and at once, where all of it was written anew", () => {
    const { paragraph } = papers(17, ENGLISH, " ");
    for (const many of [49, 1000]) {
      const [was, now] = [0, 1].map(() =>
        Array.from({ length: many }, () => `${paragraph()} ${paragraph()} ${paragraph()}\n`).join(
          "",
        ),
      ) as [string, string];
      const start = performance.now();
      const pieces = differences(was, now);
      expect(performance.now() - start).toBeLessThan(2000);
      expect(made(was, pieces)).toBe(now);
    }
  });

  test("is the whole paragraph, where another one that says something else took its place", () => {
    const [first, last] = ["First.\n\n", "\nLast.\n"];
    const old = "Their mean age was 54 years, and most of them were women.\n";
    const other = "Nobody left the study before the end of the second month.\n";
    expect(differences(first + old + last, first + other + last)).toEqual([
      { from: first.length, to: first.length + old.length, insert: other },
    ]);
  });

  test("is found where paragraphs changed places, and the most that can stay do", () => {
    const [one, two, three, four] = ["One.\n", "Two.\n", "Three.\n", "Four.\n"];
    const was = [one, two, three, four].join("");
    const now = [four, one, two, three].join("");
    expect(differences(was, now)).toEqual([
      { from: 0, to: 0, insert: four },
      { from: was.length - four.length, to: was.length, insert: "" },
    ]);
  });

  test("is found at once in a text as long as a book", () => {
    const lines = Array.from(
      { length: 20_000 },
      (_, line) => `The line ${line} of a long book.\n\n`,
    );
    const was = lines.join("");
    const now = lines.map((line, at) => (at % 100 === 0 ? `New.\n\n${line}` : line)).join("");
    const start = performance.now();
    const pieces = differences(was, now);
    expect(performance.now() - start).toBeLessThan(2000);
    expect(pieces.every(({ from, to, insert }) => from === to && insert === "New.\n\n")).toBe(true);
    expect(pieces).toHaveLength(200);
  });
});
