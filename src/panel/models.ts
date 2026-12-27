// Who reads a paper's panel: the list in the paper's own settings, which the engine reads and writes.

import type { EngineClient, Outcome } from "../engine/client.ts";
import { type PaperReaders, paperReadersOf } from "../engine/providers.ts";
import type { Sending } from "../engine/sending.ts";
import { Store } from "../settings/store.ts";

/** What the engine says of the list, for one folder. */
export type List =
  | { kind: "none" }
  | { kind: "read"; folder: string; paper: PaperReaders }
  /** The folder is in no paper. */
  | { kind: "no-paper"; folder: string }
  /** `last` is what the engine said of the same folder before, where it did. */
  | ({ kind: "unread"; folder: string; last: PaperReaders | null } & NotDone);

/** What is known of the paper, be it from before a list that could not be read again. A change can
 * begin from it, since it is made to what the engine reads by then. */
export function knownOf(list: List): PaperReaders | null {
  if (list.kind === "read") return list.paper;
  return list.kind === "unread" ? list.last : null;
}

/** What the engine did not do, with what it wrote of it. */
export interface NotDone {
  outcome: Outcome;
  said: string;
}

/** The last change the person made to the list. */
export type Change = { reader: string; adds: boolean } & (
  | { kind: "writing" }
  | { kind: "written" }
  /** Not made, since the engine finds another paper for the folder than the one that was shown. */
  | { kind: "other-paper" }
  | ({ kind: "refused" } & NotDone)
);

export interface ModelsState {
  /** The last the engine said, which is shown until it says another. */
  list: List;
  /** The folder whose list it is reading, where it is. */
  reading: string | null;
  change: Change | null;
}

export class Models extends Store<ModelsState> {
  readonly #engine: Pick<EngineClient, "run">;
  readonly #changes: () => void;

  /** `changes` is called as the list begins to change. */
  constructor(engine: Pick<EngineClient, "run">, changes: () => void) {
    super({ list: { kind: "none" }, reading: null, change: null });
    this.#engine = engine;
    this.#changes = changes;
  }

  get busy(): boolean {
    const { reading, change } = this.state;
    return reading !== null || change?.kind === "writing";
  }

  async look(folder: string): Promise<void> {
    if (this.busy) return;
    this.become({ reading: folder, change: null });
    this.become({ list: await this.#read(folder), reading: null });
  }

  /** Whether the list is to be read again, since what would be sent, which was asked for later, says
   * something else of a model. So it is where a place is not known, since the reason can be another by
   * then, and where the list could not be read. */
  isBehind(folder: string, { calls }: Sending): boolean {
    const { list } = this.state;
    if (list.kind === "none" || list.folder !== folder) return false;
    if (list.kind !== "read") return true;
    const said = new Map(list.paper.models.map((one) => [one.reader, one.goes]));
    return calls.some(({ reader, goes }) => goes === "not-known" || said.get(reader) !== goes);
  }

  /** Adds a model, named as the provider, a slash and the model, and answers whether it is there. */
  readonly add = (reader: string): Promise<boolean> =>
    this.#change(reader, true, (now) => [...now, reader]);

  readonly remove = (reader: string): Promise<boolean> =>
    this.#change(reader, false, (now) => now.filter((one) => one !== reader));

  /** The engine writes a whole list, and somebody may have changed it since it was shown. So it is
   * read again, and the change is made to what it holds by then. */
  async #change(
    reader: string,
    adds: boolean,
    made: (now: readonly string[]) => string[],
  ): Promise<boolean> {
    const { list } = this.state;
    const known = knownOf(list);
    if (this.busy || list.kind === "none" || !known) return false;
    const { folder } = list;
    this.become({ change: { kind: "writing", reader, adds } });
    this.#changes();
    const now = await this.#read(folder);
    if (now.kind === "unread") {
      const { outcome, said } = now;
      this.become({ change: { kind: "refused", reader, adds, outcome, said } });
      return false;
    }
    if (now.kind !== "read") {
      this.become({ list: now, change: null });
      return false;
    }
    if (now.paper.project !== known.project) {
      this.become({ list: now, change: { kind: "other-paper", reader, adds } });
      return false;
    }
    const had = now.paper.models.map((one) => one.reader);
    const value = made(had);
    if (value.length === had.length) {
      this.become({ list: now, change: { kind: "written", reader, adds } });
      return true;
    }
    const values = { key: "review.models", value };
    const { outcome, said } = await this.#run("set", values, folder);
    if (outcome.kind === "done" && outcome.exit !== 0) {
      this.become({ list: now, change: { kind: "refused", reader, adds, outcome, said } });
      return false;
    }
    const after = await this.#read(folder);
    const written = outcome.kind === "done";
    const change: Change = written
      ? { kind: "written", reader, adds }
      : { kind: "refused", reader, adds, outcome, said };
    this.become({ list: after, change });
    return written;
  }

  async #read(folder: string): Promise<List> {
    const values = { providers: true, json: true };
    const { outcome, said } = await this.#run("review", values, folder);
    const paper = paperReadersOf(outcome);
    if (!paper) {
      const { list } = this.state;
      const last = list.kind !== "none" && list.folder === folder ? knownOf(list) : null;
      return { kind: "unread", folder, last, outcome, said };
    }
    return paper.project === null ? { kind: "no-paper", folder } : { kind: "read", folder, paper };
  }

  async #run(command: string, values: Record<string, unknown>, folder: string): Promise<NotDone> {
    let said = "";
    const outcome = await this.#engine.run({ command, values, folder }, (event) => {
      if (event.kind === "output" && event.stream === "stderr") said += event.text;
    }).ended;
    return { outcome, said };
  }
}
