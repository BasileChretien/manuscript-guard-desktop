// What the person has filled in for each command, and how each went. It outlives the screens, so
// that going to another and back loses neither a form nor a job that runs.

import type { Command } from "../engine/capabilities.ts";
import {
  type EngineClient,
  type JobEvent,
  type Outcome,
  type RunningJob,
  waitsAfter,
} from "../engine/client.ts";
import { type Report, readReport } from "../findings/findings.ts";
import { begin, type Entries, type Entry, filled } from "./form.ts";
import { pathFrom } from "./paths.ts";

/** How much of what a job printed is kept, in characters. */
export const PRINTED_KEPT = 200_000;

/** How long, in milliseconds, what jobs print is gathered before it is told. The engine sends each
 * line by itself and a command can print thousands: a window that draws all of it again at each one
 * falls behind, and answers nothing. */
export const TOLD_EVERY = 100;

export type Step = Omit<Extract<JobEvent, { kind: "step" }>, "kind">;

interface Kept {
  /** Where it runs, whatever is filled in since. */
  folder: string;
  /** What the screen asked for beside what the person filled in. */
  more: Readonly<Record<string, unknown>>;
  printed: string;
  /** Whether what came first is left out. */
  cut: boolean;
  /** The step it is at, or was at when it ended. */
  step: Step | null;
}

/** What a screen of its own has run. */
export type Asked = Pick<Kept, "folder" | "more"> & { values: Readonly<Record<string, unknown>> };

export type Run = Kept &
  (
    | {
        kind: "running";
        stopping: boolean;
        /** The command of an AI agent that it waits for, or `null` once it runs. */
        waitsFor: string | null;
      }
    | {
        kind: "ended";
        outcome: Outcome;
        /** What it found, where it gives findings. */
        report: Report | null;
        /** What the same command found the time before, with the same values in the same folder. */
        before: Report | null;
      }
  );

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
  /** What each job has printed since it was last told. */
  readonly #gathered = new Map<string, string>();
  #telling: ReturnType<typeof setTimeout> | undefined;
  /** What each run found last, by all that was asked of it. */
  readonly #reports = new Map<string, Report>();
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

  /** Begins its form anew, with this filled in. */
  refill(command: Command, entries: Entries): void {
    this.#put(command, { entries: { ...begin(command), ...entries } });
  }

  /** Runs a command as its form is filled in, where the engine would take it. A screen of its own
   * says what it runs, which the form may no longer hold, and can ask for more than the person did.
   * It gives when that has ended. */
  run(command: Command, asked?: Asked): Promise<void> {
    const form = filled(command, this.of(command).entries);
    const sound = asked !== undefined || Object.keys(form.wrong).length === 0;
    const { folder, values, more } = asked ?? {
      folder: pathFrom(this.folder),
      values: form.values,
      more: {},
    };
    if (folder === "" || !sound || this.#jobs.has(command.name)) return Promise.resolve();
    const start = { folder, more, printed: "", cut: false, step: null };
    this.#put(command, { run: { kind: "running", ...start, stopping: false, waitsFor: null } });
    const job = this.#engine.run(
      { command: command.name, values: { ...values, ...more }, folder },
      (event) => this.#hear(command, event),
    );
    this.#jobs.set(command.name, job);
    const same = JSON.stringify([command.name, folder, values]);
    return job.ended.then((outcome) => {
      this.#jobs.delete(command.name);
      const report = outcome.kind === "done" ? readReport(outcome.json) : null;
      const before = (report && this.#reports.get(same)) ?? null;
      if (report) this.#reports.set(same, report);
      const { run } = this.of(command);
      const last = run ? this.#withGathered(command.name, run) : start;
      const kept = { folder, more, printed: last.printed, cut: last.cut, step: last.step };
      this.#put(command, { run: { kind: "ended", outcome, report, before, ...kept } });
    });
  }

  /** Forgets how it went, once it has ended. */
  forget(command: Command): void {
    if (this.of(command).run?.kind === "ended") this.#put(command, { run: null });
  }

  /** Forgets all that is filled in and all that was found, but for what runs still. */
  clear(): void {
    this.#reports.clear();
    const running = Object.entries(this.#state.commands).filter(
      ([, { run }]) => run?.kind === "running",
    );
    this.#become({ folder: "", commands: Object.fromEntries(running) });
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
    if (event.kind !== "output") {
      this.#put(command, { run: { ...run, waitsFor: waitsAfter(event) } });
      return;
    }
    this.#gathered.set(command.name, (this.#gathered.get(command.name) ?? "") + event.text);
    this.#telling ??= setTimeout(() => this.#tell(), TOLD_EVERY);
  }

  /** Tells what all the jobs have printed, at once. */
  #tell(): void {
    this.#telling = undefined;
    if (this.#gathered.size === 0) return;
    const commands = { ...this.#state.commands };
    for (const name of [...this.#gathered.keys()]) {
      const one = commands[name];
      if (one?.run) commands[name] = { ...one, run: this.#withGathered(name, one.run) };
    }
    this.#become({ ...this.#state, commands });
  }

  /** The run with what it has printed since, which is then no longer to be told. */
  #withGathered(name: string, run: Run): Run {
    const all = run.printed + (this.#gathered.get(name) ?? "");
    this.#gathered.delete(name);
    const cut = run.cut || all.length > PRINTED_KEPT;
    return { ...run, printed: all.slice(-PRINTED_KEPT), cut };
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
