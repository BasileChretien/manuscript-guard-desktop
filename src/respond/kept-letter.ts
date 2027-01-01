// The letter of each project as it is kept on this computer (src-tauri/src/letters.rs), and what is to go
// from there and cannot yet, since another program has it open. Reviewers write in confidence, so that is
// said until it is gone, also where another letter took its place.

import { samePath } from "../commands/paths.ts";
import { saidOf } from "../shell/audit-files.ts";
import { type SafetyCopy, safetyCopies } from "../write/unsaved.ts";

/** What the shell keeps: one for each project. */
export interface ProjectStore {
  held: (project: string) => Promise<string | null>;
  keep: (project: string, text: string) => Promise<void>;
  drop: (project: string) => Promise<void>;
}

export interface LetterStore extends ProjectStore {
  /** Takes away what was kept before the letter there is, and could not go when that one was kept. */
  dropOlder: (project: string) => Promise<void>;
}

/** What stands for the name of a file where a copy of the paper's text has one. */
const FILE = "letter";

/** What Windows says of each thing that is not as it is to be, and `null` where it is. */
interface Faults {
  /** The letter could not be kept. */
  notKept: string | null;
  /** The last letter is over, and could not go. */
  last: string | null;
  /** One is over whose place another took, and could not go. */
  before: string | null;
  /** What was kept before the app began could not go, and may be of a letter that is over. */
  earlier: string | null;
}

/** A project of which something is kept that is to go, and could not yet. */
export interface Stays {
  project: string;
  said: string;
  /** Whether it is known to be of a letter that is over. */
  isOver: boolean;
}

/** That of one project. */
export class KeptLetter {
  readonly project: string;
  readonly #store: LetterStore;
  readonly #tell: () => void;
  readonly #copy: SafetyCopy;
  /** Has none to keep: it tries until what was there before is gone. */
  readonly #older: SafetyCopy;
  #faults: Faults = { notKept: null, last: null, before: null, earlier: null };
  /** Whether all that is there is known, as it is not while there can be some from before the app began. */
  #isKnown = false;
  /** How many times one was kept since. */
  #times = 0;

  constructor(project: string, store: LetterStore, tell: () => void) {
    this.project = project;
    this.#store = store;
    this.#tell = tell;
    const of = { project, file: FILE };
    const [keep, drop] = [this.#keep, this.#drop];
    this.#copy = safetyCopies({ keep: ({ text }) => keep(text), drop }).of(of);
    this.#older = safetyCopies({ keep: async () => {}, drop: this.#dropOlder }).of(of);
  }

  /** Why the letter could not be kept the last time, where it could not. */
  get notKept(): string | null {
    return this.#faults.notKept;
  }

  /** Why one that is over is still on this computer, where it is: the person threw it away, or its points
   * are in the round. */
  get notGone(): string | null {
    return this.#faults.last ?? this.#faults.before;
  }

  /** Why what was kept before the app began is still on this computer, where it is, beside the letter that
   * is there. It can be an older state of that one, or of one that is over. Never with `notGone`. */
  get earlier(): string | null {
    return this.#faults.earlier;
  }

  /** The letter is this now. */
  keep(letter: string): void {
    this.#copy.typed("", letter);
  }

  /** There is to be none. */
  drop(): void {
    this.#become({ notKept: null });
    this.#copy.settled();
  }

  /** The letter as it was left, or `null` where there is none. */
  async read(): Promise<string | null> {
    // The last change of it can be on its way there.
    await this.#copy.now();
    // Where it could not, the disk still has the letter of before that, or one that was thrown away.
    if (this.#copy.fault !== null) return this.#copy.unsaved;
    const held = await this.#store.held(this.project).catch((error: unknown) => {
      // What is there is not known: another letter can take its place while it stays.
      this.#isKnown = false;
      throw error;
    });
    if (held !== null) this.#older.settled();
    return held;
  }

  /** Does at once what is still to be done. */
  async now(): Promise<void> {
    await this.#copy.now();
    await this.#older.now();
  }

  readonly #keep = async (letter: string): Promise<void> => {
    try {
      await this.#store.keep(this.project, letter);
    } catch (error) {
      this.#become({ notKept: saidOf(error) });
      throw error;
    }
    this.#times += 1;
    // The one that could not go is now the one before.
    const { last, before } = this.#faults;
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
    this.#become({ last: null, before: null, earlier: null });
  };

  readonly #dropOlder = async (): Promise<void> => {
    const times = this.#times;
    try {
      await this.#store.dropOlder(this.project);
    } catch (error) {
      const said = saidOf(error);
      // An older state of the letter that is there is no other letter, and goes without a word.
      if (this.#faults.before !== null) this.#become({ before: said });
      else if (!this.#isKnown) this.#become({ earlier: said });
      throw error;
    }
    this.#isKnown = true;
    // Another letter can have become the one before meanwhile, and is tried next.
    const { before } = this.#faults;
    this.#become({ earlier: null, before: times === this.#times ? null : before });
  };

  #become(change: Partial<Faults>): void {
    const was = this.#faults;
    this.#faults = { ...was, ...change };
    const names = Object.keys(change) as (keyof Faults)[];
    if (names.some((name) => was[name] !== this.#faults[name])) this.#tell();
  }
}

/** Those of all the projects that the person was at since the app began. */
export class KeptLetters {
  readonly #store: LetterStore;
  readonly #tell: () => void;
  readonly #all: KeptLetter[] = [];

  /** `tell` hears that one of them could not be kept or could not go, or could again. */
  constructor(store: LetterStore, tell: () => void) {
    this.#store = store;
    this.#tell = tell;
  }

  /** The same one each time, since it knows what is still to be tried again. */
  of(project: string): KeptLetter {
    const known = this.#all.find((one) => samePath(one.project, project));
    if (known) return known;
    const letter = new KeptLetter(project, this.#store, this.#tell);
    this.#all.push(letter);
    return letter;
  }

  /** What could not go yet, of all the projects. */
  get stays(): Stays[] {
    return this.#all.flatMap(({ project, notGone, earlier }) => {
      const said = notGone ?? earlier;
      return said === null ? [] : [{ project, said, isOver: notGone !== null }];
    });
  }

  async now(): Promise<void> {
    await Promise.all(this.#all.map((one) => one.now()));
  }
}
