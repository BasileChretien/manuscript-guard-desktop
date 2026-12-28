// What a paper of the tests' own can use, as the engine's language server says it.

const NONE = { script: null, title: null, unit: null, role: null, bounds: null, work: null };
const result = (name: string, kind: string, shown: string | null, more: object = {}) => ({
  ...{ name, kind, written: `{{${name}}}`, shown, file: "results/main.json", ...NONE },
  ...more,
});

/** One of each kind, and three works. */
export const USABLE = {
  results: [
    result("results.age.mean", "value", "63.4", { unit: "years", script: "analysis/01_age.R" }),
    result("results.age.low", "value", "61.9", {
      bounds: { of: "results.age.mean", end: "low", level: "95%" },
    }),
    result("lit.age.mean", "value", "58.2", {
      ...{ file: "literature/ledger.yaml", work: "smith2020" },
    }),
    result("table.baseline", "table", "Table 1", { title: "Who took part" }),
    result("figure.flow", "figure", null),
    result("ref.table.baseline", "pointer", "Table 1", { title: "Who took part" }),
    result("num.table.baseline", "number", "1", { title: "Who took part" }),
    result("method.model", "step", "", { script: "analysis/02_model.R" }),
    result("statement.ai_use", "statement", "No model wrote any of this text."),
  ],
  works: [
    { name: "smith2020", shown: "Smith and Ito, 2020", title: "On visits" },
    { name: "tanaka2021", shown: "田中, 2021", title: null },
    { name: "doi:10.1016/S0140-6736(20)30183-5", shown: "Huang et al., 2020", title: "Features" },
  ].map((one) => ({
    ...{ ...one, kind: "work", file: "literature/references.bib" },
    written: one.name.includes("(") ? `[@{${one.name}}]` : `[@${one.name}]`,
  })),
  why: null,
};
