// What the engine's `respond --json` says of the rounds of an invented paper, for the tests of the page
// that shows them. The contract test holds its fields to the engine's schema.

import { command, DOCUMENT } from "./shell.ts";

export const ROOT = "C:\\papers\\論文";
const RESPOND = command("respond", "open a revision round");
const flag = (option: string) => ({
  ...{ type: "boolean", default: false },
  "x-argv": { option, sets: true },
});
const takes = (properties: object) => ({
  arguments: { type: "object", properties, additionalProperties: false, required: [] },
  ...{ effects: [], undeclared: [] },
});
export const CAPABLE = {
  ...DOCUMENT,
  commands: [
    ...DOCUMENT.commands,
    command("next", "say what to do now"),
    {
      ...RESPOND,
      ...takes({
        open: flag("--open"),
        sent: {
          ...{ type: "string", "x-kind": "path", "x-path": ["folder"] },
          "x-argv": { option: "--sent" },
        },
        submission: flag("--submission"),
        word: flag("--word"),
        json: flag("--json"),
      }),
    },
    {
      ...command("sign", "record a named person's sign-off"),
      ...takes({
        as_: { type: "string", "x-argv": { option: "--as" } },
        finding: { type: "string", "x-argv": { option: "--finding" } },
      }),
      effects: [
        {
          ...{ kind: "act", says: "Only that person can say so.", yes: null, keys: false },
          ...{ when: [], unless: [] },
        },
      ],
    },
    {
      ...command("build", "produce the .docx"),
      ...takes({
        offline: flag("--offline"),
        skip_checks: flag("--skip-checks"),
        json: flag("--json"),
        marked_up: flag("--marked-up"),
        since: { type: "string", "x-kind": "path", "x-argv": { option: "--since" } },
        highlight: flag("--highlight"),
      }),
    },
  ],
  gates: [{ id: "G13", says: "The reviewers are answered" }],
};

/** Something found of a round. Before a submission the engine warns of what it will then stop. */
export const against = (code: string, message: string, context: string | null = null) => ({
  ...{ gate: "G13", code, severity: "warn", message, context },
  ...{ path: null, line: null, col: null, last_col: null },
  ...{ hint: `what to do about ${code}`, key: `G13|${code}|${context}|-` },
  route: { skill: "reviewer-response", command: ["respond"], who: "agent" },
});

/** That the engine cannot be sure whether the words of a change are new. */
export const unsure = (otherwise: object = {}) => ({
  ...{ why: "signs", filled: "We counted each case twice.", nearest: "We counted cases twice." },
  ...{ finding: "G13/round-1/0123456789ab" },
  ...{ signed: null, ...otherwise },
});

export const claim = (otherwise: object = {}) => ({
  ...{ kind: "text", name: null, quote: "We counted each case twice.", section: "Results" },
  ...{ note: null, unsure: null, findings: [] },
  ...otherwise,
});

/** A point that is answered, but for what a test says otherwise. */
export const point = (id: string, otherwise: object = {}) => ({
  ...{ id, state: "answered", comment: `The comment of ${id}.`, where: null },
  ...{ response: `The answer to ${id}.`, rebutted: "", claims: [], findings: [] },
  ...otherwise,
});

export const REFUSED = point("1.2", {
  state: "refused",
  comment: "Define a case.\n\nIt is not clear.",
  response: "We have defined it.",
  claims: [
    claim({
      ...{ quote: "A case was any adult.", section: "Methods", note: "As the second one asked." },
      findings: [
        against(
          "quoted-text-absent",
          "the manuscript does not now read it",
          "A case was any adult.",
        ),
      ],
    }),
    claim({ kind: "results", name: "n_cases", quote: null, section: null }),
  ],
});
export const UNANSWERED = point("1.3", {
  ...{ state: "unanswered", response: "", where: "methods-1" },
  findings: [against("point-unanswered", "point 1.3 has no response", "The comment of 1.3.")],
});
export const NOT_DONE = point("2.1", { rebutted: "We have no data from another country." });

export const round = (number = 1, otherwise: object = {}) => ({
  ...{ round: number, file: `revision/round-${number}.yaml`, digest: "0".repeat(64) },
  ...{ readable: true, journal: "An invented journal", editor: null, decision: null },
  received_on: "2026-12-29",
  sent: { folder: `revision/round-${number}/submitted`, kept: true, document: null, files: [] },
  reviewers: [
    { id: "reviewer-1", points: [point("1.1", { claims: [claim()] }), REFUSED, UNANSWERED] },
    { id: "reviewer-2", points: [NOT_DONE] },
  ],
  findings: [],
  ...otherwise,
});

/** A round whose note is of no shape a round has. */
export const unreadable = (number: number) =>
  round(number, {
    ...{ readable: false, journal: null, received_on: null, reviewers: [] },
    sent: { folder: `revision/round-${number}/submitted`, kept: false, document: null, files: [] },
    findings: [
      { ...against("schema-violation", "'journal' is a required property"), severity: "fail" },
    ],
  });

export const said = (rounds: object[] = [round()], otherwise: object = {}) => ({
  ...{ schema: "manuscript-guard/respond/1", ok: rounds.length > 0, submission: false },
  ...{ complete: false, counts: {}, rounds },
  ...otherwise,
});
