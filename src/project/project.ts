// The project that is open: what to do now, what the last check found, and how both follow the files.
// The app looks at it when it is opened and each time a file in it changes.

import { isWithin, samePath } from "../commands/paths.ts";
import type { JobEvent, Outcome, RunningJob } from "../engine/client.ts";
import { type Report, readReport } from "../findings/findings.ts";
import { saidOf } from "../shell/audit-files.ts";
import { type Next, readNext } from "./next.ts";
import type { Turns } from "./turns.ts";

/** What is said of a folder that is watched: that files in it are changing, that they have been still
 * for a moment, or that the folder went, and is no longer watched. */
export type Said = "changing" | "still" | "lost";

export interface Watcher {
  /** Watches this folder, and no longer the one before. Of one that is not watched whole, only what
   * comes into it and goes from it is told. */
  watch: (folder: string, whole: boolean, says: (said: Said) => void) => Promise<void>;
  leave: () => Promise<void>;
}

/** How long the first look waits for the folder to be watched, in milliseconds. A large one on another
 * computer takes longer, and is then read a second time. */
const SOON = 1000;

/** How long after a folder could not be watched it is tried again, in milliseconds. One on another
 * computer can be away for a while. */
export const RETRIED = 15_000;

/** The engine's two commands the app looks at a project with. */
type Look = "next" | "check";

export interface ProjectState {
  /** The folder the person named, or `null` where no project is open. */
  folder: string | null;
  doing: Look | null;
  /** Whether that waits for another command to end: the person's, or an agent's. */
  waiting: boolean;
  /** Whether files are changing, and have not been still since. */
  changing: boolean;
  /** Counts what was said of the folder, for who follows its files. */
  changes: number;
  next: Next | null;
  /** Whether the folder is a project, by what the engine said last. A check says so too, where `next`
   * could not say anew what the folder is. */
  isProject: boolean;
  report: Report | null;
  /** What the check before found. */
  before: Report | null;
  /** Which of the two are from before a change. */
  old: Readonly<Record<Look, boolean>>;
  /** What could not be read the last time, and what the engine printed. */
  failed: { command: Look; outcome: Outcome; printed: string } | null;
  /** Why the folder is not watched, where it is not. */
  unwatched: string | null;
}

/** What one run of the engine said, or why it could not be read. */
type Found = Partial<Pick<ProjectState, "next" | "report" | "failed">>;

/** Whether a run came to its end and gave nothing that can be read. */
const gaveNothing = ({ failed }: Found): boolean => failed?.outcome.kind === "done";

export const CLOSED: ProjectState = {
  folder: null,
  doing: null,
  waiting: false,
  changing: false,
  changes: 0,
  next: null,
  isProject: false,
  report: null,
  before: null,
  old: { next: false, check: false },
  failed: null,
  unwatched: null,
};

/** The own folder of the project that is open, where this folder is it or is in it. */
export function rootOf({ folder, next }: ProjectState, named: string): string | null {
  const root = next?.root ?? folder;
  return root !== null && isWithin(named, root) ? root : null;
}

export class Project {
  /** The app's own turn with the engine, which gives way to the person's. */
  readonly #engine: Pick<Turns, "own">;
  readonly #watcher: Watcher;
  /** Whether the engine's `check` can also say what to do now, from the same run. */
  readonly #joins: () => boolean;
  readonly #told = new Set<() => void>();
  #state = CLOSED;
  #job: RunningJob | null = null;
  /** Counts the projects opened and left, so that what is still said of an earlier one is not heard. */
  #visit = 0;
  /** Counts the changes, so that what was begun before one is known to be old. */
  #changes = 0;
  /** Whether to look again once this look has ended. */
  #again = false;
  /** Whether the engine has begun to read in this look, or in the last one. */
  #read = false;
  /** The folder that is watched, or is about to be. */
  #watching: { folder: string; whole: boolean; begun: Promise<void> } | null = null;
  #leaving: Promise<void> = Promise.resolve();
  /** Watches again a folder that could not be. */
  #later: ReturnType<typeof setTimeout> | undefined;

