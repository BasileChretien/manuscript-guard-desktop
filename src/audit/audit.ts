// The audit of a paper. The person names the paper, and the app asks for the rest: where it runs,
// findings it can read, and the two files that can be saved afterwards.

import type { Desk, Run } from "../commands/desk.ts";
import { type Entry, type Field, type Filled, fieldsOf, filled } from "../commands/form.ts";
import { folderOf, pathFrom, samePath } from "../commands/paths.ts";
import type { Command } from "../engine/capabilities.ts";
import { isObject, isText } from "../findings/findings.ts";
import { AUDIT_FILES, type AuditFile, type AuditFiles, saidOf } from "../shell/audit-files.ts";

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
/** The same as a person types it, and as the engine names it. */
export const WRITTEN = { report: "--pdf", commented: "--commented" } as const;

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

/** An audit as the person asked for it. */
export interface Asked {
  values: Record<string, unknown>;
  /** The paper itself: the first that is named. */
  paper: string;
  /** Where it runs: the folder the paper is in. */
  folder: string;
  /** Whether it sends something off this computer. */
  sends: boolean;
}

/** What the form asks for, or `null` where something stops it: this screen needs a paper, and to be
 * told where it is. */
export function asked(
  command: Command,
  desk: Desk,
): { wrong: Filled["wrong"]; audit: Asked | null } {
  const { values, wrong } = filled(command, desk.of(command).entries);
  const [paper] = Array.isArray(values.paper) ? (values.paper as string[]) : [];
  if (paper === undefined) return { wrong: { ...wrong, paper: { kind: "missing" } }, audit: null };
  const folder = folderOf(paper);
  if (folder === null) return { wrong: { ...wrong, paper: { kind: "not-whole" } }, audit: null };
  const sends = values.lookup === true && values[KNOWN.dry] !== true;
  const audit = Object.keys(wrong).length > 0 ? null : { values, paper, folder, sends };
  return { wrong, audit };
}

/** A file the engine was asked for and could not write. */
export interface Missing {
  /** Which of the two that can be saved, or `null` for another the person asked for. */
  file: AuditFile | null;
  /** The option that names it, its path and what stopped it, in the engine's words. */
  why: string;
}

export interface Files {
  /** Those that can be saved. */
  written: AuditFile[];
  missing: Missing[];
}

/** The files of an audit that has ended, or `null` where the app cannot read which are missing. The
 * engine gives its findings all the same, and says of a file only that it is not there. */
export function filesOf(run: Run): Files | null {
  if (run.kind !== "ended" || run.outcome.kind !== "done") return null;
  const missing = readMissing(run.outcome.json);
  const isThere = (file: AuditFile) =>
    OPTION[file] in run.more && !missing?.some((one) => one.file === file);
  return missing && { written: AUDIT_FILES.filter(isThere), missing };
}

function readMissing(json: unknown): Missing[] | null {
  const all = isObject(json) ? (json.not_written ?? []) : null;
  if (!Array.isArray(all)) return null;
  const read = all.map((one) => {
    if (!isObject(one) || !isText(one.option) || !isText(one.why)) return null;
    return { file: AUDIT_FILES.find((file) => WRITTEN[file] === one.option) ?? null, why: one.why };
  });
  return read.every((one) => one !== null) ? read : null;
}

export class Audit {
  readonly desk: Desk;
  readonly files: AuditFiles;
  /** The paper of the last run, whatever is filled in since. */
  #paper = "";
  /** What was said of the folder for its files, where there was none. */
  #refused: string | null = null;
  #starting = false;

  constructor(desk: Desk, files: AuditFiles) {
    this.desk = desk;
    this.files = files;
  }

  get paper(): string {
    return this.#paper;
  }

  get refused(): string | null {
    return this.#refused;
  }

  /** Whether the form names a paper. */
  isNamed(command: Command): boolean {
    return pathsIn(this.desk.of(command).entries.paper).length > 0;
  }

  /** Puts in the form what was dropped on the window. What it held already goes with this paper, and
   * not with another one. A paper is never where its own numbers come from. */
  take(command: Command, dropped: { paper: string | null; outputs: readonly string[] }): void {
    const { entries } = this.desk.of(command);
    const named = pathsIn(entries.paper);
    const { paper, outputs } = dropped;
    const isNew = paper !== null && !named.some((one) => samePath(one, paper));
    const papers = isNew ? [paper] : named;
    const before = isNew && named.length > 0 ? [] : pathsIn(entries.against);
    if (isNew) this.desk.fill(command, "paper", papers);
    const against = outputs.reduce(withPath, before);
    const others = against.filter((one) => !papers.some((itself) => samePath(itself, one)));
    this.desk.fill(command, "against", others);
  }

  /** Audits what was asked for. The form can change while the shell makes the folder, and what the
   * person said yes to does not. */
  async start(command: Command, { paper, folder, values }: Asked): Promise<void> {
    if (this.#starting || this.desk.of(command).run?.kind === "running") return;
    this.#starting = true;
    this.#refused = null;
    const more = await this.#places(paper);
    this.#starting = false;
    this.#paper = paper;
    this.desk.run(command, { folder, values, more: { json: true, ...more } });
  }

  /** Where the engine is to write each file. Without a folder for them the paper is audited all the
   * same, and there is nothing to save. */
  async #places(paper: string): Promise<Record<string, string>> {
    try {
      const places = await this.files.make();
      // The engine puts its comments in a copy of a Word file, and of the paper named first alone.
      const word = /\.docx$/i.test(paper);
      const these = AUDIT_FILES.filter((one) => one === "report" || word);
      return Object.fromEntries(these.map((one) => [OPTION[one], places[one]]));
    } catch (error) {
      this.#refused = saidOf(error);
      return {};
    }
  }
}

const pathsIn = (entry: Entry | undefined): string[] =>
  Array.isArray(entry) ? entry.map(pathFrom).filter((one) => one !== "") : [];

const withPath = (paths: string[], path: string): string[] =>
  paths.some((one) => samePath(one, path)) ? paths : [...paths, path];
