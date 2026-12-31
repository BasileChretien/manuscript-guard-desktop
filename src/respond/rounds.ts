// The rounds of review of the project that is open, as the page shows them. They are read when the
// person comes to the page, and again each time a file of the project has changed while they are there.
// Reading them writes nothing. A command that writes in one gives them back as they are then.

import type { JobEvent, Outcome, RunningJob } from "../engine/client.ts";
import type { Project, ProjectState } from "../project/project.ts";
import type { Turns } from "../project/turns.ts";
import { JournalLetter, type Letters } from "./journal-letter.ts";
import { Sent } from "./sent.ts";
import { readRounds, type Told } from "./told.ts";

export const COMMAND = "respond";

export interface RoundsState {
  /** Whether they are being read, and whether that waits for another command to end. */
  doing: boolean;
  waiting: boolean;
  told: Told | null;
  /** Whether what was told is from before a change. */
  old: boolean;
  /** Why they could not be read the last time, and what the engine printed. */
  failed: { outcome: Outcome; printed: string } | null;
}

const NONE: RoundsState = { doing: false, waiting: false, told: null, old: false, failed: null };

export class Rounds {
  /** What the person has the engine write in them. */
  readonly sent: Sent;
  /** What the journal sent, whose points the person has put in one. */
  readonly letter: JournalLetter;
  /** The app's own turn with the engine, which gives way to the person's. */
  readonly #engine: Pick<Turns, "own">;
  readonly #watchers = new Set<() => void>();
  #state = NONE;
  #job: RunningJob | null = null;
  /** The project whose page the person is at. */
  #root: string | null = null;
  /** The project that what was told is of. */
  #of: string | null = null;
  #saving: Project["saving"] = () => () => {};
  /** Counts the visits to the page, so that what an earlier one asked for is not heard. */
  #visit = 0;
  /** Counts the changes of the files, and how many of them the last reading took in. */
  #changes = 0;
  #read = 0;
  /** Whether the files are still. */
  #isStill = true;

  constructor(engine: Pick<Turns, "own" | "run">, { text, store }: Letters) {
    this.#engine = engine;
    const hearing = {
      saving: (root: string) => this.#saving(root),
      take: (root: string, told: Told) => this.take(root, told),
      look: () => this.look(),
    };
    this.sent = new Sent(engine, hearing);
    this.letter = new JournalLetter({ text, run: engine.run }, store, hearing);
  }

  get state(): RoundsState {
    return this.#state;
  }

  readonly subscribe = (watcher: () => void): (() => void) => {
    this.#watchers.add(watcher);
    return () => this.#watchers.delete(watcher);
  };

  /** Hears of the project what changes in it. What was told of one is of no other. */
  follow(project: Pick<Project, "state" | "subscribe" | "saving">): () => void {
    this.#saving = (root) => project.saving(root);
    let { old, folder, report, next } = project.state;
    const hear = (now: ProjectState) => {
      // What the app finds in the project can be old by then, and is itself no change.
      const isFound = now.report !== report || now.next !== next;
      const isChanged = now.old !== old && now.old.check && !isFound;
      if (now.folder !== folder) {
        this.leave();
        this.#become(NONE);
      }
      ({ old, folder, report, next } = now);
      this.#isStill = !now.changing;
      if (isChanged) {
        this.#changes += 1;
        this.#become({ old: true });
      }
      this.#again();
    };
    return project.subscribe(() => hear(project.state));
  }

  /** The person comes to the page of this project. */
  enter(root: string): void {
    this.leave();
    if (this.#of !== root) this.#become(NONE);
    this.#of = root;
    this.#root = root;
    void this.letter.enter(root);
    void this.#go(root, this.#visit);
  }

  leave(): void {
    this.#root = null;
    this.#drop();
  }

  /** Stops the reading that goes on, or waits for its turn. Nothing more is heard of it. */
  #drop(): void {
    this.#visit += 1;
    this.#job?.stop();
    this.#job = null;
    this.#become({ doing: false, waiting: false });
  }

  /** Reads them now, unless that goes on already. */
  look(): void {
    if (this.#root !== null && !this.#state.doing) void this.#go(this.#root, this.#visit);
  }

  /** What a command said of them once it had written in one, in the project of this folder. That is as
   * they are now, unless the person is at another project. */
  take(root: string, told: Told): void {
    if (this.#root !== null && this.#root !== root) return;
    this.#of = root;
    this.#read = this.#changes;
    // A reading that has not begun would say the same.
    if (this.#state.waiting) this.#drop();
    this.#become({ told, old: false, failed: null });
  }

  /** Reads them again where a file has changed since, once the files are still. That goes before the
   * next look at the project, which can be a long one. */
  #again(): void {
    if (this.#isStill && this.#read !== this.#changes) this.look();
  }

  async #go(root: string, visit: number): Promise<void> {
    let printed = "";
    const hear = (event: JobEvent) => {
      if (event.kind === "output" && event.stream === "stderr") printed += event.text;
      if (event.kind === "waiting" && visit === this.#visit) this.#become({ waiting: true });
    };
    const begun = () => {
      if (visit !== this.#visit) return;
      this.#read = this.#changes;
      this.#become({ waiting: false });
    };
    // One that ends before it began is not asked for again at once.
    this.#read = this.#changes;
    this.#become({ doing: true, failed: null });
    let outcome: Outcome;
    do {
      printed = "";
      this.#become({ waiting: true });
      const job = { command: COMMAND, values: { json: true }, folder: root };
      this.#job = this.#engine.own(job, hear, begun);
      outcome = await this.#job.ended;
      if (visit !== this.#visit) return;
      // It gave way to a command of the person's, and waits for that one.
    } while (outcome.kind === "stopped");
    this.#job = null;
    const told = outcome.kind === "done" ? readRounds(outcome.json) : null;
    const isOld = this.#read !== this.#changes;
    this.#become({
      ...{ doing: false, waiting: false },
      ...(told ? { told, old: isOld } : { failed: { outcome, printed } }),
    });
    this.#again();
  }

  #become(change: Partial<RoundsState>): void {
    this.#state = { ...this.#state, ...change };
    for (const watcher of this.#watchers) watcher();
  }
}
