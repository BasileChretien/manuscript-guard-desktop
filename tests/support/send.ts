// What the engine's `submit --json` says of a submission pack, and its `submit --made --json` of the one
// that is there, for the tests of the page that has one made. The contract test holds their fields to the
// engine's schemas.

import { command, DOCUMENT } from "./shell.ts";

export const ROOT = "C:\\papers\\論文";
export const PACK = `${ROOT}\\build\\submission`;
export const PAPER = `${PACK}\\manuscript.docx`;

const flag = (option: string) => ({
  ...{ type: "boolean", default: false },
  "x-argv": { option, sets: true },
});
const sends = (says: string, unless: readonly { argument: string }[] = []) => ({
  ...{ kind: "sends", says, when: [], unless, yes: null, keys: false },
});
const takes = (properties: object, required: string[] = []) => ({
  arguments: { type: "object", properties, additionalProperties: false, required },
  undeclared: [],
});
export const CAPABLE = {
  ...DOCUMENT,
  commands: [
    ...DOCUMENT.commands,
    command("next", "say what to do now"),
    {
      ...command("submit", "assemble the submission pack"),
      ...takes({
        offline: flag("--offline"),
        skip_checks: flag("--skip-checks"),
        json: flag("--json"),
        made: flag("--made"),
      }),
      effects: [
        sends("It downloads a filter from GitHub.", [{ argument: "offline" }]),
        sends("It fetches an image that is named by a web address."),
      ],
    },
    {
      ...command("import", "bring a co-author's Word edits back"),
      ...takes(
        {
          document: { type: "string", "x-kind": "path", "x-argv": { position: 0 } },
          force: flag("--force"),
        },
        ["document"],
      ),
      effects: [],
    },
  ],
};

/** A file of the pack, by its name in it. */
export const packed = (name: string, kind: string) => ({
  ...{ name, kind },
  path: `${PACK}\\${name.replaceAll("/", "\\")}`,
});

export const FILES = [
  packed("manuscript.docx", "manuscript"),
  packed("title-page.md", "title-page"),
  packed("credit-statement.md", "credit-statement"),
  packed("declarations.md", "declarations"),
  packed("supplementary.docx", "supplement"),
  packed("figures/ages.png", "figure"),
  packed("figures/flow.png", "figure"),
  packed("MANIFEST.yaml", "manifest"),
];

/** A pack that was made with nothing left to do, but for what a test says otherwise. */
export const said = (otherwise: object = {}) => ({
  ...{ ok: true, stage: "submission", mode: "offline", mode_why: null },
  ...{ pack: { folder: PACK, checked: true, files: FILES }, earlier_pack: null },
  ...{
    emptied: false,
    not_packed: [],
    before_sending: [],
    kept: [],
    error: null,
    counts: {},
    findings: [],
  },
  ...otherwise,
});

/** None, and why. */
export const stopped = (
  code: string,
  says: string,
  instead: readonly { says: string; values: object }[] = [],
  otherwise: object = {},
) => said({ ok: false, mode: null, pack: null, error: { code, says, instead }, ...otherwise });

export const FINDING = {
  ...{ gate: "G4", code: "unclassified-number", severity: "fail", key: "G4|45|main.md" },
  message: "the number 45 is bound to nothing",
};

/** None, since checks fail. */
export const REFUSED = stopped(
  "checks-failing",
  "1 failing. It is not assembled while anything is outstanding.",
  [{ says: "Use --skip-checks only to see what it would hold.", values: { skip_checks: true } }],
  { findings: [FINDING] },
);

/** A file of the pack that is there, and what became of it. */
export const put = (name: string, kind: string | null, since = "as-made") => ({
  ...packed(name, kind ?? ""),
  ...{ kind, since },
});

/** What is there: a pack that passed its checks and is of the paper as it is, but for what a test says. */
export const there = (pack: object = {}, otherwise: object = {}) => ({
  ...{ schema: "manuscript-guard/submit-made/1", tool_version: "0.2.584", folder: PACK },
  state: "made",
  pack: {
    ...{ made_on: "2027-01-04", checked: true, journal: "thorax", this_submission: true },
    ...{ version: "current", changed: [], not_compared: [] },
    files: FILES.map(({ name, kind }) => put(name, kind)),
    again: { says: "`manuscript-guard submit` makes it again", values: {} },
    ...pack,
  },
  ...{ unlisted: [], findings: [] },
  ...otherwise,
});

/** No pack: nothing, a part of one, or what nobody can read. */
export const without = (state: "none" | "part" | "unread", unlisted: string[] = []) =>
  there({}, { state, pack: null, unlisted });

/** What has changed in the paper since a pack was made. */
export const TEXT = "the manuscript's text";
export const EARLIER = there({ version: "earlier", changed: [TEXT] });
