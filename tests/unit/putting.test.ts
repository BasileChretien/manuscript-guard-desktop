// What there is to choose under "Put a result here" and "Cite a work", where the person goes on after a
// choice, and how the line it goes in is shown. What a choice writes over is in `place.test.ts`.

import { expect, test } from "vitest";
import type { Format } from "../../src/engine/texts.ts";
import { around, choicesOf, placeFor, putting } from "../../src/write/putting.ts";
import { readUsable, type Usable } from "../../src/write/usable.ts";
import { USABLE } from "../support/usable.ts";

const usable = readUsable(USABLE) as Usable;
test("the person goes on behind the code, and never before where they were", () => {
  const latex = readUsable({
    results: USABLE.results.map((one) => ({ ...one, written: `\\mg{${one.name}}` })),
    works: USABLE.works.map((one) => ({ ...one, written: `\\cite{${one.name}}` })),
  }) as Usable;
  const goneOn = (marked: string, name: string, format: Format = "markdown") => {
    const [before = "", over = "", after] = marked.split("|");
    const text = before + over + (after ?? "");
    const to = before.length + (after === undefined ? 0 : over.length);
    const listed = format === "latex" ? latex : usable;
    const work = listed.works.get(name);
    const of = work ?? listed.results.get(name);
    if (!of) throw new Error(`there is no ${name}`);
    const place = placeFor(
      { text, from: before.length, to },
      work ? "work" : "result",
      format,
      listed,
    );
    const change = putting(place, of);
    const then = text.slice(0, change.from) + change.text + text.slice(change.to);
    return `${then.slice(0, change.cursor)}|${then.slice(change.cursor)}`;
  };
  const [age, tanaka] = ["results.age.mean", "tanaka2021"];
  expect(goneOn("Aged | years", age)).toBe("Aged {{results.age.mean}}| years");
  expect(goneOn("Aged |63|.4 years", age)).toBe("Aged {{results.age.mean}}| years");
  expect(goneOn("Aged {{me| years", age)).toBe("Aged {{results.age.mean}}| years");
  expect(goneOn("Aged {{ results.n| }} years", age)).toBe("Aged {{ results.age.mean }}| years");
  expect(goneOn("Aged {{|results|.n}} years", age)).toBe("Aged {{results.age.mean}}| years");
  expect(goneOn("Aged \\mg{me|} years", age, "latex")).toBe("Aged \\mg{results.age.mean}| years");
  expect(goneOn("Aged \\mg{me| years", age, "latex")).toBe("Aged \\mg{results.age.mean}| years");
  expect(goneOn("Aged \\mg{results.n|} years", age, "latex")).toBe(
    "Aged \\mg{results.age.mean}| years",
  );
  expect(goneOn("Aged \\mg{my age|} years", age, "latex")).toBe(
    "Aged \\mg{results.age.mean}| years",
  );
  // In the brackets of a citation another could follow, and behind them the sentence goes on.
  expect(goneOn("[@smith2020|].", tanaka)).toBe("[@smith2020; @tanaka2021|].");
  expect(goneOn("[@smith2020]|.", tanaka)).toBe("[@smith2020; @tanaka2021]|.");
  expect(goneOn("|[@smith2020].", tanaka)).toBe("[@tanaka2021; |@smith2020].");
  expect(goneOn("\\cite{smith2020}|.", tanaka, "latex")).toBe("\\cite{smith2020,tanaka2021}|.");
});

test("each can be chosen, by its name, what the reader sees and its title", () => {
  const results = choicesOf(usable, "result");
  expect(results.map(({ name }) => name)).toEqual([...usable.results.keys()]);
  expect(results[3]).toMatchObject({
    shown: "Table 1",
    searched: "table.baseline Table 1 Who took part",
  });
  expect(results[4]).toMatchObject({ shown: "", searched: "figure.flow" });
  expect(choicesOf(usable, "work").map(({ searched }) => searched)[0]).toBe(
    "smith2020 Smith and Ito, 2020 On visits",
  );
});

test("the line it goes in is shown as the reader sees it, and the ends of a long one are left out", () => {
  const seen = (marked: string) => {
    const [before = "", over = "", after] = marked.split("|");
    const text = before + over + (after ?? "");
    const to = before.length + (after === undefined ? 0 : over.length);
    return around({ text, from: before.length, to }, usable);
  };
  const line = "One.\nAged {{results.age.mean}} | years.\nTwo.";
  expect(seen(line)).toEqual({ before: "Aged 63.4 ", over: "", after: " years." });
  expect(seen("Aged |{{results.age.mean}}\nor so| years.")).toEqual({
    ...{ before: "Aged ", over: "63.4 or so", after: " years." },
  });
  expect(seen("|\nTwo.")).toEqual({ before: "", over: "", after: "" });
  const long = "𠮷".repeat(41);
  const cut = "𠮷".repeat(40);
  expect(seen(`${long}|${long}|${long}`)).toEqual({
    ...{ before: `…${cut}`, over: `${cut}…`, after: `${cut}…` },
  });
  // A number of which only the end is left would be another number.
  const [behind, ahead] = [
    ", as they were at the first of visits, ",
    "who came to the first of the visits, ",
  ];
  expect(seen(`From 63.4${behind}|${ahead}63.45 years`)).toEqual({
    ...{ before: `…${behind}`, over: "", after: `${ahead}…` },
  });
  // A name with no end has no other place to be cut.
  const name = "a".repeat(41);
  expect(seen(`${name}|${name}|`)).toEqual({
    ...{ before: `…${name.slice(1)}`, over: `${name.slice(1)}…`, after: "" },
  });
});
