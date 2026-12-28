// What a choice under "Put a result here" or "Cite a work" does to the text.

import { expect, test } from "vitest";
import type { Format } from "../../src/engine/texts.ts";
import type { Offers } from "../../src/write/offers.ts";
import { around, choicesOf, putting } from "../../src/write/putting.ts";
import { readUsable, type Usable } from "../../src/write/usable.ts";
import { USABLE } from "../support/usable.ts";

const usable = readUsable(USABLE) as Usable;
const LATEX = {
  results: USABLE.results.map((one) => ({ ...one, written: `\\mg{${one.name}}` })),
  works: USABLE.works.map((one) => ({ ...one, written: `\\cite{${one.name}}` })),
};
const inLatex = readUsable({ ...USABLE, ...LATEX }) as Usable;

/** What the engine offers from the first `‹` to the `›` of a text, or nothing. */
function offeredIn(marked: string, name: string, format: Format): Offers | null {
  const isWork = usable.works.has(name);
  const text = marked.replace("|", "");
  const [from, to] = [text.indexOf("‹"), text.indexOf("›") - 1];
  if (from < 0) return null;
  const closing = format === "latex" ? "}" : "}}";
  const all = [...(isWork ? usable.works : usable.results).keys()].map((one) => ({
    ...{ name: one, shown: "", about: "", searched: one },
    text: isWork
      ? format === "latex"
        ? one
        : `${usable.works.get(one)?.written.slice(2, -1)}`
      : one + closing,
  }));
  return { from, to, all, works: isWork };
}

/** The text once `name` is put where `|` stands, or over what stands between two of them. */
function put(marked: string, name: string, format: Format = "markdown"): string {
  const offers = offeredIn(marked, name, format);
  const [before = "", over = "", ...rest] = marked.replace(/[‹›]/g, "").split("|");
  const isSelected = rest.length > 0;
  const text = isSelected ? before + over + rest[0] : before + over;
  const here = { text, from: before.length, to: before.length + (isSelected ? over.length : 0) };
  const { results, works } = format === "latex" ? inLatex : usable;
  const of = results.get(name) ?? works.get(name);
  if (!of) throw new Error(`there is no ${name}`);
  const change = putting(here, of, format, offers);
  return text.slice(0, change.from) + change.text + text.slice(change.to);
}

test("a result is put at the cursor, or over what is selected, as the engine writes it", () => {
  expect(put("Aged | years.", "results.age.mean")).toBe("Aged {{results.age.mean}} years.");
  expect(put("Aged |63.4| years.", "results.age.mean")).toBe("Aged {{results.age.mean}} years.");
  expect(put("Aged | years.", "results.age.mean", "latex")).toBe(
    "Aged \\mg{results.age.mean} years.",
  );
});

test("a name that was begun is ended, and not begun again inside it", () => {
  expect(put("Aged {{‹age|› years.", "results.age.mean")).toBe("Aged {{results.age.mean}} years.");
  expect(put("Aged \\mg{‹|}› years.", "results.age.mean", "latex")).toBe(
    "Aged \\mg{results.age.mean} years.",
  );
  expect(put("As before [@‹smi|›].", "tanaka2021")).toBe("As before [@tanaka2021].");
  expect(put("As before \\cite{‹smi|›}.", "tanaka2021", "latex")).toBe(
    "As before \\cite{tanaka2021}.",
  );
});

test("a work is cited at the cursor, in brackets of its own", () => {
  expect(put("As before|.", "smith2020")).toBe("As before[@smith2020].");
  expect(put("As before |(Smith 2020)|.", "smith2020")).toBe("As before [@smith2020].");
  expect(put("As before |.", "smith2020", "latex")).toBe("As before \\cite{smith2020}.");
  // The name of another list is no place for it.
  expect(put("As before |.", "doi:10.1016/S0140-6736(20)30183-5")).toBe(
    "As before [@{doi:10.1016/S0140-6736(20)30183-5}].",
  );
});

