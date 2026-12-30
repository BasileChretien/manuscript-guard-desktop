// The audit of a paper. The person names the paper, and the app asks for the rest: where it runs,
// findings it can read, and the files that can be saved afterwards. Of a paper that a journal sent
// them, it asks what a reviewer looks for, and says what a lookup would send before it asks for a yes.

import type { Desk, Run } from "../commands/desk.ts";
import {
  type Entries,
  type Entry,
  type Field,
  type Filled,
  fieldsOf,
  filled,
} from "../commands/form.ts";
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
  /** The kind of study. */
  kind: "design",
} as const;
export const OPTION = {
  ...{ report: "pdf", commented: "commented", cited: "cited" },
  /** With it the engine takes the paper as one sent in confidence, and names no skill of an agent. */
  draft: "report_draft",
} as const;
/** The same as a person types it, and as the engine names it. */
export const WRITTEN = {
  ...{ report: "--pdf", commented: "--commented", cited: "--cited", draft: "--report-draft" },
} as const;

/** Whose the paper is: the person's own, or one that was sent to them to review. */
export const WHOSE = ["mine", "theirs"] as const;
export type Whose = (typeof WHOSE)[number];

/** The kinds of study the engine reads a paper differently for, which the app has words for. */
export const STUDIES = ["trial", "observational"] as const;

/** What the person said of the paper that is no argument of the engine's. */
export interface Said {
  whose: Whose | null;
  /** Whether they want the citations of somebody else's paper beside their sentences. */
  cites: boolean;
  /** Whether somebody else's paper is a revised version of one they read before (`revision.ts`). */
  again: boolean;
}
const UNSAID: Said = { whose: null, cites: false, again: false };

/** What each page asks for in words of its own, and what it gives by itself. */
function known(whose: Whose | null): { first: readonly string[]; given: readonly string[] } {
  if (whose !== "theirs") return KNOWN;
  const { first, given, kind, dry } = KNOWN;
  const inOrder = first.flatMap((name) =>
    name === "lookup" ? [kind, name, OPTION.cited] : [name],
  );
  return { first: inOrder, given: [...given, dry, OPTION.draft] };
}

/** The steps of an audit the app has words for. */
export const STEPS = ["read", "numbers", "words", "lookup", "report"] as const;

/** The fields of `audit`: those asked for first, and the others in the engine's order. The engine can
 * audit a package with no paper. This screen is for a paper. */
export function parted(command: Command, whose: Whose | null): Parted {
  const fields = fieldsOf(command).map((one) =>
    one.name === "paper" ? { ...one, required: true } : one,
  );
  const { first, given } = known(whose);
  return {
    first: first.flatMap((name) => fields.filter((one) => one.name === name)),
    others: fields.filter((one) => ![...first, ...given].includes(one.name)),
  };
}
export type Parted = { first: Field[]; others: Field[] };

/** An audit as the person asked for it, or a comparison of two versions. */
export interface Asked {
  values: Record<string, unknown>;
  /** The paper itself: the first that is named, or its revised version. */
  paper: string;
  /** Where it runs: the folder the paper is in. */
  folder: string;
  /** Whether it sends something off this computer. */
  sends: boolean;
  /** Whether it says what a lookup would send, and sends nothing. */
  tells: boolean;
  whose: Whose;
  /** What the engine is to write beside its findings, for the app to save. */
  files: readonly AuditFile[];
}
/** What the form asks for, or what stops it. */
export type Wanted = { wrong: Filled["wrong"]; audit: Asked | null };

/** What the form asks for, or `null` where something stops it: this screen needs a paper, and to be
 * told where it is and whose. */
export function asked(command: Command, desk: Desk, { whose, cites }: Said): Wanted {
  const form = filled(command, askedFor(desk.of(command).entries, whose));
  const { values } = form;
  const wrong: Filled["wrong"] = {
    ...form.wrong,
    ...(whose === null && { whose: { kind: "missing" } }),
  };
  const [paper] = Array.isArray(values.paper) ? (values.paper as string[]) : [];
  if (paper === undefined) return { wrong: { ...wrong, paper: { kind: "missing" } }, audit: null };
  const folder = folderOf(paper);
  if (folder === null) return { wrong: { ...wrong, paper: { kind: "not-whole" } }, audit: null };
  if (whose === null || Object.keys(wrong).length > 0) return { wrong, audit: null };
  const looksUp = values.lookup === true && values[KNOWN.dry] !== true;
  const tells = looksUp && whose === "theirs";
  const files = filesFor(paper, whose, cites);
  const audit = { values, paper, folder, sends: looksUp && !tells, tells, whose, files };
  return { wrong, audit };
}