  constructor(engine: Pick<Turns, "own">, watcher: Watcher, joins = () => false) {
    this.#engine = engine;
    this.#watcher = watcher;
    this.#joins = joins;
  }

  get state(): ProjectState {
    return this.#state;
  }

  readonly subscribe = (told: () => void): (() => void) => {
    this.#told.add(told);
    return () => this.#told.delete(told);
  };

  open(folder: string): void {
    this.leave();
    this.#become({ folder });
    this.look();
  }

  leave(): void {
    if (this.#state.folder === null) return;
    this.#visit += 1;
    this.#job?.stop();
    this.#watching = null;
    clearTimeout(this.#later);
    // A folder that could not be left is left when the next one is watched.
    this.#leaving = this.#watcher.leave().catch(() => {});
    this.#become(CLOSED);
  }

  /** Looks at the project now, or again once the look that goes on has ended: stopped at each change,
   * it would never end for a person who saves often. */
  look(): void {
    if (this.#state.folder === null) return;
    if (this.#state.doing === null) void this.#go(this.#visit);
    else this.#again = true;
  }

  /** The paper was built in this folder. That is not watched, and changes what a check says of it. */
  built(folder: string): void {
    const root = this.#state.next?.root;
    if (!root || !samePath(root, folder)) return;
    this.#changes += 1;
    this.#become({ old: { next: true, check: true } });
    this.look();
  }

  /** The app is about to save a file of the project in this folder. What this gives is called once that
   * is done: what was found is old then. The folder says that it changed too, in a moment, and is looked
   * at when it does. */
  saving(folder: string): () => void {
    const { changes } = this.#state;
    return () => {
      const root = this.#state.next?.root;
      if (!root || !samePath(root, folder)) return;
      this.#changes += 1;
      this.#become({ old: { next: true, check: true } });
      // Nothing is heard of a folder that is not watched, or it was all heard before this was known.
      const isHeard = changes !== this.#state.changes && !this.#state.changing;
      if (this.#watching === null || isHeard) this.look();
    };
  }

  async #go(visit: number): Promise<void> {
    do {
      this.#again = false;
      this.#become({ failed: null });
      await this.#round(visit);
      if (visit !== this.#visit) return;
    } while (this.#again);
    this.#become({ doing: null });
  }

  /** What a change did comes first. In a folder not known to be a project, what it is does, unless one
   * run can say both. One with no project in it is not checked. */
  async #round(visit: number): Promise<void> {
    const kind = this.#state.next?.kind;
    const known = kind === "project";
    const checks = known || (this.#joins() && kind !== "none");
    const first = checks ? "check" : "next";
    this.#read = false;
    this.#become({ doing: first });
    // Before anything is read, or a change made meanwhile would be missed.
    await soon(this.#watch());
    if (visit !== this.#visit) return;
    const found = await this.#run(first, visit);
    if (!found) return;
    let { failed = null } = found;
    if (known) this.#become({ failed });
    if (checks && !found.next) {
      const said = await this.#run("next", visit);
      if (!said) return;
      // Of what is no project, or cannot be read, that says why it could not be checked.
      if (said.next && said.next.kind !== "project") failed = null;
      // What failed may be what to do now, and not the check, which can still be made by itself.
      else if (this.#joins() && gaveNothing(found) && (said.next || gaveNothing(said))) {
        const alone = await this.#run("check", visit, false);
        if (!alone) return;
        failed = alone.failed ?? null;
      }
      failed = said.failed ?? failed;
    }
    this.#become({ failed });
    await soon(this.#watch());
    if (visit !== this.#visit || checks || this.#again) return;
    if (this.#state.next?.kind !== "project") return;
    const last = await this.#run("check", visit);
    if (last?.failed) this.#become({ failed: last.failed });
  }

  /** What the engine said, or why it could not be read. It is `null` where the look cannot go on: the
   * project was left, or the app gave way to a command of the person's, which may have changed it. */
  async #run(command: Look, visit: number, joins = this.#joins()): Promise<Found | null> {
    let changes = this.#changes;
    let printed = "";
    const wasRead = this.#read;
    const hear = (event: JobEvent) => {
      if (event.kind === "output" && event.stream === "stderr") printed += event.text;
      if (event.kind !== "waiting" || visit !== this.#visit) return;
      // It has read nothing yet.
      this.#read = wasRead;
      this.#become({ waiting: true });
    };
    const begun = () => {
      if (visit !== this.#visit) return;
      changes = this.#changes;
      // All that changed so far is read in this look.
      if (!this.#read) this.#again = false;
      this.#read = true;
      this.#become({ waiting: false });
    };
    this.#become({ doing: command, waiting: true });
    const values = { json: true, ...(command === "check" && joins && { next: true }) };
    const job = { command, values, folder: this.#state.folder ?? "" };
    this.#job = this.#engine.own(job, hear, begun);
    const outcome = await this.#job.ended;
    if (visit !== this.#visit) return null;
    if (outcome.kind === "stopped") {
      this.#again = true;
      return null;
    }
    const json = outcome.kind === "done" ? outcome.json : null;
    const report = command === "check" ? readReport(json) : null;
    const next = readNext(command === "next" ? json : report && (json as { next?: unknown }).next);
    if (!report && !next) return { failed: { command, outcome, printed } };
    const old = this.#state.changing || changes !== this.#changes;
    const found = {
      ...(report && { report, before: this.#state.report }),
      ...(next && { next }),
    };
    const dated = { ...(report && { check: old }), ...(next && { next: old }) };
    const isProject = next ? next.kind === "project" : true;
    this.#become({ ...found, isProject, old: { ...this.#state.old, ...dated } });
    return found;
  }

  /** Watches the project's own folder, which can be above the one the person named, unless it is
   * watched already. One that could not be is tried again at the next look, or after a while. */
  #watch(): Promise<void> {
    const { next, folder: named } = this.#state;
    const folder = next?.root || (named ?? "");
    // Of a folder that is no project, and can hold anything, only what comes and goes is of use.
    const whole = next?.kind !== "none";
    const now = this.#watching;
    if (now?.whole === whole && samePath(now.folder, folder)) return now.begun;
    clearTimeout(this.#later);
    const one = { folder, whole, begun: Promise.resolve() };
    const here = () => this.#watching === one;
    const begin = async () => {
      try {
        await this.#leaving;
        if (!here()) return;
        await this.#watcher.watch(folder, whole, (said) => {
          if (here()) this.#hear(said);
        });
        if (!here()) return;
        this.#become({ unwatched: null });
        // What was read before that may have changed since.
        if (this.#read) this.look();
      } catch (error) {
        if (!here()) return;
        this.#watching = null;
        this.#later = setTimeout(() => void this.#watch(), RETRIED);
        this.#become({ unwatched: saidOf(error) });
      }
    };
    this.#watching = one;
    this.#become({ changing: false });
    one.begun = begin();
    return one.begun;
  }

  #hear(said: Said): void {
    this.#changes += 1;
    if (said === "lost") this.#watching = null;
    this.#become({
      changing: said === "changing",
      changes: this.#state.changes + 1,
      old: { next: true, check: true },
    });
    if (said !== "changing") this.look();
  }

  #become(change: Partial<ProjectState>): void {
    this.#state = { ...this.#state, ...change };
    for (const told of this.#told) told();
  }
}

/** Waits for what has begun, though not for long. */
const soon = (begun: Promise<void>): Promise<void> =>
  Promise.race([begun, new Promise<void>((resolve) => setTimeout(resolve, SOON))]);