test("inside the brackets of a citation it stands with the others", () => {
  for (const [marked, after] of [
    ["[@smith2020|]", "[@smith2020; @tanaka2021]"],
    ["[@‹smith2020|›]", "[@smith2020; @tanaka2021]"],
    ["[see @smith2020, p. |4]", "[see @smith2020, p. 4; @tanaka2021]"],
    ["[see| @smith2020; @smith2020 ]", "[see @smith2020; @tanaka2021; @smith2020 ]"],
    ["[|@smith2020]", "[@tanaka2021; @smith2020]"],
    ["[@smith2020; |]", "[@smith2020; @tanaka2021]"],
    ["[@smith2020;|]", "[@smith2020; @tanaka2021]"],
    ["[@smith2020; |@smith2020]", "[@smith2020; @tanaka2021; @smith2020]"],
    ["[@smith2020, p. 4 |]", "[@smith2020, p. 4; @tanaka2021 ]"],
    ["[|@smith2020|]", "[@tanaka2021]"],
    ["[see\n@smith2020|]", "[see\n@smith2020; @tanaka2021]"],
    ["[@nobody2020, p. 4|]", "[@nobody2020, p. 4; @tanaka2021]"],
  ] as const) {
    expect(put(`As before ${marked}.`, "tanaka2021"), marked).toBe(`As before ${after}.`);
  }
  // What stands behind the brackets is none of them.
  expect(put("[@smith2020|]; so", "tanaka2021")).toBe("[@smith2020; @tanaka2021]; so");
});

test("other brackets are no citation, and beside one it has its own", () => {
  const cited = "[@tanaka2021]";
  for (const marked of [
    ...[
      "[@smith2020]|",
      "|[@smith2020]",
      "[in 2020|]",
      "^[See @smith2020.|]",
      "[see @smith2020|](a.md)",
    ],
    ...[
      "[a\n\n@smith2020|]",
      "\\[@smith2020|]",
      "[@smith2020] and | [@smith2020]",
      "[me@smith2020.org|]",
    ],
    ...["As @‹smith2020|› says"],
  ]) {
    expect(put(marked, "tanaka2021"), marked).toBe(marked.replace(/[‹›]/g, "").replace("|", cited));
  }
  expect(put("As @‹smi|th2020› says", "tanaka2021")).toBe("As @smith2020[@tanaka2021] says");
  expect(put("[see @smith2020|]", "tanaka2021", "latex")).toBe(
    "[see @smith2020\\cite{tanaka2021}]",
  );
  // A result inside a citation is the person's to put there.
  expect(put("[@smith2020, |]", "results.age.mean")).toBe("[@smith2020, {{results.age.mean}}]");
});

test("in LaTeX it stands among the keys of the citation", () => {
  for (const [marked, after] of [
    ["\\cite{‹smith2020|›}", "\\cite{smith2020,tanaka2021}"],
    ["\\cite{‹smi|th2020›}", "\\cite{smith2020,tanaka2021}"],
    ["\\cite{smith2020,‹|›}", "\\cite{smith2020,tanaka2021}"],
    ["\\cite{‹|›smith2020}", "\\cite{tanaka2021,smith2020}"],
    ["\\cite{‹|›, smith2020}", "\\cite{tanaka2021, smith2020}"],
    ["\\cite{‹smith2020|›, smith2020}", "\\cite{smith2020,tanaka2021, smith2020}"],
  ] as const) {
    expect(put(marked, "tanaka2021", "latex"), marked).toBe(after);
  }
});

test("where the engine offers the other list, there is no name to end", () => {
  const work = inLatex.works.get("tanaka2021");
  if (!work) throw new Error("there is no such work");
  const offers = { from: 4, to: 4, all: [], works: false };
  expect(putting({ text: "\\mg{}", from: 4, to: 4 }, work, "latex", offers)).toEqual({
    ...{ from: 4, to: 4, text: "\\cite{tanaka2021}" },
  });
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