function filesFor(paper: string, whose: Whose, cites: boolean): AuditFile[] {
  const isTheirs = whose === "theirs";
  // The engine puts its comments in a copy of a Word file, and of the paper named first alone.
  const isWord = /\.docx$/i.test(paper);
  const wanted = { report: true, commented: isWord, cited: isTheirs && cites, draft: isTheirs };
  return AUDIT_FILES.filter((one) => wanted[one]);
}

/** What is filled in, but for what the app gives by itself for somebody else's paper: it is not in that
 * form, so what the person put there for one of their own is not meant. */
function askedFor(entries: Entries, whose: Whose | null): Entries {
  if (whose !== "theirs") return entries;
  const given: readonly string[] = [KNOWN.dry, OPTION.cited, OPTION.draft];
  return Object.fromEntries(Object.entries(entries).filter(([name]) => !given.includes(name)));
}

/** The lookup itself, of a paper whose audit has said what it would send. */
export const lookedUp = (told: Asked): Asked => ({ ...told, tells: false, sends: true });

/** A file the engine was asked for and could not write. */
export interface Missing {
  /** Which of those that can be saved, or `null` for another the person asked for. */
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
  // One of the same kind that the person named themself is none of the app's.
  const given = AUDIT_FILES.filter((file) => OPTION[file] in run.more);
  const missing = readMissing(run.outcome.json, given);
  const isThere = (file: AuditFile) => !missing?.some((one) => one.file === file);
  return missing && { written: given.filter(isThere), missing };
}

function readMissing(json: unknown, given: readonly AuditFile[]): Missing[] | null {
  const all = isObject(json) ? (json.not_written ?? []) : null;
  if (!Array.isArray(all)) return null;
  const read = all.map((one) => {
    if (!isObject(one) || !isText(one.option) || !isText(one.why)) return null;
    return { file: given.find((file) => WRITTEN[file] === one.option) ?? null, why: one.why };
  });
  return read.every((one) => one !== null) ? read : null;
}

export class Audit {
  readonly desk: Desk;
  readonly files: AuditFiles;
  readonly #watchers = new Set<() => void>();
  /** What was said last, and of which paper: of none yet where it was said before one was named. */
  #answer: Said & { of: string } = { ...UNSAID, of: "" };
  /** The last run of each command, whatever is filled in since. */
  readonly #last = new Map<string, Asked>();
  /** The command that ran last. The files are of its run alone: those of the one before went. */
  #latest: string | null = null;
  /** What was said of the folder for its files, where there was none. */
  #refused: string | null = null;
  #starting = false;
  /** The last paper that was named, whatever the form names now: what is in the form of a comparison is
   * of this one. */
  #compared = "";

  constructor(desk: Desk, files: AuditFiles) {
    this.desk = desk;
    this.files = files;
  }

  last(command: Command): Asked | null {
    return this.#last.get(command.name) ?? null;
  }

  /** Whether the files the app has are of this command's last run. */
  hasFilesOf(command: Command): boolean {
    return this.#latest === command.name;
  }

  /** Whether a paper is read now. The next run takes the place of its files. */
  get isReading(): boolean {
    const commands = Object.values(this.desk.state.commands);
    return this.#starting || commands.some(({ run }) => run?.kind === "running");
  }

  readonly subscribe = (watcher: () => void): (() => void) => {
    this.#watchers.add(watcher);
    return () => this.#watchers.delete(watcher);
  };

