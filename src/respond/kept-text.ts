// What a person began and has not done with, kept on this computer for each project (src-tauri/src/
// letters.rs): the journal's letter while it is divided, and what is typed for the points. And what is to
// go from there and cannot yet, since another program has it open. Reviewers write in confidence, so that
// is said until it is gone, also where something else took its place.

import { samePath } from "../commands/paths.ts";
import { saidOf } from "../shell/audit-files.ts";
import { type SafetyCopy, safetyCopies } from "../write/unsaved.ts";

/** What the shell keeps: one text for each project. */
export interface ProjectStore {
  held: (project: string) => Promise<string | null>;
  keep: (project: string, text: string) => Promise<void>;
  drop: (project: string) => Promise<void>;
  /** Takes away what was kept before the text there is, and could not go when that one was kept. */
  dropOlder: (project: string) => Promise<void>;
}

/** Whether `before` has something that is over, and so is not in `now`. */
export type HasLost = (before: string, now: string) => boolean;

/** What stands for the name of a file where a copy of the paper's text has one. */
const FILE = "kept";

/** What Windows says of each thing that is not as it is to be, and `null` where it is. */
interface Faults {
  /** The text could not be kept. */
  notKept: string | null;
  /** The last one is over, and could not go. */
  last: string | null;
  /** One is over, or something in it, whose place another took, and it could not go. */
  before: string | null;
  /** What was kept before the app began could not go, and something in it may be over. */
  earlier: string | null;
}

/** A project of which something is kept that is to go, and could not yet. */
export interface Stays {
  project: string;
  said: string;
  /** Whether it is known to be over. */
  isOver: boolean;
}

/** What is not as it is to be on this computer, for who is at one of the projects. */
export interface OnDisk {
  /** Why its text could not be kept the last time, where it could not. */
  notKept: string | null;
  /** Why what is over of it is still on this computer, where it is. */
  notGone: string | null;
  /** Why what was kept before the app began is, where something in it may be over. */
  earlier: string | null;
  /** What is of the other projects. */
  elsewhere: readonly Stays[];
}

export const ALL_GOOD: OnDisk = { notKept: null, notGone: null, earlier: null, elsewhere: [] };

/** That of one project. */
export class KeptText {
  readonly project: string;
  readonly #store: ProjectStore;
  readonly #tell: () => void;
  readonly #hasLost: HasLost;
  readonly #copy: SafetyCopy;
  /** Has none to keep: it tries until what was there before is gone. */
  readonly #older: SafetyCopy;
  #faults: Faults = { notKept: null, last: null, before: null, earlier: null };
  /** Whether all that is there is known, as it is not while there can be some from before the app began. */
  #isKnown = false;
  /** What is there, as far as is known. */
  #kept: string | null = null;
  /** How many times one was kept since. */
  #times = 0;
  /** The last of these times that left something behind which is over. */
  #over = 0;
  /** The last of these times before which nothing is there any more. */
  #gone = 0;

  constructor(project: string, store: ProjectStore, tell: () => void, hasLost: HasLost) {
    this.project = project;
    this.#store = store;
    this.#tell = tell;
    this.#hasLost = hasLost;
    const of = { project, file: FILE };
    const [keep, drop] = [this.#keep, this.#drop];
    this.#copy = safetyCopies({ keep: ({ text }) => keep(text), drop }).of(of);
    this.#older = safetyCopies({ keep: async () => {}, drop: this.#dropOlder }).of(of);
  }

  /** Why the text could not be kept the last time, where it could not. */
  get notKept(): string | null {
    return this.#faults.notKept;
  }

  /** Why what is over is still on this computer, where it is: the person wants none of it, or it is in the
   * round. */
  get notGone(): string | null {
    return this.#faults.last ?? this.#faults.before;
  }

  /** Why what was kept before the app began is still on this computer, where it is, beside the text that is
   * there. It can be an older state of that one, or have what is over. Never with `notGone`. */
  get earlier(): string | null {
    return this.#faults.earlier;
  }

  /** The text is this now. */
  keep(text: string): void {
    this.#copy.typed("", text);
  }

  /** There is to be none. */
  drop(): void {
    this.#become({ notKept: null });
    this.#copy.settled();
  }

  /** The text as it was left, or `null` where there is none. */
  async read(): Promise<string | null> {
    // The last change of it can be on its way there.
    await this.#copy.now();
    // Where it could not, the disk still has the text of before that, or one that is over.
    if (this.#copy.fault !== null) return this.#copy.unsaved;
    const held = await this.#store.held(this.project).catch((error: unknown) => {
      // What is there is not known: another can take its place while it stays.
      this.#isKnown = false;
      this.#kept = null;
      throw error;
    });
    if (held !== null) {
      this.#kept ??= held;
      this.#older.settled();
    }
    return held;
  }

