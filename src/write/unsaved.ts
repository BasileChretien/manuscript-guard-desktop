// The safety copy of a text that is typed and not saved yet: when it is made, and when it goes. The
// shell keeps it (src-tauri/src/unsaved.rs), since the engine may be what died.

import { samePath } from "../commands/paths.ts";
import { saidOf } from "../shell/audit-files.ts";

/** How long nobody has to type before a copy is made, in milliseconds. */
export const PAUSE = 2000;
/** The most that is typed before one is made all the same: what a crash can cost. One that could not
 * be made is tried again after as long. */
export const AT_MOST = 10_000;

/** A file of a paper: the paper's folder, and the file as the engine names it there. */
export interface Of {
  project: string;
  file: string;
}

export interface Typed extends Of {
  /** What the engine gave as the digest of the file the text was typed on. */
  digest: string;
  text: string;
}

export interface Copies {
  /** Keeps this text, in the place of what was kept of the same file. */
  keep: (typed: Typed) => Promise<void>;
  drop: (project: string, file: string) => Promise<void>;
}

/** That of one file. */
class SafetyCopy {
  readonly #copies: Copies;
  readonly #of: Of;
  readonly #told = new Set<() => void>();
  /** What is not saved, or `null` where all is, and there is to be no copy. */
  #unsaved: Typed | null = null;
  /** When the first of what is in no copy yet was typed. */
  #since: number | null = null;
  #later: ReturnType<typeof setTimeout> | undefined;
  #busy = false;
  /** Whether something else was asked for while the shell was busy. */
  #again = false;
  #fault: string | null = null;

  constructor(copies: Copies, of: Of) {
    this.#copies = copies;
    this.#of = of;
  }

  /** Why the copy could not be made, or could not go, the last time, where it could not. */
  get fault(): string | null {
    return this.#fault;
  }

  readonly subscribe = (told: () => void): (() => void) => {
    this.#told.add(told);
    return () => this.#told.delete(told);
  };

  /** The text is now this, and is not saved. */
  typed(digest: string, text: string): void {
    // The shell takes no text with half a character in it, and the rest must not be lost for that.
    this.#unsaved = { ...this.#of, digest, text: text.toWellFormed() };
    this.#since ??= Date.now();
    this.#in(Math.min(PAUSE, this.#since + AT_MOST - Date.now()));
  }

  /** The text was saved, or the person wants none of it: the copy goes, whatever was typed since. What
   * was typed while a save ran is not in the file, so it has to be given again at once with `typed`,
   * and with the digest the file has now. */
  settled(): void {
    this.#unsaved = null;
    this.#in(0);
  }

  #in(time: number): void {
    clearTimeout(this.#later);
    this.#later = setTimeout(() => void this.#put(), time);
  }

  /** One after the other, so that the last that was asked for is what stays. */
  async #put(): Promise<void> {
    if (this.#busy) {
      this.#again = true;
      return;
    }
    this.#busy = true;
    this.#again = false;
    this.#since = null;
    const unsaved = this.#unsaved;
    try {
      if (unsaved) await this.#copies.keep(unsaved);
      else await this.#copies.drop(this.#of.project, this.#of.file);
      this.#say(null);
    } catch (error) {
      this.#say(saidOf(error));
      // Unless more was typed meanwhile, which has its own time.
      if (unsaved === this.#unsaved) this.#in(AT_MOST);
    }
    this.#busy = false;
    if (this.#again) await this.#put();
  }

  #say(fault: string | null): void {
    if (fault === this.#fault) return;
    this.#fault = fault;
    for (const told of this.#told) told();
  }
}

export type { SafetyCopy };

/** Gives the one of each file, the same as long as the app runs. With a second one, as when somebody
 * leaves a page and comes back to it, neither would know what the other still has to try again, and a
 * copy would go, or be written over by an older text. */
export function safetyCopies(copies: Copies): (of: Of) => SafetyCopy {
  const made: { of: Of; copy: SafetyCopy }[] = [];
  return (of) => {
    const its = made.find((one) => one.of.file === of.file && samePath(one.of.project, of.project));
    if (its) return its.copy;
    const copy = new SafetyCopy(copies, of);
    made.push({ of, copy });
    return copy;
  };
}
