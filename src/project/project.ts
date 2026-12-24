// The project that is open: what to do now, what the last check found, and how both follow the files.
// The app looks at it when it is opened and each time a file in it changes.

import type { EngineClient, JobEvent, Outcome, RunningJob } from "../engine/client.ts";
import { type Report, readReport } from "../findings/findings.ts";
import { saidOf } from "../shell/audit-files.ts";
import { type Next, readNext } from "./next.ts";

/** Tells when something in a folder has changed and then stayed still. */
export interface Watcher {
  /** Watches this folder, and no longer the one before. */
  watch: (folder: string, changed: () => void) => Promise<void>;
  leave: () => Promise<void>;
}

/** The engine's two commands the app looks at a project with. */
type Look = "next" | "check";

export interface ProjectState {
  /** The folder the person named, or `null` where no project is open. */
  folder: string | null;
  doing: Look | null;
  next: Next | null;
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

const CLOSED: ProjectState = {
  folder: null,
  doing: null,
  next: null,
  report: null,
  before: null,
  old: { next: false, check: false },
  failed: null,
  unwatched: null,
};

export class Project {
  /** The app's own turn with the engine, which gives way to the person's. */
  readonly #engine: { own: EngineClient["run"] };
  readonly #watcher: Watcher;
  readonly #told = new Set<() => void>();
  #state = CLOSED;
  #job: RunningJob | null = null;
  /** Counts the projects opened and left, so that what is still said of an earlier one is not heard. */
  #visit = 0;
  /** Counts the changes, so that what was begun before one is known to be old. */
  #changes = 0;
  /** Whether to look again once this look has ended. */
  #again = false;

  constructor(engine: { own: EngineClient["run"] }, watcher: Watcher) {
    this.#engine = engine;
    this.#watcher = watcher;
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
    void this.#watcher.leave();
    this.#become(CLOSED);
  }

  /** Looks at the project now, or again once the look that goes on has ended: stopped at each change,
   * it would never end for a person who saves often. */
  look(): void {
    if (this.#state.folder === null) return;
    if (this.#state.doing === null) void this.#go(this.#visit);
    else this.#again = true;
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

  /** What a change did comes first. In a folder not known to be a project, what it is does. */
  async #round(visit: number): Promise<void> {
    const known = this.#state.next?.kind === "project";
    if (known && !(await this.#run("check", visit))) return;
    if (!(await this.#run("next", visit))) return;
    if (!known && this.#state.next?.kind === "project") await this.#run("check", visit);
  }

  /** Whether the look can go on: not where the project was left, nor where the app gave way to a
   * command of the person's, which may have changed the project. */
  async #run(command: Look, visit: number): Promise<boolean> {
    const changes = this.#changes;
    let printed = "";
    const hear = (event: JobEvent) => {
      if (event.kind === "output" && event.stream === "stderr") printed += event.text;
    };
    this.#become({ doing: command });
    const job = { command, values: { json: true }, folder: this.#state.folder ?? "" };
    this.#job = this.#engine.own(job, hear);
    const outcome = await this.#job.ended;
    if (visit !== this.#visit) return false;
    if (outcome.kind === "stopped") {
      this.#again = true;
      return false;
    }
    const json = outcome.kind === "done" ? outcome.json : null;
    const read = command === "next" ? this.#readNext(json) : this.#readCheck(json);
    if (!read) {
      this.#become({ failed: { command, outcome, printed } });
      return true;
    }
    const old = { ...this.#state.old, [command]: changes !== this.#changes };
    this.#become({ ...read, old });
    if (command === "next") await this.#watch(visit);
    return visit === this.#visit;
  }

  #readNext(json: unknown): Partial<ProjectState> | null {
    const next = readNext(json);
    if (!next) return null;
    // Why the project could not be checked is then in what the engine says of it.
    return next.kind === "project" ? { next } : { next, failed: null };
  }

  #readCheck(json: unknown): Partial<ProjectState> | null {
    const report = readReport(json);
    return report && { report, before: this.#state.report };
  }

  /** The folder that is watched, as the engine names it. */
  #watched: { visit: number; root: string } | null = null;

  /** Watches the project's own folder, which can be above the one the person named. */
  async #watch(visit: number): Promise<void> {
    const root = this.#state.next?.root ?? "";
    if (this.#watched?.visit === visit && this.#watched.root === root) return;
    this.#watched = { visit, root };
    try {
      await this.#watcher.watch(root, () => this.#changed(visit));
      if (visit === this.#visit) this.#become({ unwatched: null });
    } catch (error) {
      if (visit === this.#visit) this.#become({ unwatched: saidOf(error) });
    }
  }

  #changed(visit: number): void {
    if (visit !== this.#visit) return;
    this.#changes += 1;
    this.#become({ old: { next: true, check: true } });
    this.look();
  }

  #become(change: Partial<ProjectState>): void {
    this.#state = { ...this.#state, ...change };
    for (const told of this.#told) told();
  }
}
