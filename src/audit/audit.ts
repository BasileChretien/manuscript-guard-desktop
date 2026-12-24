// The audit of a paper. The person names the paper, and the app asks for the rest: where it runs,
// findings it can read, and the two files that can be saved afterwards.

import type { Desk, Run } from "../commands/desk.ts";
import { type Field, type Filled, fieldsOf, filled } from "../commands/form.ts";
import { folderOf } from "../commands/paths.ts";
import type { Command } from "../engine/capabilities.ts";
import { AUDIT_FILES, type AuditFile, type AuditFiles } from "../shell/audit-files.ts";

/** The arguments of the engine's `audit` this screen knows by name. */
export const KNOWN = {
  /** Those it asks for first, in words of its own. */
  first: ["paper", "against", "lookup"],
  /** Those it gives by itself, and does not ask for. */
  given: ["json", "pdf", "commented"],
  /** The one that turns `lookup` into a list of what would be sent. */
  dry: "dry_run",
} as const;
const OPTION = { report: "pdf", commented: "commented" } as const;

/** The steps of an audit the app has words for. */
export const STEPS = ["read", "numbers", "words", "lookup", "report"] as const;

/** The fields of `audit`: those asked for first, and the others in the engine's order. The engine can
 * audit a package with no paper. This screen is for a paper. */
export function parted(command: Command): { first: Field[]; others: Field[] } {
  const fields = fieldsOf(command).map((one) =>
    one.name === "paper" ? { ...one, required: true } : one,
  );
  const known: readonly string[] = [...KNOWN.first, ...KNOWN.given];
  return {
    first: KNOWN.first.flatMap((name) => fields.filter((one) => one.name === name)),
    others: fields.filter((one) => !known.includes(one.name)),
  };
}

export interface Asked extends Filled {
  /** The paper itself: the first that is named. */
  paper: string | null;
  /** Where it runs: the folder the paper is in. */
  folder: string | null;
  /** Whether it would send something off this computer. */
  sends: boolean;
}

/** What the person asks for, and what stops it: this screen needs a paper, and to be told where it
 * is. */
export function asked(command: Command, desk: Desk): Asked {
  const { values, wrong } = filled(command, desk.of(command).entries);
  const [paper = null] = Array.isArray(values.paper) ? (values.paper as string[]) : [];
  const folder = paper === null ? null : folderOf(paper);
  const why = paper === null ? "missing" : "not-whole";
  return {
    values,
    wrong: folder === null ? { ...wrong, paper: { kind: why } } : wrong,
    paper,
    folder,
    sends: values.lookup === true && values[KNOWN.dry] !== true,
  };
}

/** The files the engine was asked to write in this run. */
export const filesOf = ({ more }: Run): AuditFile[] =>
  AUDIT_FILES.filter((one) => OPTION[one] in more);

/** Whether the audit ended with nothing to show though it was asked for a file. The engine gives no
 * finding where it cannot write one. */
export const lostToFiles = (run: Run): boolean =>
  run.kind === "ended" &&
  run.outcome.kind === "done" &&
  run.outcome.exit === 2 &&
  run.outcome.json === null &&
  filesOf(run).length > 0;

export class Audit {
  readonly desk: Desk;
  readonly files: AuditFiles;
  /** The paper of the last run, whatever is filled in since. */
  #paper = "";
  #starting = false;

  constructor(desk: Desk, files: AuditFiles) {
    this.desk = desk;
    this.files = files;
  }

  get paper(): string {
    return this.#paper;
  }

  /** Audits the paper, with the files it can be asked for or without them. */
  async start(command: Command, withFiles = true): Promise<void> {
    const { paper, folder, wrong } = asked(command, this.desk);
    const busy = this.#starting || this.desk.of(command).run?.kind === "running";
    if (busy || paper === null || folder === null || Object.keys(wrong).length > 0) return;
    this.#starting = true;
    try {
      const more = withFiles ? await this.#places(paper) : {};
      this.#paper = paper;
      this.desk.run(command, { folder, more: { json: true, ...more } });
    } finally {
      this.#starting = false;
    }
  }

  /** Where the engine is to write each file. Without a folder for them the paper is audited all the
   * same, and there is nothing to save. */
  async #places(paper: string): Promise<Record<string, string>> {
    const places = await this.files.make().catch(() => null);
    if (!places) return {};
    // The engine puts its comments in a copy of a Word file, and of the paper named first alone.
    const word = /\.docx$/i.test(paper);
    const these = AUDIT_FILES.filter((one) => one === "report" || word);
    return Object.fromEntries(these.map((one) => [OPTION[one], places[one]]));
  }
}
