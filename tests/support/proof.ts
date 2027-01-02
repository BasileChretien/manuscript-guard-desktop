// What the engine's `proof --json` says of a publisher's proof, for the tests of its line. All of it is
// invented. The contract test holds its fields to the engine's schema.

import { CAPABLE, PACK } from "./send.ts";
import { command } from "./shell.ts";

/** A file as the publisher sent it. */
export const FILE = "C:\\Downloads\\校正.pdf";

const placed = (kind: string, what: string, otherwise: object) => ({
  ...{ kind, what, part: "", sent: "", printed: "", page: 1 as number | null },
  ...{ line: null as number | null, source: "", note: "", ask: null as string | null },
  ...otherwise,
});
export const DIGIT = placed("correction", "number", {
  ...{ part: "the Results", sent: "a mean of 63.4 years", printed: "a mean of 64.3 years" },
  ...{ page: 3, line: 120, source: "results/main.json, age.mean" },
  ask: 'P. 3, l. 120: in "a mean of 64.3 years", replace "64.3" with "63.4" (number, the Results).',
});
export const NAME = placed("correction", "author's name", {
  ...{ part: "the title page", sent: "Aiko Tanaka", note: "not in the proof" },
  ask: 'P. 1: restore "Aiko Tanaka" (author\'s name, the title page), which the proof omits.',
});
export const WORDS = placed("copy-edit", "words", {
  ...{ part: "the Methods", sent: "We used a model", printed: "A model was used", page: 2 },
});
export const DASH = placed("typography", "sign", { sent: "-3.1", printed: "−3.1", page: null });
export const MOVED = placed("moved", "table", { part: "Table 2", note: "it is after Table 3" });
export const ADDED = placed("added", "text", { printed: "Received 3 May" });

export const PROVENANCE =
  "It is the file the pack's MANIFEST.yaml lists, for the initial submission.";
export const NEVER = "whether words are in italics or in bold";

export const report = (...changes: readonly object[]) => ({
  ok: true,
  ...{ proof: FILE, document: `${PACK}\\manuscript.docx`, written: null, reader: "pdftotext" },
  ...{ pages: 9, numbered: true, taken_out: ["A Journal of Inventions"], found: 4812, total: 4900 },
  provenance: [PROVENANCE],
  corrections: changes.filter((one) => "kind" in one && one.kind === "correction").length,
  changes,
  ...{ not_compared: ["Figure 1: a picture"], never_compared: [NEVER] },
});
export const refused = (code: string, error: string) => ({ ok: false, code, error });
/** The engine ends so with each of these. */
export const exitOf = (json: ReturnType<typeof report> | ReturnType<typeof refused>): number =>
  "corrections" in json ? Number(json.corrections > 0) : 2;

const path = (how: object) => ({ type: "string", "x-kind": "path", "x-argv": how });
const flag = (option: string) => ({
  ...{ type: "boolean", default: false },
  "x-argv": { option, sets: true },
});
export const COMPARES = {
  ...command("proof", "compare the publisher's proof with the document sent"),
  arguments: {
    ...{ type: "object", additionalProperties: false, required: ["proof"] },
    properties: {
      ...{ proof: path({ position: 0 }), path: path({ position: 1 }) },
      ...{ against: path({ option: "--against" }), out: path({ option: "--out" }) },
      ...{ supplementary: flag("--supplementary"), json: flag("--json") },
    },
  },
  ...{ undeclared: [], effects: [] },
};
/** An engine with what this line needs beside the pack. */
export const ABLE = { ...CAPABLE, commands: [...CAPABLE.commands, COMPARES] };
