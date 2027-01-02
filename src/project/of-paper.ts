// What a page shows of one paper, as the engine says it: read as the person comes, and again as the paper's
// files change, for as long as they are there. What it writes is each page's own, on the person's press.

import { type Outcome, waitsAfter } from "../engine/client.ts";
import type { NotDone } from "../panel/models.ts";
import { Store } from "../settings/store.ts";
import type { Project } from "./project.ts";
import type { Turns } from "./turns.ts";

export type Engine = Pick<Turns, "run" | "own">;
/** Whose job it is: one the person started, or the app's own, which gives way to theirs. */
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
    let heard = project.state.changes;
    this.#isOn = true;
    const leave = project.subscribe(() => {
      const { changes, changing } = project.state;
      if (changing || changes === heard) return;
      heard = changes;
      this.again();
    });
    this.comes();
    return () => {
      this.#isOn = false;
      leave();
    };
  }

  /** What is read as the person comes. */
  protected comes(): void {
    void this.look();
  }

  /** Reads it, since the person came or asked. */
  readonly look = async (): Promise<void> => {
    if (this.state.doing) return;
    this.#does("reading");
    this.shows((await this.read("run")).now, "run");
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

  /** Runs a command, and gives what it said beside its answer: all of it, where `isAll`, as of one that
   * answers in words alone. */
  protected async runs(
    whose: Whose,
    command: string,
    values: Readonly<Record<string, unknown>>,
    isAll = false,
  ): Promise<NotDone> {
    const waits = (waitsFor: string | null) => this.become({ waitsFor } as Partial<State>);
    let said = "";
    const running = this.#engine[whose](
      { command, values, folder: this.root },
      (event) => {
        if (event.kind === "output") said += isAll || event.stream === "stderr" ? event.text : "";
        else if (whose === "run") waits(waitsAfter(event));
      },
      () => {},
    );
    const outcome = await running.ended;
    if (whose === "run") waits(null);
    return { outcome, said };
  }
}

/** One that says whether what it shows can be from before a change of the paper's files. */
export abstract class OfPaperNow<State extends Reads & { old: boolean }> extends OfPaper<State> {
  /** Counts what can have changed it, so that a reading from before one is known to be old. */
  #changes = 0;

  override enter(project: Followed): () => void {
    // Nobody followed the files meanwhile, and what is being read since before is as old as what was.
    this.#changed();
    const leaves = [this.#follows(project), super.enter(project)];
    return () => {
      for (const leave of leaves) leave();
    };
  }

  /** Hears what the project says is old: each change that its folder tells of, and each save of the app's
   * own, of which a folder that nobody can watch says nothing. */
  #follows(project: Followed): () => void {
    let { old, report, next, changes } = project.state;
    return project.subscribe(() => {
      const now = project.state;
      // What the app finds in the project can be old by then, and is itself no change.
      const isFound = now.report !== report || now.next !== next;
      const isChanged = now.old !== old && now.old.check && !isFound;
      const isTold = now.changes !== changes;
      ({ old, report, next, changes } = now);
      if (!isChanged) return;
      this.#changed();
      // What the folder tells of is read once its files are still.
      if (!isTold && !now.changing) this.again();
    });
  }

  /** What was read since this last changed is of the files as they are. */
  protected get changes(): number {
    return this.#changes;
  }

  #changed(): void {
    this.#changes += 1;
    this.become({ old: true } as Partial<State>);
  }

  /** It is read as the app's own. The engine takes one job at a time in a paper, and this is one line of a
   * page: what the person presses in another meanwhile goes first. */
  protected override comes(): void {
    this.again();
  }

  /** What the engine answers, and whether that can be old by the time it has. */
  protected async says(...asked: Parameters<OfPaper<State>["runs"]>) {
    const changes = this.#changes;
    const done = await this.runs(...asked);
    return { done, old: changes !== this.#changes };
  }
}
