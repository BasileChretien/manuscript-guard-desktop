// The audit of a paper. The person names the paper, and the app asks for the rest: where it runs,
// findings it can read, and the files that can be saved afterwards. A paper that a journal sent them is
// read where it is kept (`their-folder.ts`). Of that one, it asks what a reviewer looks for, and says
// what a lookup would send before it asks for a yes.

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
import {
  AUDIT_FILES,
  type AuditFile,
  type AuditFiles,
  isOnlyNotOpened,
  saidOf,
} from "../shell/audit-files.ts";
import { filesIn, type Held } from "./held.ts";
import { ModelHere } from "./model-here.ts";
import type { TheirFolder } from "./their-folder.ts";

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
  /** The folder in which somebody else's paper is kept. */
  held: Held | null;
  /** Whether they want the citations of that beside their sentences. */
  cites: boolean;
}

/** What each page asks for in words of its own, and what it gives by itself. */
function known({ whose, held }: Said): { first: readonly string[]; given: readonly string[] } {
  if (whose !== "theirs") return KNOWN;
  const { first, given, kind, dry } = KNOWN;
  // The engine finds the paper in its folder, unless the folder's list cannot be read.
  const isFound = held !== null && filesIn(held).length > 0;
  const inOrder = first.flatMap((name) =>
    name === "lookup" ? [kind, name, OPTION.cited] : name === "paper" && isFound ? [] : [name],
  );
  return { first: inOrder, given: [...given, dry, OPTION.draft, ...(isFound ? ["paper"] : [])] };
}

/** The steps of an audit the app has words for. */
export const STEPS = ["read", "numbers", "words", "lookup", "report"] as const;

/** The fields of `audit`: those asked for first, and the others in the engine's order. The engine can
 * audit a package with no paper. This screen is for a paper. */
export function parted(command: Command, said: Said): Parted {
  const fields = fieldsOf(command).map((one) =>
    one.name === "paper" ? { ...one, required: true } : one,
  );
  const { first, given } = known(said);
  return {
    first: first.flatMap((name) => fields.filter((one) => one.name === name)),
    others: fields.filter((one) => ![...first, ...given].includes(one.name)),
  };
}
export type Parted = { first: Field[]; others: Field[] };

