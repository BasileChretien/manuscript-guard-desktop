// What the engine's `package --json` says of the one file with the data and the code, for the tests of the
// page that has it made. The contract test holds its fields to the engine's schema.

import { done } from "./ai-use.ts";
import { CAPABLE, ROOT } from "./send.ts";
import { command } from "./shell.ts";

const FOLDER = `${ROOT}\\build\\package`;
export const ARCHIVE = `${FOLDER}\\ages-package.zip`;

/** What an analysis read: `data/ages.csv`, which the person is asked about, unless a test says otherwise. */
export const input = (path = "data/ages.csv", otherwise: object = {}) => ({
  ...{ path, included: false, code: "not-shared", why: "not declared shareable" },
  ...{
    shareable: true,
    shared: false,
    read_by: ["analysis/01_main.py"],
    bytes: 1500 as number | null,
  },
  ...otherwise,
});
const IN_LIST = { included: true, code: "shared", why: "listed in package.share", shared: true };
export const AGES = input();
export const CODES = input("data/codes.txt", { ...IN_LIST, bytes: 50 });
export const MADE_UP = input("data/made-up.csv", {
  ...{ included: true, code: "synthetic", why: "declared synthetic", shareable: false },
});
export const REGISTER = input("data/register.csv", {
  ...{ code: "restricted", why: "declared restricted", shareable: false, bytes: null },
});
export const INPUTS = [AGES, CODES, MADE_UP, REGISTER];

const finding = (code: string, severity: string, message: string, hint: string) => ({
  ...{ gate: "PACKAGE", code, severity, message, hint, key: `PACKAGE|${code}|-`, path: ROOT },
  line: null,
});
export const NO_LICENCE_FILE = finding(
  "package-licence-missing",
  "fail",
  "the project has no licence file",
  "add the licence you choose as LICENSE",
);
export const NO_REQUEST = finding(
  "package-request-missing",
  "fail",
  "data stay out, and nothing says how to ask for them",
  "say so in package.request",
);
export const NO_LOCK = finding(
  "package-no-lockfile",
  "warn",
  "the project pins no packages",
  "add a requirements file",
);

/** What the file would hold, with nothing that keeps it from being made, but for what a test says
 * otherwise. */
export const planned = (otherwise: object = {}) => ({
  ...{
    ok: true,
    stage: "drafting",
    dry_run: true,
    written: false,
    checked: true as boolean | null,
  },
  ...{ name: "ages-package", folder: `${FOLDER}\\ages-package`, archive: ARCHIVE },
  files: [
    { path: "README.md", why: "how to run it again", bytes: 4200 },
    { path: "analysis/01_main.py", why: "an analysis script", bytes: 900 },
  ],
  withheld: [{ path: "literature/sources/", why: "stored copies of cited works" }],
  ...{ inputs: INPUTS, licence: ["MIT"], request: "Ask the register.", doi: null as string | null },
  ...{ root_citation: [], error: null, counts: {}, findings: [] },
  ...otherwise,
});
/** What was found in it, as the engine says it: it is not made while one of them is to fix. */
export const held = (...findings: readonly { severity: string }[]) =>
  planned({ ok: findings.every(({ severity }) => severity !== "fail"), findings });
export const made = (otherwise: object = {}) =>
  planned({ dry_run: false, written: true, ...otherwise });
/** It stopped before it looked at anything. */
export const halted = (says: string) =>
  planned({
    ...{ ok: false, checked: null, files: [], withheld: [], inputs: [] },
    error: { code: "project", says, instead: [] },
  });
/** The engine ends so with each of these. */
export const exitOf = ({ ok, error }: ReturnType<typeof planned>): number =>
  error === null ? Number(!ok) : 2;
export const says = (json: ReturnType<typeof planned>) => done(json, exitOf(json));

const flag = (option: string) => ({
  ...{ type: "boolean", default: false },
  "x-argv": { option, sets: true },
});
const takes = (properties: object, required: string[] = []) => ({
  arguments: { type: "object", properties, additionalProperties: false, required },
  undeclared: [],
});
/** The engine's words for whose it is to say. */
export const WHOSE = "Which of the data a deposit holds are the author's to say.";
export const MAKES = {
  ...command("package", "write the package to deposit"),
  ...takes({
    ...{ dry_run: flag("--dry-run"), skip_checks: flag("--skip-checks"), json: flag("--json") },
  }),
  effects: [],
};
const KEYS = ["stage", "package.licence", "package.share", "package.request", "package.doi"];
export const SETS = {
  ...command("set", "write one setting of paper.yaml"),
  ...takes(
    {
      key: { type: "string", enum: KEYS, "x-argv": { position: 0 } },
      value: { type: "array", items: { type: "string" }, "x-argv": { position: 1 } },
    },
    ["key"],
  ),
  effects: [
    {
      ...{ kind: "act", says: WHOSE, unless: [], yes: null, keys: false },
      when: [{ argument: "key", among: ["package.share", "package.licence", "package.doi"] }],
    },
  ],
};
/** An engine with what this line needs beside the pack. */
export const ABLE = { ...CAPABLE, commands: [...CAPABLE.commands, MAKES, SETS] };
