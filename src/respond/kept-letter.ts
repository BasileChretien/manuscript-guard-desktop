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

/** That of one project. */
export class KeptLetter {
  readonly project: string;
  readonly #store: LetterStore;
  readonly #tell: () => void;
  readonly #copy: SafetyCopy;
  /** Has none to keep: it tries until what was there before is gone. */
  readonly #older: SafetyCopy;
  #notKept: string | null = null;
  #notGone: string | null = null;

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
    return this.#notKept;
  }

  /** Why one that is over is still on this computer, where it is: the person threw it away, or its points
   * are in the round. */
  get notGone(): string | null {
    return this.#notGone;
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
    const held = await this.#store.held(this.project);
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
    this.#become({ notKept: null });
    this.#older.settled();
  };

  readonly #drop = async (): Promise<void> => {
    try {
      await this.#store.drop(this.project);
    } catch (error) {
      this.#become({ notGone: saidOf(error) });
      throw error;
    }
    this.#become({ notGone: null });
  };

  readonly #dropOlder = async (): Promise<void> => {
    try {
      await this.#store.dropOlder(this.project);
    } catch (error) {
      // An older state of the letter that is there is no other letter, and goes without a word.
      if (this.#notGone !== null) this.#become({ notGone: saidOf(error) });
      throw error;
    }
    this.#become({ notGone: null });
  };

  #become({ notKept = this.#notKept, notGone = this.#notGone }): void {
    if (notKept === this.#notKept && notGone === this.#notGone) return;
    [this.#notKept, this.#notGone] = [notKept, notGone];
    this.#tell();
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

  /** The projects whose letter is over and could not go yet, and what Windows says of each. */
  get notGone(): { project: string; said: string }[] {
    return this.#all.flatMap(({ project, notGone: said }) =>
      said === null ? [] : [{ project, said }],
    );
  }

  async now(): Promise<void> {
    await Promise.all(this.#all.map((one) => one.now()));
  }
}
