import { expect, test } from "vitest";
import { Lines } from "../../src/findings/lines.ts";
import { type Offer, readOffers, sought } from "../../src/write/offers.ts";

const TEXT = "# 結果\n\nAged {{re}} years.\n";
/** One of the list, as the engine's language server gives it. */
const item = (label: string, more: object = {}) => ({
  ...{ label, detail: "63.4", documentation: "Unit: years\nFrom results/main.json", kind: 12 },
  ...{ filterText: `${label} 63.4`, labelDetails: { description: "63.4" } },
  textEdit: {
    range: { start: { line: 2, character: 7 }, end: { line: 2, character: 11 } },
    newText: `${label}}}`,
  },
  ...more,
});

test("the engine's list is read with what a choice takes the place of", () => {
  const read = readOffers({ isIncomplete: false, items: [item("results.age.mean")] }, TEXT);
  expect(read && TEXT.slice(read.from, read.to)).toBe("re}}");
  expect(read).toMatchObject({
    works: false,
    all: [
      {
        ...{ name: "results.age.mean", shown: "63.4", text: "results.age.mean}}" },
        ...{ about: "Unit: years\nFrom results/main.json", searched: "results.age.mean 63.4" },
      },
    ],
  });
  expect(readOffers({ items: [item("smith2020", { kind: 18 })] }, TEXT)?.works).toBe(true);
});

test("with nothing to offer there, and of an answer that cannot be read, there is no list", () => {
  const whole = item("results.age.mean");
  const range = (start: unknown, end: unknown) => ({
    textEdit: { range: { start, end }, newText: "x" },
  });
  const here = { line: 2, character: 7 };
  for (const said of [
    ...[null, undefined, "no", {}, { items: null }, { items: [] }, { items: [null] }],
    ...[
      ...["label", "detail", "documentation", "filterText", "textEdit"].map((part) => [
        { ...whole, [part]: null },
      ]),
      [whole, { ...whole, label: 3 }],
      [{ ...whole, ...range(here, null) }],
      [{ ...whole, ...range(here, { line: 2, character: 6 }) }],
      [{ ...whole, ...range(here, { line: 2, character: 60 }) }],
      [{ ...whole, ...range({ line: 9, character: 0 }, { line: 9, character: 0 }) }],
      [{ ...whole, ...range(here, { line: 2, character: 7.5 }) }],
    ].map((items) => ({ items })),
  ]) {
    expect(readOffers(said, TEXT), JSON.stringify(said)).toBeNull();
  }
});

test("a place is counted as the language server counts, in halves of a character", () => {
  const text = "a\n😀b\n";
  const lines = new Lines(text);
  for (const offset of [0, 1, 2, 4, 5, 6]) expect(lines.offset(lines.place(offset))).toBe(offset);
  expect(lines.place(4)).toEqual({ line: 1, character: 2 });
  expect(lines.place(6)).toEqual({ line: 2, character: 0 });
});

const offer = (name: string, shown: string, title = ""): Offer => ({
  ...{ name, shown, about: title, searched: `${name} ${shown} ${title}`, text: name },
});
const ALL = [
  offer("results.age.mean", "63.4"),
  offer("results.age.low", "61.9"),
  offer("table.baseline", "Table 1", "Who took part, by age"),
  offer("muller2021", "Müller et al., 2021", "On ages"),
  offer("age2020", "Smith, 2020"),
];
const found = (typed: string) => sought(ALL, typed).map(({ name }) => name);

test("what is typed is looked for in the name, in what is shown and in the title", () => {
  expect(found("")).toEqual(ALL.map(({ name }) => name));
  expect(found("63")).toEqual(["results.age.mean"]);
  expect(found("part")).toEqual(["table.baseline"]);
  // Each word of it, in any order.
  expect(found("low results")).toEqual(["results.age.low"]);
  expect(found("low 63")).toEqual([]);
  // The one that begins with it comes first.
  expect(found("age")[0]).toBe("age2020");
  expect(found("age")).toHaveLength(5);
});

test("the one whose name is typed in full comes before those that begin with it", () => {
  const all = ["results.n_total", "results.n", "Müller2020a", "Müller2020", "muller2020"].map(
    (one) => offer(one, "812"),
  );
  const first = (typed: string) => sought(all, typed)[0]?.name;
  expect(first("results.n")).toBe("results.n");
  expect(first("results.n_")).toBe("results.n_total");
  // Letter by letter, where there is one, and else without its accents and capitals.
  expect(first("muller2020")).toBe("muller2020");
  expect(first("Müller2020")).toBe("Müller2020");
  expect(first("MULLER2020")).toBe("Müller2020");
});

test("it is found without its accents and capitals, and by whoever types them wide", () => {
  expect(found("MULLER")).toEqual(["muller2021"]);
  expect(sought([offer("a", "Müller")], "mull")).toHaveLength(1);
  expect(sought([offer("a", "Muller")], "Mül")).toHaveLength(1);
  expect(found("６３")).toEqual(["results.age.mean"]);
  expect(sought([offer("a", "田中, 2021")], "田中")).toHaveLength(1);
});
