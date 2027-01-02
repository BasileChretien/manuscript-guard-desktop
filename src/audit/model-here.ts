// One reading of somebody else's paper by a model that Ollama runs on this computer. The app asks for
// the models, and chooses none. It asks what the one the person chose would read, and then the person,
// whether the journal allows it. Only their yes has that read, and no yes is for another reading.
// While any of this goes on nothing else is done with the folder (`TheirFolder.withModel`), so that no
// answer comes to another paper than the one it is about.

import { wholeNumber } from "../commands/digits.ts";
import type { NotDone } from "../panel/models.ts";
import { Store } from "../settings/store.ts";
import { filesIn } from "./held.ts";
import { type Reading, type Told, toldOf } from "./model-said.ts";
import type { TheirFolder, WithModel } from "./their-folder.ts";

/** How long a model may take, in minutes: what the engine takes for it, and the most the app lets a person
 * ask for. The engine ends any job after six hours. */
const MINUTES = 60;
export const LIMITS = { least: 1, most: 300 } as const;

export function minutesOf(text: string): number | null {
  const number = wholeNumber(text);
  return number !== null && number >= LIMITS.least && number <= LIMITS.most ? number : null;
}

/** What the person is asked about, as it was when they asked for it. */
export interface Asks {
  told: Told;
  model: string;
  /** What the engine is asked for with their yes. */
  values: Readonly<Record<string, unknown>>;
  minutes: number;
}

/** What did not come about. */
export interface Failed extends NotDone {
  what: WithModel;
  /** Whether a reading is kept in the folder all the same, or `null` where the app cannot tell. */
  isKept: boolean | null;
}

export interface HereState {
  /** What Ollama has, as the engine said last. */
  models: Told | null;
  model: string | null;
  /** Whether the paper's own file is read without what came with it. */
  alone: boolean;
  minutes: string;
  asks: Asks | null;
  /** The model that reads, since when, and how long it may take. */
  reads: { model: string; minutes: number; since: Date } | null;
  isStopping: boolean;
  failed: Failed | null;
  /** What a model said last, and why that is not kept, where it is not. */
  read: { reading: Reading; notKept: string | null } | null;
}

/** What is known of a paper that no model was asked about. */
const BLANK: HereState = {
  ...{ models: null, model: null, alone: false, minutes: String(MINUTES) },
  ...{ asks: null, reads: null, isStopping: false, failed: null, read: null },
};

export class ModelHere extends Store<HereState> {
  readonly #theirs: TheirFolder;
  /** Whether the checks read a paper now. */
  readonly #isChecked: () => boolean;
  #folder: string | null = null;
  #stopping: AbortController | null = null;

  constructor(theirs: TheirFolder, isChecked: () => boolean) {
    super(BLANK);
    this.#theirs = theirs;
    this.#isChecked = isChecked;
    theirs.subscribe(() => this.#follow());
  }

  /** Nothing of this is for another paper. */
  #follow(): void {
    const folder = this.#theirs.state.held?.folder ?? null;
    if (folder === this.#folder) return;
    this.#folder = folder;
    this.become(BLANK);
  }

  choose(change: Partial<Pick<HereState, "model" | "alone">>): void {
    if (!this.#theirs.isWithModel) this.become(change);
  }

  fillMinutes(minutes: string): void {
    this.become({ minutes });
  }

  /** Asks which models there are. Ollama is told nothing of the paper. */
  async look(): Promise<void> {
    const done = await this.#do("looking", { dry_run: true });
    if (!done) return;
    const models = toldOf(done.outcome);
    if (models) this.become({ models, model: null });
    else this.become({ failed: { what: "looking", isKept: false, ...done } });
  }

  /** Asks what the model that is chosen would read, and then the person. */
  async ask(): Promise<void> {
    const { model, alone } = this.state;
    const minutes = minutesOf(this.state.minutes);
    const { held } = this.#theirs.state;
    if (model === null || minutes === null || !held) return;
    const files = filesIn(held);
    const values = { model, ...(alone && files.length > 1 && { file: files.slice(0, 1) }) };
    const done = await this.#do("asking", { ...values, dry_run: true });
    if (!done) return;
    const told = toldOf(done.outcome);
    if (told?.model && told.fingerprint !== null) {
      this.become({ asks: { told, model: told.model.name, values, minutes } });
    } else {
      this.become({ failed: { what: "asking", isKept: false, ...done } });
    }
  }

  /** The person's own answer. Their yes is for what they were shown, and is used up with it. */
  async answer(yes: boolean): Promise<void> {
    const { asks } = this.state;
    this.become({ asks: null });
    if (!yes || !asks) return;
    const { model, minutes, values, told } = asks;
    this.become({ models: null, model: null, alone: false });
    const before = this.#theirs.state.held?.readings ?? [];
    const begins = () => this.become({ reads: { model, minutes, since: new Date() } });
    const agreed = { ...values, agreed: told.fingerprint, minutes };
    const done = await this.#do("reading", agreed, begins);
    this.become({ reads: null });
    if (!done) return;
    const now = toldOf(done.outcome);
    if (now?.reading) {
      const notKept = now.kept === null ? (now.failed?.said ?? "") : null;
      this.become({ read: { reading: now.reading, notKept } });
      return;
    }
    const { outcome, readings } = done;
    const isKept = readings?.some((one) => !before.includes(one)) ?? null;
    const said = now?.failed?.said ?? done.said;
    this.become({ failed: { what: "reading", outcome, said, isKept } });
  }

  /** Ends what goes on now. */
  stop(): void {
    if (!this.#stopping || this.state.isStopping) return;
    this.become({ isStopping: true });
    this.#stopping.abort();
  }

  async #do(what: WithModel, values: Readonly<Record<string, unknown>>, begins = () => {}) {
    if (!this.#theirs.isFree || this.#isChecked()) return null;
    const stopping = new AbortController();
    this.#stopping = stopping;
    this.become({ failed: null });
    const how = { signal: stopping.signal, begins };
    const done = await this.#theirs.withModel(what, { verb: "read", ...values }, how);
    this.#stopping = null;
    this.become({ isStopping: false });
    return done;
  }
}