/** An audit as the person asked for it, or a comparison of two versions. */
export interface Asked {
  values: Record<string, unknown>;
  /** The paper itself: the first that is named, or the newest version of one that is kept. */
  paper: string;
  /** That with what goes with it. */
  papers: readonly string[];
  /** The version before it, where the two are compared. */
  before: string | null;
  /** The folder in which somebody else's paper is kept, or `null` for one of the person's own. */
  theirs: string | null;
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
export function asked(command: Command, desk: Desk, { whose, held, cites }: Said): Wanted {
  const { values: typed, wrong: refused } = filled(
    command,
    askedFor(desk.of(command).entries, whose),
  );
  const wrong: Filled["wrong"] = {
    ...refused,
    ...(whose === null && { whose: { kind: "missing" } }),
  };
  const found = held ? filesIn(held) : [];
  const papers = found.length > 0 ? found : ((typed.paper ?? []) as string[]);
  const [paper] = papers;
  if (paper === undefined) return { wrong: { ...wrong, paper: { kind: "missing" } }, audit: null };
  const folder = held?.folder ?? folderOf(paper);
  if (folder === null) return { wrong: { ...wrong, paper: { kind: "not-whole" } }, audit: null };
  if (whose === null || Object.keys(wrong).length > 0) return { wrong, audit: null };
  const values = { ...typed, ...(found.length > 0 && { paper: [folder] }) };
  const looksUp = typed.lookup === true && typed[KNOWN.dry] !== true;
  const tells = looksUp && whose === "theirs";
  const what = { paper, papers, before: null, theirs: held?.folder ?? null, folder, whose };
  const files = filesFor(paper, whose, cites);
  return { wrong, audit: { values, ...what, sends: looksUp && !tells, tells, files } };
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
  /** Where a paper somebody else wrote is kept. */
  readonly theirs: TheirFolder;
  /** What a model of this computer makes of that one, where the journal allows it. */
  readonly model: ModelHere;
  readonly #watchers = new Set<() => void>();
  /** Whose paper it is, as was said last, and of which: of none yet where it was said before one was
   * named. */
  #answer: { whose: Whose | null; of: string } = { whose: null, of: "" };
  /** The last run of each command, whatever is filled in since. */
  readonly #last = new Map<string, Asked>();
  /** The command that ran last. The files are of its run alone: those of the one before went. */
  #latest: string | null = null;
  /** What was said of the folder for its files, where there was none. */
  #refused: string | null = null;
  #starting = false;
  /** Until the files of the last run are noted, none of them is to go. */
  #noting: Promise<void> = Promise.resolve();

  constructor(desk: Desk, files: AuditFiles, theirs: TheirFolder) {
    this.desk = desk;
    this.files = files;
    this.theirs = theirs;
    this.model = new ModelHere(theirs, files, () => this.isReading);
  }

  last(command: Command): Asked | null {
    return this.#last.get(command.name) ?? null;
  }

  /** The last run of this command where it was of the paper that the page is about now. */
  run(command: Command): Run | null {
    const last = this.last(command);
    const isHere = last !== null && last.theirs === (this.theirs.state.held?.folder ?? null);
    return isHere ? this.desk.of(command).run : null;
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

  /** Whose the paper is that the form names. Of another one, however it came there, they have said
   * nothing. */
  whose(command: Command): Whose | null {
    const { whose, of } = this.#answer;
    return of === "" || samePath(of, this.#named(command)) ? whose : null;
  }

  say(command: Command, whose: Whose): void {
    this.#become({ whose, of: this.#named(command) });
  }

  /** Holds what was said before a paper was named to the one that is named now. A path is typed letter
   * by letter, so this waits until the person has left it. */
  settle(command: Command): void {
    const of = this.#named(command);
    if (this.#answer.of === "" && of !== "") this.#become({ ...this.#answer, of });
  }

  /** Keeps the paper that the form names in this folder, and opens that. What its numbers come from
   * stays in the form: it can have been dropped with the paper. */
  async keep(command: Command, folder: string): Promise<void> {
    const { entries } = this.desk.of(command);
    if (!(await this.theirs.keep(pathsIn(entries.paper), folder))) return;
    this.#begin(command, { against: entries.against ?? [] });
  }

  /** Opens a folder in which somebody else's paper is kept. */
  async open(command: Command, folder: string): Promise<void> {
    if (await this.theirs.open(folder)) this.#begin(command, {});
  }

  /** Leaves it as it is, for another paper. */
  leave(command: Command): void {
    if (!this.theirs.state.held) return;
    this.theirs.leave();
    if (!this.theirs.state.held) this.#begin(command, {});
  }

  /** Asks whether somebody else's paper is to be deleted. The app's own files there go before all is
   * listed: they are open as long as the app has them, and are not the person's to be asked about. One
   * that the person wrote in is, and is in the list. */
  async askToDelete(): Promise<void> {
    const { held, doing } = this.theirs.state;
    if (!held || doing || this.isReading) return;
    this.#latest = null;
    await this.#noting;
    await this.files.drop(held.folder).catch(() => {});
    await this.theirs.askToDelete();
  }

  /** What the person answered. Of a paper that is deleted nothing stays in the window. */
  async answer(command: Command, yes: boolean): Promise<void> {
    await this.theirs.answer(yes);
    // What the person wrote in the app's files has become theirs.
    if (!yes) void this.theirs.look();
    if (this.theirs.state.held || !this.theirs.state.went) return;
    this.desk.clear();
    this.#last.clear();
    this.#begin(command, {});
  }

  /** Begins the form anew, for another paper. */
  #begin(command: Command, entries: Entries): void {
    this.desk.refill(command, entries);
    this.#become({ whose: null, of: "" });
  }

  #become(answer: { whose: Whose | null; of: string }): void {
    this.#answer = answer;
    for (const watcher of this.#watchers) watcher();
  }

  /** The paper itself, as the form names it. */
  #named(command: Command): string {
    return pathsIn(this.desk.of(command).entries.paper)[0] ?? "";
  }

  get refused(): string | null {
    return this.#refused;
  }

  /** Whether the form names a paper. */
  isNamed(command: Command): boolean {
    return this.#named(command) !== "";
  }

  /** Puts in the form what was dropped on the window. What it held already goes with this paper, and
   * not with another one: the folder of one that a journal sent is left as it is, or this one is put off
   * where that is in use. A paper is never where its own numbers come from. */
  take(command: Command, dropped: { paper: string | null; outputs: readonly string[] }): void {
    const { paper, outputs } = dropped;
    if (paper !== null) {
      this.leave(command);
      // It stays open while something is done with it, and takes no other paper.
      if (this.theirs.state.held) {
        this.theirs.putOff([paper, ...outputs]);
        return;
      }
    }
    this.settle(command);
    const { entries } = this.desk.of(command);
    const named = pathsIn(entries.paper);
    const isNew = paper !== null && !named.some((one) => samePath(one, paper));
    const papers = isNew ? [paper] : named;
    const before = isNew && named.length > 0 ? [] : pathsIn(entries.against);
    if (isNew) this.desk.fill(command, "paper", papers);
    const against = outputs.reduce(withPath, before);
    const others = against.filter((one) => !papers.some((itself) => samePath(itself, one)));
    this.desk.fill(command, "against", others);
    this.settle(command);
  }

  /** Audits or compares what was asked for. The form can change while the shell makes the folder, and
   * what the person said yes to does not. */
  async start(command: Command, audit: Asked): Promise<void> {
    if (this.isReading || this.theirs.state.doing) return;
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
    const ended = this.desk.run(command, { folder, values, more });
    // One that got no folder wrote nothing: what is there is of the audit before it, and can have been
    // written in since.
    const isMade = Object.keys(places).length > 0;
    this.#noting = ended.then(() => (isMade ? this.files.note() : undefined)).catch(() => {});
  }

  /** Has the person save one of the files of this run. What they saved can be in the folder of the paper,
   * also where it was not opened then. */
  async save({ theirs }: Asked, which: AuditFile, name: string): Promise<boolean> {
    let isSaved = false;
    try {
      isSaved = await this.files.save(which, name, theirs);
      return isSaved;
    } catch (error) {
      isSaved = isOnlyNotOpened(error);
      throw error;
    } finally {
      if (isSaved && theirs !== null) void this.theirs.look();
    }
  }

  /** Where the engine is to write each file. Without a folder for them the paper is audited all the
   * same, and there is nothing to save. */
  async #places({ files, theirs }: Asked): Promise<Record<string, string>> {
    await this.#noting;
    try {
      const places = await this.files.make(theirs);
      return Object.fromEntries(files.map((one) => [OPTION[one], places[one]]));
    } catch (error) {
      this.#refused = saidOf(error);
      return {};
    }
  }
}

/** The paths a field of several holds, as they are meant. */
export const pathsIn = (entry: Entry | undefined): string[] =>
  Array.isArray(entry) ? entry.map(pathFrom).filter((one) => one !== "") : [];

const withPath = (paths: string[], path: string): string[] =>
  paths.some((one) => samePath(one, path)) ? paths : [...paths, path];