  /** What the person said of the paper that the form names. Of another one, however it came there, they
   * have said nothing. */
  said(command: Command): Said {
    const { of } = this.#answer;
    return of === "" || samePath(of, this.#named(command)) ? this.#answer : UNSAID;
  }

  /** `comparing` is the engine's `compare`, where it has one. */
  say(command: Command, said: Partial<Said>, comparing?: Command): void {
    const before = this.#answer;
    const next = { ...this.said(command), ...said, of: this.#named(command) };
    const now = { ...next, again: next.again && next.whose === "theirs" };
    // The kind of study was said of the paper before. A reviewer sees it as said of this one. Where the
    // revised version was emptied, that is the paper the comparison was of.
    const was = before.of === "" && before.again ? this.#compared : before.of;
    const isAnother = was !== "" && !samePath(was, now.of);
    if (isAnother && [before.whose, now.whose].includes("theirs")) {
      this.desk.fill(command, KNOWN.kind, "");
    }
    this.#holdTo(now.of, comparing);
    this.#become(now);
  }

  /** Empties the form of a comparison, for another paper. The version before, the letter and the comments
   * there are of one paper, and the report on another would quote them. While none is named, nothing is
   * known of the next. */
  #holdTo(paper: string, comparing: Command | undefined): void {
    if (paper === "") return;
    const isAnother = this.#compared !== "" && !samePath(this.#compared, paper);
    if (isAnother && comparing) this.desk.refill(comparing, {});
    this.#compared = paper;
  }

  /** Holds what was said before a paper was named to the one that is named now. A path is typed letter
   * by letter, so this waits until the person has left it. */
  settle(command: Command, comparing?: Command): void {
    const of = this.#named(command);
    this.#holdTo(of, comparing);
    if (this.#answer.of === "" && of !== "") this.#become({ ...this.#answer, of });
  }

  /** Names the revised version. A comparison sends nothing, so what the person said holds while they
   * type, and whatever they name. */
  revise(command: Command, paper: string): void {
    this.desk.fill(command, "paper", [paper]);
    const of = this.#named(command);
    if (of !== "") this.#compared = of;
    this.#become({ ...this.#answer, of });
  }

  #become(answer: Said & { of: string }): void {
    this.#answer = answer;
    for (const watcher of this.#watchers) watcher();
  }

  /** The paper itself, as the form names it. */
  #named(command: Command): string {
    return pathsIn(this.desk.of(command).entries.paper)[0] ?? "";
  }

  /** The same as the person typed it. */
  typed(command: Command): string {
    const { paper } = this.desk.of(command).entries;
    return Array.isArray(paper) ? (paper[0] ?? "") : "";
  }

  get refused(): string | null {
    return this.#refused;
  }

  /** Whether the form names a paper. */
  isNamed(command: Command): boolean {
    return this.#named(command) !== "";
  }

  /** Puts in the form what was dropped on the window. What it held already goes with this paper, and
   * not with another one. A paper is never where its own numbers come from. */
  take(
    command: Command,
    dropped: { paper: string | null; outputs: readonly string[] },
    comparing?: Command,
  ): void {
    this.settle(command, comparing);
    const { entries } = this.desk.of(command);
    const named = pathsIn(entries.paper);
    const { paper, outputs } = dropped;
    const isNew = paper !== null && !named.some((one) => samePath(one, paper));
    // It was not dropped on the form for a revised version, which has no place for results.
    if (this.#answer.again) {
      this.#become({ ...UNSAID, of: "" });
      if (isNew) this.desk.fill(command, KNOWN.kind, "");
    }
    if (isNew) {
      if (comparing) this.desk.refill(comparing, {});
      this.#compared = paper;
    }
    const papers = isNew ? [paper] : named;
    const before = isNew && named.length > 0 ? [] : pathsIn(entries.against);
    if (isNew) this.desk.fill(command, "paper", papers);
    const against = outputs.reduce(withPath, before);
    const others = against.filter((one) => !papers.some((itself) => samePath(itself, one)));
    this.desk.fill(command, "against", others);
    this.settle(command, comparing);
  }

  /** Audits or compares what was asked for. The form can change while the shell makes the folder, and
   * what the person said yes to does not. */
  async start(command: Command, audit: Asked): Promise<void> {
    if (this.isReading) return;
    this.#starting = true;
    this.#refused = null;
    const places = await this.#places(audit);
    this.#starting = false;
    this.#latest = command.name;
    // A lookup asks more with the citations, so one that follows this asks no more than this said.
    const files = audit.files.filter((one) => OPTION[one] in places);
    this.#last.set(command.name, { ...audit, files });
    const { folder, values, tells } = audit;
    const more = { json: true, ...(tells && { [KNOWN.dry]: true }), ...places };
    this.desk.run(command, { folder, values, more });
  }

  /** Where the engine is to write each file. Without a folder for them the paper is audited all the
   * same, and there is nothing to save. */
  async #places({ files }: Asked): Promise<Record<string, string>> {
    try {
      const places = await this.files.make();
      return Object.fromEntries(files.map((one) => [OPTION[one], places[one]]));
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
