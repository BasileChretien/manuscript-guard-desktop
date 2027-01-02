// What the readers of a paper wrote, as the panel's page shows it, and the comments of its co-authors, as
// theirs does. The engine reads the project's own files for it, sends nothing and writes nothing.

import { type RunningJob, waitsAfter } from "../engine/client.ts";
import type { Turns } from "../project/turns.ts";
import { Store } from "../settings/store.ts";
import type { Written } from "./answers.ts";
import type { NotDone } from "./models.ts";
import { type Told, toldOf, withAnswer } from "./told.ts";

export interface WroteState {
  /** The folder of the paper that all of this is of. */
  folder: string | null;
  doing: boolean;
  /** The command of an AI agent that this waits for, or `null` where it waits for none. */
  waitsFor: string | null;
  /** The last the engine said. It stays until it says another. */
  told: Told | null;
  /** Why it could not be read the last time, where it could not. */
  failed: NotDone | null;
}

const NOTHING = { doing: false, waitsFor: null, told: null, failed: null };

/** What a page shows of this paper. What was read of another is not shown for it. */
export const readOf = (state: WroteState, folder: string): Omit<WroteState, "folder"> =>
  state.folder === folder ? state : NOTHING;

interface Hearing {
  /** Whether an answer is being written in what this reads. */
  isHeld: () => boolean;
  /** The person comes to what was written of this paper, before it is shown. */
  enters: (folder: string) => Promise<void>;
  /** The engine has read it, and says this. */
  heard: (folder: string, told: Told) => void;
}

export class Wrote extends Store<WroteState> {
  readonly #engine: Pick<Turns, "run" | "own">;
  readonly #hearing: Hearing;
  /** The reading that the app began by itself. */
  #own: RunningJob | null = null;

  constructor(engine: Pick<Turns, "run" | "own">, hearing: Hearing) {
    super({ folder: null, doing: false, waitsFor: null, told: null, failed: null });
    this.#engine = engine;
    this.#hearing = hearing;
  }

  get busy(): boolean {
    return this.state.doing;
  }

  async look(folder: string): Promise<void> {
    if (this.busy || this.#hearing.isHeld()) return;
    this.pause();
    // What was written of one paper is of no other.
    const told = this.state.folder === folder ? this.state.told : null;
    this.become({ folder, doing: true, told, failed: null });
    let said = "";
    const { ended } = this.#engine.run(jobIn(folder), (event) => {
      if (event.kind === "output") said += event.stream === "stderr" ? event.text : "";
      else this.become({ waitsFor: waitsAfter(event) });
    });
    const [outcome] = await Promise.all([ended, this.#hearing.enters(folder)]);
    this.become({ doing: false, waitsFor: null });
    this.#shows(folder, { outcome, said });
  }

  /** Reads it again after an answer, which nobody asked for and which holds nothing up. What was read
   * before stays meanwhile. */
  async again(folder: string): Promise<void> {
    // The person is in another paper by now, and what was written of this one is read as they come back.
    if (this.state.folder !== folder) return;
    this.pause();
    let done: NotDone;
    do {
      let said = "";
      const job = this.#engine.own(
        jobIn(folder),
        (event) => {
          if (event.kind === "output" && event.stream === "stderr") said += event.text;
        },
        () => {},
      );
      this.#own = job;
      done = { outcome: await job.ended, said };
      if (this.#own !== job) return;
      // It gave way to a command of the person's, and waits for that one.
    } while (done.outcome.kind === "stopped");
    this.#own = null;
    if (this.state.folder === folder) this.#shows(folder, done);
  }

  /** Ends the reading that the app began by itself, and gives whether there was one. */
  pause(): boolean {
    const job = this.#own;
    this.#own = null;
    job?.stop();
    return job !== null;
  }

  /** The engine wrote this in a record, and says what the point has now. */
  take(folder: string, file: string, place: number, { digest, answer }: Written): void {
    const { told, folder: of } = this.state;
    if (!told || of !== folder) return;
    this.become({ told: withAnswer(told, { file, place, digest, answer }) });
  }

  #shows(folder: string, { outcome, said }: NotDone): void {
    const told = toldOf(outcome);
    this.become(told ? { told, failed: null } : { failed: { outcome, said } });
    if (told) this.#hearing.heard(folder, told);
  }
}

const jobIn = (folder: string) => ({ command: "review", values: { json: true }, folder });
