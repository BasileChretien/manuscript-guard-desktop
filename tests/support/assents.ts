// What the engine says of approvals and sign-offs (`approve --json`, `sign --json`), for the tests of the
// page where a person gives theirs. The contract test holds its fields to the engine's schemas.

import type { Approving, Author, Signing, SignOff } from "../../src/send/assented.ts";
import { done } from "./ai-use.ts";
import { command } from "./shell.ts";

export const PRINT = "a".repeat(64);
export const OTHER = "b".repeat(64);

const author = (name: string, as: string | null, otherwise: Partial<Author> = {}): Author => ({
  ...{ name, as, state: "none", approved_on: null, note: null, findings: [] },
  file: `approvals/${as}.yaml`,
  ...otherwise,
});
export const ADA = author("Ada Example", "Ada Example");
export const BLAISE = author("Blaise Sample", "0000-0002-1825-0097");
export const approved = (one: Author, note: string | null = null): Author => ({
  ...one,
  ...{ state: "approved", approved_on: "2027-01-01", note },
});

/** A paper as it was built, that nobody has approved. */
export const NOBODY: Approving = {
  fingerprint: PRINT,
  documents: [{ file: "build/manuscript.docx", version: "current" }],
  front: [
    {
      part: "title_page",
      text: "# An invented\\* paper\n\n**Authors.** Ada Example^1^; Blaise Sample^1^\\*\n\n2 * 2 ^ 3\n\\alpha ^1^\\beta",
    },
    { part: "credit", text: "Ada Example: Conceptualization" },
    { part: "declarations", text: "" },
  ],
  authors: [ADA, BLAISE],
};

const finding = (code: string, message: string) => ({ code, message });
/** A journal's rule that no check reads, for the corresponding author. */
export const RULE: SignOff = {
  id: "G4/journal-manual/demo-journal",
  role_says: "the corresponding author",
  who: [{ name: "Ada Example", as: "Ada Example" }],
  ...{ nobody: null, state: "none", signed: null, file: "sign-offs/rule.yaml" },
  quotes: [{ of: "the letter", quote: "The letter must say why it fits this journal." }],
  findings: [
    finding("journal-manual-unsigned", "1 rule of the demo-journal profile is checked by no gate"),
  ],
  fingerprint: PRINT,
};
/** One that nobody can sign. */
export const DOUBT: SignOff = {
  ...RULE,
  ...{ id: "G15/model-few-events/adjusted", role_says: "the statistician", who: [], quotes: [] },
  ...{ state: "nobody", nobody: "authors.yaml names no statistician", fingerprint: OTHER },
  findings: [finding("model-few-events", "the model has few events for its variables")],
};
export const signed = (one: SignOff): SignOff => ({
  ...one,
  ...{ state: "signed", signed: { person: "Ada Example", on: "2027-01-01", note: "It does." } },
  fingerprint: "c".repeat(64),
});
export const NONE_TO_SIGN: Signing = {
  sign_offs: [],
  named_only: [{ starts: "PACKAGE/", says: "what the package may hold", command: "package" }],
};

export const saysApprovals = (told: Approving = NOBODY) =>
  done({ schema: "manuscript-guard/approve/1", ...told });
export const saysSignOffs = (told: Signing = NONE_TO_SIGN) =>
  done({ schema: "manuscript-guard/sign/1", ...told });

const text = (option: string) => ({ type: "string", "x-argv": { option } });
/** The two commands, with what the page gives them. */
export const ASSENTING = [
  { name: "approve", more: {} },
  { name: "sign", more: { finding: text("--finding") } },
].map(({ name, more }) => ({
  ...command(name, `record a person's word: ${name}`),
  arguments: {
    ...{ type: "object", additionalProperties: false, required: [] },
    properties: {
      ...{ as_: text("--as"), note: text("--note"), agreed: text("--agreed"), ...more },
      json: { type: "boolean", default: false, "x-argv": { option: "--json", sets: true } },
    },
  },
  ...{ undeclared: [], effects: [] },
}));
