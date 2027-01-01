// What the engine's `covering-letter --json` says of the letter to the journal, for the tests of the page
// where it is begun and written. The contract test holds its fields to the engine's schema.

import { done } from "./ai-use.ts";
import { ASKED, LETTER } from "./letter-journal.ts";
import { command } from "./shell.ts";

const PATH = `C:\\papers\\論文\\${LETTER.replace("/", "\\")}`;
export const THERE = {
  ...{ file: LETTER, exists: true, begun: false, journal: "demo-journal" },
  ...{ name: "An invented journal", round: null as number | null },
};

const finding = (code: string, line: number | null, message: string, otherwise: object = {}) => ({
  ...{ gate: "G4", code, severity: "fail", key: `G4|${code}|${line}`, path: PATH, line, message },
  ...otherwise,
});
export const WHY = "the covering letter still has a gap: [TO BE WRITTEN: why this journal]";
export const REPORTS =
  "the covering letter still has a gap: [TO BE WRITTEN: what the paper reports]";
export const GAPS = [finding("letter-gap", 9, REPORTS), finding("letter-gap", 11, WHY)];
export const NUMBER = finding(
  "letter-unbound-number",
  13,
  "'46' is typed in the covering letter, and bound to nothing",
  { gate: "G2", hint: "bind it with {{results.<key>}}", context: "We saw 46 people." },
);
export const TITLE = finding(
  "letter-title-differs",
  null,
  "the covering letter does not give the title the paper has now",
  { severity: "warn" },
);

/** A letter that nothing stops, but for what a test says otherwise. */
export const told = (otherwise: object = {}) => ({
  ...{ schema: "manuscript-guard/covering-letter/1", ok: true, letter: THERE, asks: [ASKED] },
  ...{ error: null, findings: [] },
  ...otherwise,
});
/** One in which this is found. */
export const found = (findings: readonly { severity: string }[], otherwise: object = {}) =>
  told({ ok: findings.every(({ severity }) => severity !== "fail"), findings, ...otherwise });
/** It was just begun. */
export const begun = () => told({ letter: { ...THERE, begun: true }, findings: GAPS });
/** There is none, or none was begun. */
export const without = (code: string, says: string, otherwise: object = {}) =>
  told({
    ...{ ok: false, letter: { ...THERE, exists: false }, error: { code, says } },
    ...otherwise,
  });
export const NONE = without("none", "there is no covering letter to An invented journal");
export const NO_JOURNAL = without(
  "none",
  "there is no covering letter, and none can be begun until paper.yaml names the journal",
  { letter: null, asks: [] },
);
export const ANOTHER = without("there", `${LETTER} is there already: nothing was written`, {
  letter: THERE,
});
/** The engine ends so with each of these. */
export const exitOf = (json: { ok: boolean; error: { code: string } | null }): number => {
  if (json.ok) return 0;
  return json.error && json.error.code !== "none" ? 2 : 1;
};
export const says = (json: ReturnType<typeof told>) => done(json, exitOf(json));

const flag = (option: string) => ({
  ...{ type: "boolean", default: false },
  "x-argv": { option, sets: true },
});
/** The command, with what the page gives it. */
export const COVERING_LETTER = {
  ...command("covering-letter", "begin the covering letter to the journal"),
  arguments: {
    ...{ type: "object", additionalProperties: false, required: [] },
    properties: { begin: flag("--begin"), json: flag("--json") },
  },
  ...{ undeclared: [], effects: [] },
};
