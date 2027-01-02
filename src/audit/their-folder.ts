// The folder of a paper somebody else wrote and a journal sent. The engine makes it, marks it and copies
// the paper in, adds the next version, and deletes it whole (`confidential`). The app keeps no copy
// of its own. Only the person's own yes to the list of all that would go has anything deleted.

import { folderOf, pathFrom, samePath } from "../commands/paths.ts";
import { type JobEvent, type Outcome, waitsAfter } from "../engine/client.ts";
import type { NotDone } from "../panel/models.ts";
import type { Recent } from "../project/recent.ts";
import type { Turns } from "../project/turns.ts";
import { Store } from "../settings/store.ts";
import type { TheirShell } from "../shell/theirs.ts";
import { type Deletion, deletionOf, type Held, heldOf, isGone, isRevised } from "./held.ts";

/** Where the person wants a paper kept, as they fill it in. */
export interface Place {
  /** The folder in which that of the paper is made. */
  place: string;
  /** What that is called, or `null` where the person left the name the app proposes. */
  name: string | null;
}

/** What is added to a paper that is kept, as the person fills it in. */
export interface Adding {
  version: string;
  letter: string;
  comments: string;
}
const NOTHING: Adding = { version: "", letter: "", comments: "" };

/** What is done with a model of this computer: Ollama is asked for them, the engine is asked what one
 * would read, and one reads. */
const WITH_MODEL = ["looking", "asking", "reading"] as const;
export type WithModel = (typeof WITH_MODEL)[number];
/** Those, and the draft of a report from what one said, which asks no model anything. */
export type OfModel = WithModel | "drafting";
export type Doing = "keeping" | "opening" | "adding" | "listing" | "deleting" | OfModel;

export interface TheirState {
  /** The folder that is open, as the engine said last. */
  held: Held | null;
  /** The files that were copied into it since it was opened. They are still where they were too. */
  copied: readonly string[];
  /** Whether the newest version is to be read by itself, where there is one before it. */
  alone: boolean;
  /** Whether the person wants its citations beside their sentences. */
  cites: boolean;
  place: Place;
  adding: Adding;
  doing: Doing | null;
  /** The command of an AI agent that this waits for, or `null` where it waits for none. */
  waitsFor: string | null;
  /** `isHalf` where a deletion stopped, and what is left of it cannot be told. */
  failed: ({ what: Doing; isHalf?: true } & NotDone) | null;
  /** All that would go, while the person is asked. */
  asks: Deletion | null;
  /** Why they are asked anew: the folder was not what they had been shown, and nothing went, or the
   * engine ended as it deleted, and some did. */
  again: "changed" | "stopped" | null;
  /** How the last deletion went, until something else is done. */
  went: Deletion | null;
  /** What the person meant to open, or dropped, while this one was in use, until something else is done. */
  putOff: readonly string[] | null;
}

/** What is known of no paper. */
const CLOSED = {
  ...{ held: null, copied: [], alone: false, cites: false, adding: NOTHING },
  ...{ failed: null, asks: null, again: null, went: null, putOff: null },
} as const;

/** How a job is stopped, and who is told once it begins: again where it waited for an agent first. */
interface How {
  signal?: AbortSignal | undefined;
  /** Whether it can take an hour. What the app does by itself in another paper does not wait for it. */
  isLong?: boolean;
  begins?: () => void;
}

type Engine = Pick<Turns, "run" | "beside">;

export class TheirFolder extends Store<TheirState> {
  readonly #engine: Engine;
  readonly #shell: TheirShell;
  /** Those that were opened last. */
  readonly recent: Recent;
  /** The last job. The engine takes one of a place at a time, and what the app looks up by itself is not
   * to stop what the person asks for. */
  #before: Promise<unknown> = Promise.resolve();

  constructor(engine: Engine, shell: TheirShell, recent: Recent) {
    super({ ...CLOSED, place: { place: "", name: null }, doing: null, waitsFor: null });
    this.#engine = engine;
    this.#shell = shell;
    this.recent = recent;
  }

  /** Whether the newest version is to be set beside the one before it. */
  get compares(): boolean {
    const { held, alone } = this.state;
    return held !== null && isRevised(held) && !alone;
  }

  /** Whether something can be done with the folder now. */
  get isFree(): boolean {
    return this.state.held !== null && this.state.doing === null && this.state.asks === null;
  }

  /** Whether that is for a model to end, which can take an hour, or for the person to stop. */
  get isWithModel(): boolean {
    return WITH_MODEL.some((one) => one === this.state.doing);
  }

  /** The marked folder that this one is, or is in. Where the shell cannot say, the engine will. */
  readonly markedAt = (folder: string): Promise<string | null> =>
    this.#shell.marked(folder).catch(() => null);

