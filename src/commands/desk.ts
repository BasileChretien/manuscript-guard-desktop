// What the person has filled in for each command, and how each went. It outlives the screens, so
// that going to another and back loses neither a form nor a job that runs.

import type { Command } from "../engine/capabilities.ts";
import type { EngineClient, JobEvent, Outcome, RunningJob } from "../engine/client.ts";
import { begin, type Entries, type Entry, filled } from "./form.ts";

/** How much of what a job printed is kept, in characters. */
export const PRINTED_KEPT = 200_000;

export type Step = Omit<Extract<JobEvent, { kind: "step" }>, "kind">;

interface Kept {
  /** Where it runs, whatever is filled in since. */
  folder: string;
  printed: string;
  /** Whether what came first is left out. */
  cut: boolean;
}

export type Run = Kept &
  ({ kind: "running"; step: Step | null; stopping: boolean } | { kind: "ended"; outcome: Outcome });

export interface OnDesk {
  entries: Entries;
  run: Run | null;
}

export interface DeskState {
  /** Where commands work, one for all of them. */
  folder: string;
  commands: Readonly<Record<string, OnDesk>>;
}

export class Desk {
  readonly #engine: Pick<EngineClient, "run">;
  readonly #watchers = new Set<() => void>();
  readonly #jobs = new Map<string, RunningJob>();
  #state: DeskState = { folder: "", commands: {} };

  constructor(engine: Pick<EngineClient, "run">) {
    this.#engine = engine;
  }

  get state(): DeskState {
    return this.#state;
  }

  get folder(): string {
    return this.#state.folder;
  }

  readonly subscribe = (watcher: () => void): (() => void) => {
    this.#watchers.add(watcher);
    return () => this.#watchers.delete(watcher);
  };

  of(command: Command): OnDesk {
    return this.#state.commands[command.name] ?? { entries: begin(command), run: null };
  }

  setFolder(folder: string): void {
    this.#become({ ...this.#state, folder });
  }

  fill(command: Command, field: string, entry: Entry): void {
    const { entries } = this.of(command);
    this.#put(command, { entries: { ...entries, [field]: entry } });
  }

  /** Runs a command as its form is filled in, where the engine would take it. */
  run(command: Command): void {
    const { entries } = this.of(command);
    const { values, wrong } = filled(command, entries);
    const folder = this.folder.trim();
    if (folder === "" || Object.keys(wrong).length > 0 || this.#jobs.has(command.name)) return;
    const start = { folder, printed: "", cut: false, step: null, stopping: false };
    this.#put(command, { run: { kind: "running", ...start } });
    const job = this.#engine.run({ command: command.name, values, folder }, (event) =>
      this.#hear(command, event),
    );
    this.#jobs.set(command.name, job);
    void job.ended.then((outcome) => {
      this.#jobs.delete(command.name);
      const { printed = "", cut = false } = this.of(command).run ?? {};
      this.#put(command, { run: { kind: "ended", outcome, folder, printed, cut } });
    });
  }

  stop(command: Command): void {
    const { run } = this.of(command);
    if (run?.kind !== "running" || run.stopping) return;
    this.#put(command, { run: { ...run, stopping: true } });
    this.#jobs.get(command.name)?.stop();
  }

  #hear(command: Command, event: JobEvent): void {
    const { run } = this.of(command);
    if (run?.kind !== "running") return;
    if (event.kind === "step") {
      const { kind: _, ...step } = event;
      this.#put(command, { run: { ...run, step } });
      return;
    }
    const all = run.printed + event.text;
    const cut = run.cut || all.length > PRINTED_KEPT;
    this.#put(command, { run: { ...run, printed: all.slice(-PRINTED_KEPT), cut } });
  }

  #put(command: Command, change: Partial<OnDesk>): void {
    const commands = {
      ...this.#state.commands,
      [command.name]: { ...this.of(command), ...change },
    };
    this.#become({ ...this.#state, commands });
  }

  #become(state: DeskState): void {
    this.#state = state;
    for (const watcher of this.#watchers) watcher();
  }
}
