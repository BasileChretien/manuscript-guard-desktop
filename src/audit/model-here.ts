// One reading of somebody else's paper by a model that Ollama runs on this computer. The app asks for
// the models, and chooses none. It asks what the one the person chose would read, and then the person,
// whether the journal allows it. Only their yes has that read, and no yes is for another reading.
// While any of this goes on nothing else is done with the folder (`TheirFolder.withModel`), so that no
// answer comes to another paper than the one it is about.

import { wholeNumber } from "../commands/digits.ts";
import type { NotDone } from "../panel/models.ts";
import { Store } from "../settings/store.ts";
import { type AuditFiles, saidOf } from "../shell/audit-files.ts";
import { filesIn } from "./held.ts";
import { type Reading, type Told, toldOf } from "./model-said.ts";
import type { OfModel, TheirFolder } from "./their-folder.ts";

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
  what: OfModel;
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
  /** Where the draft of a report was written last, and why it was not opened then, or `null` where it
   * was. */
  draft: { path: string; notOpened: string | null } | null;
  /** Why none was begun although the person asked for it: what the shell said where its window did not
   * open, or `null` where the app was at work on the paper by then. */
  notBegun: { said: string | null } | null;
}

/** What is known of a paper that no model was asked about. */
const BLANK: HereState = {
  ...{ models: null, model: null, alone: false, minutes: String(MINUTES) },
  ...{ asks: null, reads: null, isStopping: false, failed: null, read: null },
  ...{ draft: null, notBegun: null },
};

export class ModelHere extends Store<HereState> {
  readonly #theirs: TheirFolder;
  readonly #files: Pick<AuditFiles, "place" | "open">;
  /** Whether the checks read a paper now. */
  readonly #isChecked: () => boolean;
  #folder: string | null = null;
  #stopping: AbortController | null = null;

  constructor(
    theirs: TheirFolder,
    files: Pick<AuditFiles, "place" | "open">,
    isChecked: () => boolean,
  ) {
    super(BLANK);
    this.#theirs = theirs;
    this.#files = files;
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
    else this.become({ failed: { what: "looking", ...done } });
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
      this.become({ failed: { what: "asking", ...done } });
    }
  }

  /** The person's own answer. Their yes is for what they were shown, and is used up with it. */
  async answer(yes: boolean): Promise<void> {
    const { asks } = this.state;
    this.become({ asks: null });
    if (!yes || !asks) return;
    const { model, minutes, values, told } = asks;
    this.become({ models: null, model: null, alone: false });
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
    this.become({ failed: { ...done, what: "reading", said: now?.failed?.said ?? done.said } });
  }

  /** Whether a draft can be made of what a model said: the engine makes it from the newest reading that is
   * kept, so not while the page shows one that is not. */
  get canDraft(): boolean {
    const { held } = this.#theirs.state;
    return (held?.readings.length ?? 0) > 0 && (this.state.read?.notKept ?? null) === null;
  }

  /** Has the beginning of the person's report written where they say, and opens it there. The engine gives
   * the reading it is from, which the page then shows: no other can be taken for it. */
  async draftReport(name: string): Promise<void> {
    const { held } = this.#theirs.state;
    if (!held || !this.canDraft || !this.#isReady) return;
    this.become({ notBegun: null });
    const path = await this.#files
      .place(name, held.folder)
      .catch((error: unknown) => ({ said: saidOf(error) }));
    // Another paper can have been dropped on the window meanwhile, and the checks can have begun.
    if (path === null || this.#folder !== held.folder) return;
    if (typeof path !== "string") {
      this.become({ notBegun: path });
      return;
    }
    const done = this.canDraft ? await this.#do("drafting", { report_draft: path }) : null;
    if (!done) {
      this.become({ notBegun: { said: null } });
      return;
    }
    const now = toldOf(done.outcome);
    if (now?.reading) this.become({ read: { reading: now.reading, notKept: null } });
    if (!now?.draft) {
      const said = now?.failed?.said ?? done.said;
      this.become({ failed: { what: "drafting", outcome: done.outcome, said, isKept: null } });
      return;
    }
    const notOpened = await this.#files.open(path).then(
      () => null,
      (error: unknown) => saidOf(error),
    );
    if (this.#folder === held.folder) this.become({ draft: { path, notOpened } });
  }

  get #isReady(): boolean {
    return this.#theirs.isFree && !this.#isChecked();
  }

  /** Ends what goes on now. */
  stop(): void {
    if (!this.#stopping || this.state.isStopping) return;
    this.become({ isStopping: true });
    this.#stopping.abort();
  }

  async #do(what: OfModel, values: Readonly<Record<string, unknown>>, begins = () => {}) {
    if (!this.#isReady) return null;
    const stopping = new AbortController();
    this.#stopping = stopping;
    this.become({ failed: null, draft: null, notBegun: null });
    const how = { signal: stopping.signal, begins };
    const done = await this.#theirs.withModel(what, { verb: "read", ...values }, how);
    this.#stopping = null;
    this.become({ isStopping: false });
    return done;
  }
}