  /** Whether OneDrive copies what is put in this place to the internet. */
  readonly isCopied = (place: string): Promise<boolean> =>
    this.#shell.copied(place).catch(() => false);

  fill(change: Partial<Pick<TheirState, "alone" | "cites">>): void {
    this.become(change);
  }

  fillPlace(change: Partial<Place>): void {
    this.become({ place: { ...this.state.place, ...change } });
  }

  fillAdding(change: Partial<Adding>): void {
    this.become({ adding: { ...this.state.adding, ...change } });
  }

  /** Opens a folder in which a paper is kept. */
  async open(folder: string): Promise<boolean> {
    const { held, doing } = this.state;
    if (held && doing && !samePath(held.folder, folder)) this.putOff([folder]);
    return this.#shows("opening", folder, { verb: "show" }, CLOSED);
  }

  /** Says that these were not taken, since this one is in use. */
  putOff(paths: readonly string[]): void {
    this.become({ putOff: paths });
  }

  /** Puts a version that was dropped on the window in the form that adds one. */
  takeVersion(version: string): void {
    if (this.state.doing) this.putOff([version]);
    else this.fillAdding({ version });
  }

  /** Has a paper kept in this folder, which is made for it, and opens that. */
  async keep(papers: readonly string[], folder: string): Promise<boolean> {
    return this.#shows("keeping", folder, { verb: "start", paper: papers }, CLOSED);
  }

  /** Adds what the person named. */
  async add(): Promise<boolean> {
    const { held, adding } = this.state;
    if (!held) return false;
    const version = pathFrom(adding.version);
    const letter = pathFrom(adding.letter);
    const comments = pathFrom(adding.comments);
    const given = {
      ...(version !== "" && { version: [version] }),
      ...(letter !== "" && { letter }),
      ...(comments !== "" && { comments }),
    };
    const added = { adding: NOTHING, ...(version !== "" && { alone: false, went: null }) };
    return this.#shows("adding", held.folder, { verb: "add", ...given }, added);
  }

  /** Reads again what is in the folder: the person may have saved something there. What cannot be read is
   * no news, since they asked for nothing. */
  async look(): Promise<void> {
    const { held } = this.state;
    if (!held || this.state.doing) return;
    const { outcome } = await this.#run(held.folder, { verb: "show" });
    const now = await this.#heldIn(outcome);
    if (now && this.state.held === held) this.become({ held: withStarted(now, held) });
  }

  /** Has the engine ask a model, or about one, or draft a report from what one said, while nothing else is
   * done with the folder. Where it can have written something there the folder is looked at again. A
   * reading has it looked at before too: `isKept` is whether there is one more since, whatever the engine
   * answered, or `null` where the app cannot tell. */
  async withModel(
    doing: OfModel,
    values: Readonly<Record<string, unknown>>,
    how: How,
  ): Promise<(NotDone & { isKept: boolean | null }) | null> {
    const { held } = this.state;
    if (!held || !this.isFree) return null;
    this.become({ doing, failed: null, went: null, putOff: null });
    const isReading = doing === "reading";
    const { signal } = how;
    const seen = isReading ? await this.#run(held.folder, { verb: "show" }, { signal }) : null;
    const done = await this.#run(held.folder, values, { ...how, isLong: isReading });
    if (doing === "looking" || doing === "asking") {
      this.become({ doing: null });
      return { ...done, isKept: false };
    }
    const now = await this.#heldIn((await this.#run(held.folder, { verb: "show" })).outcome);
    this.become({ doing: null, ...(now && { held: withStarted(now, held) }) });
    return { ...done, isKept: hasMore(seen && heldOf(seen.outcome), now) };
  }

  /** Leaves the folder as it is. */
  leave(): void {
    if (this.state.doing) return;
    this.become(CLOSED);
  }

  /** The review is sent. Asks for a yes to all that would go, which is listed first. */
  async askToDelete(): Promise<void> {
    if (!this.state.held || this.state.doing) return;
    await this.#list();
  }

  /** The person's own answer to that list, and nothing else, has it deleted. */
  async answer(yes: boolean): Promise<void> {
    const { held, asks } = this.state;
    this.become({ asks: null, again: null });
    if (!yes || !held || !asks || this.state.doing) return;
    this.become({ doing: "deleting", failed: null, went: null, putOff: null });
    const done = await this.#run(held.folder, { verb: "delete", agreed: asks.fingerprint });
    const went = deletionOf(done.outcome);
    if (went && isGone(went)) {
      this.recent.forget(held.folder);
      this.become({ ...CLOSED, doing: null, went });
      return;
    }
    if (went) {
      const now = await this.#heldIn((await this.#run(held.folder, { verb: "show" })).outcome);
      this.become({ doing: null, went, ...(now && { held: withStarted(now, held) }) });
      return;
    }
    // What is there may be no longer what the person was shown.
    this.become({ doing: null });
    await this.#list({ asks, done });
  }

