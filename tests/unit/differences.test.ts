import { describe, expect, test } from "vitest";
import {
  type Difference,
  differences,
  wholeWords,
  wordsBeside,
} from "../../src/write/differences.ts";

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

/** What differs, and what it cost in milliseconds: not how long it waited for its turn on a computer
 * that is busy. */
function timed(was: string, now: string) {
  const start = process.cpuUsage();
  const pieces = differences(was, now);
  const { user, system } = process.cpuUsage(start);
  return { pieces, cost: (user + system) / 1000 };
}

// Some of these go through hundreds of texts.
describe("what differs", { timeout: 30_000 }, () => {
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

  test("is found where the text has half of a character, and the lines around it keep their letters", () => {
    // By letters, the first of these never ends and the second gives another text.
    for (const [was, now] of [
      ["😀\ud83d", "😁\ude00"],
      ["\ud83d\nab😀", "😀\nab"],
    ] as const) {
      expect(made(was, differences(was, now))).toBe(now);
      expect(made(now, differences(now, was))).toBe(was);
    }
    const [half, whole] = ["We counted \ud83d 120 visits.\n", "We counted 😀 120 visits.\n"];
    const next = "Nobody left the study before the end.\n";
    const now = next.replace("left", "ever left");
    expect(differences(half + next, whole + now)).toEqual([
      { from: 0, to: half.length, insert: whole },
      { from: half.length + 7, to: half.length + 7, insert: "ever " },
    ]);
    expect(differences(half, half)).toEqual([]);
  });

  test("is found, and at once, where all of it was written anew", () => {
    const { paragraph } = papers(17, ENGLISH, " ");
    for (const many of [49, 1000]) {
      const [was, now] = [0, 1].map(() =>
        Array.from({ length: many }, () => `${paragraph()} ${paragraph()} ${paragraph()}\n`).join(
          "",
        ),
      ) as [string, string];
      const { pieces, cost } = timed(was, now);
      expect(cost).toBeLessThan(2000);
      expect(made(was, pieces)).toBe(now);
    }
  });

  test("is found at once where one long line became many, or many became one", () => {
    const next = chance(19);
    // Of as many letters as a text in Japanese has, so that hardly two lines have none in common.
    const letter = () => String.fromCodePoint(0x4e00 + next(600));
    for (const [many, long] of [
      [150, 40],
      [500, 30],
      [1000, 30],
    ] as const) {
      const lines = Array.from({ length: many }, () =>
        Array.from({ length: long }, letter).join(""),
      );
      const [one, wrapped] = [`${lines.join("")}\n`, `${lines.join("\n")}\n`];
      for (const [was, now] of [
        [one, wrapped],
        [wrapped, one],
      ] as const) {
        const { pieces, cost } = timed(was, now);
        expect(cost, `${many} lines`).toBeLessThan(2000);
        expect(made(was, pieces)).toBe(now);
      }
    }
  });

  test("is the whole paragraph, where another one that says something else took its place", () => {
    const [first, last] = ["First.\n\n", "\nLast.\n"];
    const old = "Their mean age was 54 years, and most of them were women.\n";
    const other = "Nobody left the study before the end of the second month.\n";
    // But for its end, which is still there: what is being typed in it stays before the next line.
    expect(differences(first + old + last, first + other + last)).toEqual([
      { from: first.length, to: first.length + old.length - 1, insert: other.slice(0, -1) },
    ]);
  });

  /** Where the place marked with `|` in the one text is in the other. */
  function placed(was: string, now: string): string {
    const at = was.indexOf("|");
    const text = was.replace("|", "");
    let moved = 0;
    for (const { from, to, insert } of differences(text, now)) {
      if (to > at || (to === at && from === to)) {
        expect(from, "the place is within what was taken out").toBeGreaterThanOrEqual(at);
      } else moved += insert.length - (to - from);
    }
    return `${now.slice(0, at + moved)}|${now.slice(at + moved)}`;
  }

  test.each([
    [
      "cut in two before it",
      "First.\n\nOne did not improve and the others did. Most were| women.\n\nLast.\n",
      "First.\n\nOne did not improve and the others did.\n\nMost were| women.\n\nLast.\n",
    ],
    [
      "cut in two after it, with no empty line between",
      "First.\nOne did| not improve. Most were women.\nLast.\n",
      "First.\nOne did| not improve.\nMost were women.\nLast.\n",
    ],
    [
      "joined to the one before",
      "First.\n\nThe others improved.\n\nMost were| women.\n\nLast.\n",
      "First.\n\nThe others improved. Most were| women.\n\nLast.\n",
    ],
    [
      "cut in two, changed, and with a new one after it",
      "First.\n\nOne did not improve and the others did. Most were| women.\n\nLast.\n",
      "First.\n\nOne did not improve but the others did.\n\nMost were| women.\n\nNobody left the study before its end.\n\nLast.\n",
    ],
    [
      "the same, where one before it went and one after it came",
      "First.\n\nNobody left the study early.\n\nTheir mean age was 54| years.\n\nLast.\n",
      "First.\n\nTheir mean age was 55| years.\n\nWomen were half of them all.\n\nLast.\n",
    ],
    [
      "the one a sentence went from, to the next",
      "First.\nThe others improved. Most| were women.\nTheir age was 54.\nLast.\n",
      "First.\nThe others improved.\nMost| were women. Their age was 54.\nLast.\n",
    ],
    ["the last one, of two letters and with no line end", "一。\n結果|", "一。\n結果|\n\nNew."],
  ])("leaves a place in the paragraph it is in: %s", (_name, was, now) => {
    expect(placed(was, now.replace("|", ""))).toBe(now);
  });

  test("never takes a place out of its paragraph, whatever two co-authors did beside it", () => {
    const { next, paragraph } = papers(19, ENGLISH, " ");
    const whole = () => `${paragraph()} ${next(100_000)}.`;
    for (let time = 0; time < 60; time++) {
      const paper = Array.from({ length: 7 }, whole);
      const [cut, joined] = [next(7), next(6)];
      const now = paper.map((text, at) =>
        at === cut ? text.replace(/^((?:\S+ ){8}\S+) /, "$1\n\n") : text,
      );
      now.splice(joined, 2, now.slice(joined, joined + 2).join(" "));
      // The number that ends each paragraph is nowhere else, and is a place that has to be right.
      const [was, is] = [`${paper.join("\n\n")}\n`, `${now.join("\n\n")}\n`];
      for (const text of paper) {
        const mark = text.slice(-6);
        const [one, other] = [mark, `${mark.slice(0, 3)}|${mark.slice(3)}`];
        expect(placed(was.replace(one, other), is)).toBe(is.replace(one, other));
      }
    }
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
    const { pieces, cost } = timed(was, now);
    expect(cost).toBeLessThan(2000);
    expect(pieces.every(({ from, to, insert }) => from === to && insert === "New.\n\n")).toBe(true);
    expect(pieces).toHaveLength(200);
  });
});

