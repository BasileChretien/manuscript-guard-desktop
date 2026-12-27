import { expect, test } from "vitest";
import { readUsable } from "../../src/write/usable.ts";
import { USABLE } from "../support/usable.ts";

test("the engine's list is read by the name of each", () => {
  const read = readUsable(USABLE);
  expect(read?.why).toBeNull();
  expect(read?.results.get("results.age.low")).toEqual({
    ...{ name: "results.age.low", kind: "value", shown: "61.9", file: "results/main.json" },
    ...{ written: "{{results.age.low}}", script: null, title: null, unit: null, work: null },
    bounds: { of: "results.age.mean", end: "low", level: "95%" },
  });
  expect(read?.works.get("tanaka2021")).toEqual({
    ...{ name: "tanaka2021", kind: "work", written: "[@tanaka2021]", shown: "田中, 2021" },
    ...{ file: "literature/references.bib", title: null },
  });
});

test("why there is none is read too", () => {
  const read = readUsable({ results: [], works: [], why: "paper.yaml: it cannot be read" });
  expect(read).toMatchObject({ why: "paper.yaml: it cannot be read" });
  expect(read?.results.size).toBe(0);
});

test("of an answer that cannot all be read, nothing is taken", () => {
  const [one] = USABLE.results;
  const [work] = USABLE.works;
  const results = (change: object) => ({ ...USABLE, results: [{ ...one, ...change }] });
  for (const said of [
    ...[null, [], "none", {}, { results: [] }, { works: [] }, { ...USABLE, why: 1 }],
    ...[
      { ...USABLE, results: ["one"] },
      { ...USABLE, works: [null] },
    ],
    ...[results({ name: 1 }), results({ kind: "novel" }), results({ shown: 63.4 })],
    ...[results({ written: null }), results({ file: 1 }), results({ unit: [] })],
    ...[results({ bounds: "low" }), results({ bounds: { of: "a", end: "middle" } })],
    ...[results({ bounds: { end: "low" } }), { ...USABLE, works: [{ ...work, shown: null }] }],
  ]) {
    expect(readUsable(said)).toBeNull();
  }
});
