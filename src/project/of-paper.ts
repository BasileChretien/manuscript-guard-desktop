// What a page shows of one paper, as the engine says it: read as the person comes, and again as the paper's
// files change, for as long as they are there. What it writes is each page's own, on the person's press.

import { samePath } from "../commands/paths.ts";
import { type Outcome, waitsAfter } from "../engine/client.ts";
import type { NotDone } from "../panel/models.ts";
import { Store } from "../settings/store.ts";
import type { Project } from "./project.ts";
import type { Turns } from "./turns.ts";

export type Engine = Pick<Turns, "run" | "look" | "own">;
/** Whose job it is: one the person started, what the page reads for them as they come or ask, or the
 * app's own, which gives way to both. */
export type Whose = keyof Engine;
/** The project that is open, whose files the page follows. */
export type Followed = Pick<Project, "state" | "subscribe">;

export interface Reads {
  /** What runs that the person asked for. It is `answered` once the engine is done with what they had
   * written, and reads the paper after it. */
  doing: string | null;
  /** The command of an AI agent that this waits for, or `null` where it waits for none. */
  waitsFor: string | null;
}

/** What can have begun to write before it ended with no answer. */
const UNANSWERED: readonly Outcome["kind"][] = ["late", "lost", "stopped"];
export const isUnanswered = ({ kind }: Outcome): boolean => UNANSWERED.includes(kind);

/** What was read, and whether that gave way to something the person runs. */
export interface Read<State> {
  now: Partial<State>;
  gaveWay: boolean;
}

export abstract class OfPaper<State extends Reads> extends Store<State> {
  readonly root: string;
  readonly #engine: Engine;
  /** Counts the changes of the files that are to be read, and those that were. */
  #changes = { heard: 0, read: 0 };
  #isFollowing = false;
  #isOn = false;

  constructor(engine: Engine, root: string, state: State) {
    super(state);
    this.#engine = engine;
    this.root = root;
  }

  /** Has the engine say all that the page shows. */
  protected abstract read(whose: Whose): Promise<Read<State>>;

  /** This was read, by itself: since the person looks, or as the app's own. */
  protected shows(now: Partial<State>, _whose: Whose): void {
    this.become(now);
  }

  /** The person comes to the page. It follows the project's files until what this gives is called. */
  enter(project: Followed): () => void {
    const counted = () => project.state.changes + project.state.own;
    let heard = counted();
    this.#isOn = true;
    const leave = project.subscribe(() => {
      if (project.state.changing || counted() === heard) return;
      heard = counted();
      this.changed();
    });
    void this.look();
    return () => {
      this.#isOn = false;
      leave();
    };
  }

  /** The paper's files changed while the person is at the page. */
  protected changed(): void {
    this.again();
  }

  /** Reads it, since the person came or asked. */
  readonly look = async (): Promise<void> => {
    if (this.state.doing) return;
    this.#does("reading");
    this.shows((await this.read("look")).now, "look");
    this.#does(null);
  };

  /** Reads it again as the app's own, since something it is read from can have changed. */
  readonly again = (): void => {
    this.#changes.heard += 1;
    void this.#follow();
  };

  async #follow(): Promise<void> {
    if (this.#isFollowing) return;
    this.#isFollowing = true;
    // Several things can be said at once, as of a pack and of the build it was made with.
    await Promise.resolve();
    while (this.#isOn && this.#changes.read !== this.#changes.heard) {
      const { heard } = this.#changes;
      const { now, gaveWay } = await this.read("own");
      // What the person runs can change the files too.
      if (gaveWay) continue;
      this.#changes.read = heard;
      this.shows(now, "own");
    }
    this.#isFollowing = false;
  }

  #does(doing: "reading" | null): void {
    this.become({ doing } as Partial<State>);
  }

  protected async runs(
    whose: Whose,
    command: string,
    values: Readonly<Record<string, unknown>>,
  ): Promise<NotDone> {
    const waits = (waitsFor: string | null) => this.become({ waitsFor } as Partial<State>);
    let said = "";
    const running = this.#engine[whose](
      { command, values, folder: this.root },
      (event) => {
        if (event.kind === "output") said += event.stream === "stderr" ? event.text : "";
        else waits(waitsAfter(event));
      },
      () => {},
    );
    const outcome = await running.ended;
    waits(null);
    return { outcome, said };
  }
}

/** What a page shows of each paper, the same as long as the app runs. */
export class EachPaper<Paper extends { root: string }> {
  readonly #make: (root: string) => Paper;
  #all: readonly Paper[] = [];

  constructor(make: (root: string) => Paper) {
    this.#make = make;
  }

  /** That of the paper in this folder. */
  of(root: string): Paper {
    const known = this.#all.find((one) => samePath(one.root, root));
    if (known) return known;
    const made = this.#make(root);
    this.#all = [...this.#all, made];
    return made;
  }
}