  /** `refused` is the list that the engine did not delete by, and what it said. Where the folder is as
   * that has it, the engine had another reason, and the person is told it. */
  async #list(refused?: { asks: Deletion; done: NotDone }): Promise<void> {
    const { held } = this.state;
    if (!held) return;
    this.become({ doing: "listing", failed: null, went: null, putOff: null });
    const done = await this.#run(held.folder, { verb: "delete", dry_run: true });
    const asks = deletionOf(done.outcome);
    const isCut = refused !== undefined && mayHaveBegun(refused.done.outcome);
    if (!asks) {
      this.become({
        doing: null,
        failed: { what: "listing", ...(isCut && { isHalf: true }), ...done },
      });
    } else if (refused?.asks.fingerprint === asks.fingerprint) {
      this.become({ doing: null, failed: { what: "deleting", ...refused.done } });
    } else {
      const there = new Set(asks.files.map(({ path }) => path));
      const isHalf = isCut && refused.asks.files.some(({ path }) => !there.has(path));
      const again = refused ? (isHalf ? "stopped" : "changed") : null;
      this.become({ doing: null, asks, again });
    }
  }

  /** The folder as the engine gives it, without the app's own files of an audit: they go by themselves.
   * Where the shell cannot tell them, all are named. */
  async #heldIn(outcome: Outcome): Promise<Held | null> {
    const held = heldOf(outcome);
    if (!held || held.other.length === 0) return held;
    const ours = await this.#shell.ours(held.folder).catch((): string[] => []);
    return { ...held, other: held.other.filter((one) => !ours.includes(one)) };
  }

  /** Runs what gives the folder anew, and shows that with this change. */
  async #shows(
    doing: Doing,
    folder: string,
    values: Readonly<Record<string, unknown>>,
    change: Partial<TheirState>,
  ): Promise<boolean> {
    if (this.state.doing) return false;
    this.become({ doing, failed: null, went: null, putOff: null });
    const done = await this.#run(folder, values);
    const held = await this.#heldIn(done.outcome);
    if (!held) {
      this.become({ doing: null, failed: { what: doing, ...done } });
      return false;
    }
    const before = doing === "adding" ? this.state : CLOSED;
    const copied = [...before.copied, ...((held.started ?? held.added)?.copied_from ?? [])];
    this.become({ ...change, held: withStarted(held, before.held), copied, doing: null });
    this.recent.add(held.folder);
    return true;
  }

  /** Runs it from beside the folder: Windows deletes none that a program works in. */
  #run(folder: string, values: Readonly<Record<string, unknown>>, how: How = {}): Promise<NotDone> {
    const done = this.#before.then(() => this.#runNow(folder, values, how));
    this.#before = done;
    return done;
  }

  async #runNow(
    folder: string,
    values: Readonly<Record<string, unknown>>,
    { signal, begins, isLong }: How,
  ): Promise<NotDone> {
    if (signal?.aborted) return { outcome: { kind: "stopped", isUnbegun: true }, said: "" };
    let said = "";
    begins?.();
    const job = {
      command: "confidential",
      values: { ...values, folder, json: true },
      folder: folderOf(folder) ?? folder,
    };
    const hears = (event: JobEvent) => {
      if (event.kind === "output") said += event.stream === "stderr" ? event.text : "";
      else this.become({ waitsFor: waitsAfter(event) });
      if (event.kind === "begun") begins?.();
    };
    const start = isLong ? this.#engine.beside : this.#engine.run;
    const { ended, stop } = start(job, hears);
    signal?.addEventListener("abort", stop, { once: true });
    const outcome = await ended;
    this.become({ waitsFor: null });
    return { outcome, said };
  }
}

/** Whether a deletion that gave no list may have deleted some all the same. Where the folder is not as the
 * person was shown, the engine says so and ends before it deletes any. */
const mayHaveBegun = ({ kind }: Outcome): boolean => ["lost", "late", "refused"].includes(kind);

/** Whether there is a reading now that was not there, or `null` where the app cannot tell. */
function hasMore(seen: Held | null, now: Held | null): boolean | null {
  if (!now) return null;
  if (now.readings.length === 0) return false;
  return seen && now.readings.some((one) => !seen.readings.includes(one));
}

/** What making the folder left to the person is said for as long as that is open. */
const withStarted = (now: Held, before: Held | null): Held => {
  const started = now.started ?? before?.started;
  return started ? { ...now, started } : now;
};