test.each([
  ["We counted.", "They counted.", ["We>They", " counted."]],
  ["We counted.", "We counted twice.", ["We counted", "> twice", "."]],
  ["Of 120 patients", "Of 12 patients", ["Of ", "120>12", " patients"]],
  // No space between the words, and each sign by itself.
  ["平均年齢は高い。", "平均年齢は低い。", ["平均年齢は", "高>低", "い。"]],
  // A letter and its accent, written apart, are of one word.
  ["Se\u0301nat", "Senat", ["Se\u0301nat>Senat"]],
  ["{{results.n}} cats", "{{results.m}} cats", ["{{results.", "n>m", "}} cats"]],
  ["a😀b", "a😁b", ["a", "😀>😁", "b"]],
  ["", "One.", [">One."]],
  ["One.", "", ["One.>"]],
  ["", "", []],
  // A number is whole with its decimals: 12.4 and 5 side by side would read as 12.45.
  ["It was 12.4 per 100.", "It was 12.5 per 100.", ["It was ", "12.4>12.5", " per 100."]],
  ["In 1,204 of 2.000.", "In 1,304 of 2.000.", ["In ", "1,204>1,304", " of 2.000."]],
])("%j beside %j is cut between words", (was, now, shown) => {
  const found = wordsBeside(was, now);
  expect(found.map((one) => (one.was === one.now ? one.was : `${one.was}>${one.now}`))).toEqual(
    shown,
  );
  expect(found.map((one) => one.was).join("")).toBe(was);
  expect(found.map((one) => one.now).join("")).toBe(now);
});

test.each([
  ["We counted 12 visits.", 12, 12, "12"],
  ["We counted 12 visits.", 13, 17, "12 visits."],
  ["We counted 12 visits.", 14, 14, "visits."],
  ["We counted.", 0, 11, "We counted."],
  ["共纳入12例。\n然后", 4, 5, "共纳入12例。"],
  ["", 0, 0, ""],
])("the whole words of %j from %i to %i are %j", (text, from, to, words) => {
  const place = wholeWords(text, { from, to });
  expect(text.slice(place.from, place.to)).toBe(words);
});

test("they are found at once in a text with no space, as a picture written in it is", () => {
  const text = "A".repeat(2_000_000);
  const start = process.cpuUsage();
  expect(wholeWords(text, { from: 1_000_000, to: 1_000_000 })).toEqual({ from: 0, to: 2_000_000 });
  const { user, system } = process.cpuUsage(start);
  expect((user + system) / 1000).toBeLessThan(2000);
});