  /** Does at once what is still to be done. */
  async now(): Promise<void> {
    await this.#copy.now();
    await this.#older.now();
  }

  readonly #keep = async (text: string): Promise<void> => {
    try {
      await this.#store.keep(this.project, text);
    } catch (error) {
      this.#become({ notKept: saidOf(error) });
      throw error;
    }
    this.#times += 1;
    const { last, before } = this.#faults;
    const isOver = last !== null || (this.#kept !== null && this.#hasLost(this.#kept, text));
    if (isOver) this.#over = this.#times;
    this.#kept = text;
    // The one that could not go is now the one before.
    this.#become({ notKept: null, last: null, before: last ?? before });
    this.#older.settled();
  };

  readonly #drop = async (): Promise<void> => {
    // All that is there is over now, whether it goes at once or not.
    this.#isKnown = true;
    try {
      await this.#store.drop(this.project);
    } catch (error) {
      this.#become({ last: saidOf(error), earlier: null });
      throw error;
    }
    this.#kept = null;
    this.#gone = this.#times;
    this.#become({ last: null, before: null, earlier: null });
  };

  readonly #dropOlder = async (): Promise<void> => {
    const times = this.#times;
    try {
      await this.#store.dropOlder(this.project);
    } catch (error) {
      const said = saidOf(error);
      // An older state of what is there has nothing that is over, and goes without a word.
      if (this.#over > this.#gone) this.#become({ before: said, earlier: null });
      else if (!this.#isKnown) this.#become({ earlier: said });
      throw error;
    }
    this.#isKnown = true;
    // All of it can have gone meanwhile.
    this.#gone = Math.max(this.#gone, times);
    // Where another has become the one before meanwhile, it is tried at once, and said if it cannot go.
    this.#become({ earlier: null, before: null });
  };

  #become(change: Partial<Faults>): void {
    const was = this.#faults;
    this.#faults = { ...was, ...change };
    const names = Object.keys(change) as (keyof Faults)[];
    if (names.some((name) => was[name] !== this.#faults[name])) this.#tell();
  }
}

/** Those of all the projects that the person was at since the app began. */
export class KeptTexts {
  readonly #store: ProjectStore;
  readonly #tell: () => void;
  readonly #hasLost: HasLost;
  readonly #all: KeptText[] = [];

  /** `tell` hears that one of them could not be kept or could not go, or could again. Where `hasLost` is
   * not given, a text is over as a whole or not at all. */
  constructor(store: ProjectStore, tell: () => void, hasLost: HasLost = () => false) {
    this.#store = store;
    this.#tell = tell;
    this.#hasLost = hasLost;
  }

  /** The same one each time, since it knows what is still to be tried again. */
  of(project: string): KeptText {
    const known = this.#all.find((one) => samePath(one.project, project));
    if (known) return known;
    const text = new KeptText(project, this.#store, this.#tell, this.#hasLost);
    this.#all.push(text);
    return text;
  }

  /** What could not be kept and what could not go, for who is at this project. */
  seenFrom(project: string | null): OnDisk {
    if (project === null) return ALL_GOOD;
    const { notKept, notGone, earlier } = this.of(project);
    const elsewhere = this.#stays.filter((one) => !samePath(one.project, project));
    return { notKept, notGone, earlier, elsewhere };
  }

  /** What could not go yet, of all the projects. */
  get #stays(): Stays[] {
    return this.#all.flatMap(({ project, notGone, earlier }) => {
      const said = notGone ?? earlier;
      return said === null ? [] : [{ project, said, isOver: notGone !== null }];
    });
  }

  async now(): Promise<void> {
    await Promise.all(this.#all.map((one) => one.now()));
  }
}
