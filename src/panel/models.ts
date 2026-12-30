// Who reads a paper's panel: the list in the paper's own settings, which the engine reads and writes.

import { type EngineClient, type Outcome, waitsAfter } from "../engine/client.ts";
import { type PaperReaders, paperReadersOf } from "../engine/providers.ts";
import type { Sending } from "../engine/sending.ts";
import { Store } from "../settings/store.ts";

/** What the engine says of the list, for one folder. */
export type List =
  | { kind: "none" }
  | { kind: "read"; folder: string; paper: PaperReaders }
  /** The folder is in no paper. */
  | ({ kind: "no-paper" } & Before)
  | ({ kind: "unread" } & Before & NotDone);

interface Before {
  folder: string;
  /** What the engine said of the same folder before, where it did. */
  last: PaperReaders | null;
}

/** What is known of the paper, be it from before a list that could not be read again. A change can
 * begin from it, since it is made to what the engine reads by then. */
export function knownOf(list: List): PaperReaders | null {
  if (list.kind === "read") return list.paper;
  return list.kind === "none" ? null : list.last;
}

/** What the engine did not do, with what it wrote of it. */
export interface NotDone {
  outcome: Outcome;
  said: string;
}

/** The last change the person made to the list. */
export type Change = { reader: string; adds: boolean } & (
  | { kind: "writing" }
  /** The engine has answered, and the list is read again to see what it holds. */
  | { kind: "answered" }
  | { kind: "written" }
  /** Not made, since the engine finds another paper for the folder than the one that was shown. */
  | { kind: "other-paper" }
  /** Not made, since the folder is in no paper any more, as the list says. */
  | { kind: "no-paper" }
  /** `isJudged` where the engine looked at the list it was to write, and would not have it. */
  | ({ kind: "refused"; isJudged: boolean } & NotDone)
);

/** Whether the engine is still at work on it. */
export const isUnderWay = (change: Change | null): boolean =>
  change?.kind === "writing" || change?.kind === "answered";

/** What still holds of the last change once the list is read again, which nobody asked to see: that it
 * was not made, unless what it was not made for is over by now. */
function heldOf(change: Change | null, was: List, now: List): Change | null {
  switch (change?.kind) {
    case "refused":
      return now.kind !== "read" || change.isJudged ? change : null;
    case "no-paper":
      return now.kind === "read" ? null : change;
    case "other-paper":
      if (now.kind === "no-paper") return null;
      return knownOf(was)?.project === knownOf(now)?.project ? change : null;
    default:
      return null;
  }
}

export interface ModelsState {
  /** The last the engine said, which is shown until it says another. */
  list: List;
  /** The folder whose list it is reading, where it is. */
  reading: string | null;
  change: Change | null;
  /** The command of an AI agent that this waits for, or `null` where it waits for none. */
  waitsFor: string | null;
}

export class Models extends Store<ModelsState> {
  readonly #engine: Pick<EngineClient, "run">;
  readonly #changes: () => void;

  /** `changes` is called as the list begins to change. */
  constructor(engine: Pick<EngineClient, "run">, changes: () => void) {
    super({ list: { kind: "none" }, reading: null, change: null, waitsFor: null });
    this.#engine = engine;
    this.#changes = changes;
  }

  get busy(): boolean {
    const { reading, change } = this.state;
    return reading !== null || isUnderWay(change);
  }

  /** Reads the list, which the person asked to see. */
  async look(folder: string): Promise<void> {
    if (this.busy) return;
    this.become({ reading: folder, change: null });
    this.become({ list: await this.#read(folder), reading: null });
  }

  /** Reads it again for something else that the person asked. */
  readonly again = async (): Promise<void> => {
    const { list: was, change } = this.state;
    if (this.busy || was.kind === "none") return;
    this.become({ reading: was.folder });
    const list = await this.#read(was.folder);
    this.become({ list, reading: null, change: heldOf(change, was, list) });
  };

  /** Whether the list is to be read again, since what would be sent, which was asked for later, says
   * something else of a model. So it is where a place is not known, or a server passes on what it is
   * sent: the reason, or whom that goes to, can be another by then, and is not said of each call. And
   * so it is where the list could not be read. */
  isBehind(folder: string, { calls }: Sending): boolean {
    const { list } = this.state;
    if (list.kind === "none" || list.folder !== folder) return false;
    if (list.kind !== "read") return true;
    const said = new Map(list.paper.models.map((one) => [one.reader, one.goes]));
    return calls.some(
      ({ reader, goes }) =>
        goes === "not-known" || goes === "passed-on" || said.get(reader) !== goes,
    );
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
      // A list that is on the page stays, and one that could not be read either has this reason now.
      const shown = list.kind === "read" ? list : now;
      const refused = { kind: "refused", isJudged: false, reader, adds, outcome, said } as const;
      this.become({ list: shown, change: refused });
      return false;
    }
    if (now.kind !== "read") {
      this.become({ list: now, change: { kind: "no-paper", reader, adds } });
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
      const refused = { kind: "refused", isJudged: true, reader, adds, outcome, said } as const;
      this.become({ list: now, change: refused });
      return false;
    }
    this.become({ change: { kind: "answered", reader, adds } });
    const after = await this.#read(folder);
    // It can have been written with no answer to say so.
    const holds =
      after.kind === "read" &&
      after.paper.project === known.project &&
      after.paper.models.some((one) => one.reader === reader) === adds;
    const written = outcome.kind === "done" || holds;
    const change: Change = written
      ? { kind: "written", reader, adds }
      : { kind: "refused", isJudged: false, reader, adds, outcome, said };
    this.become({ list: after, change });
    return written;
  }

  async #read(folder: string): Promise<List> {
    const values = { providers: true, json: true };
    const { outcome, said } = await this.#run("review", values, folder);
    const paper = paperReadersOf(outcome);
    if (paper && paper.project !== null) return { kind: "read", folder, paper };
    const { list } = this.state;
    const last = list.kind !== "none" && list.folder === folder ? knownOf(list) : null;
    return paper
      ? { kind: "no-paper", folder, last }
      : { kind: "unread", folder, last, outcome, said };
  }

  async #run(command: string, values: Record<string, unknown>, folder: string): Promise<NotDone> {
    let said = "";
    const outcome = await this.#engine.run({ command, values, folder }, (event) => {
      if (event.kind === "output") said += event.stream === "stderr" ? event.text : "";
      else this.become({ waitsFor: waitsAfter(event) });
    }).ended;
    this.become({ waitsFor: null });
    return { outcome, said };
  }
}
