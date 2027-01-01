// The shell's side of a journal's letter, or of what is typed for the points, in a test: what it keeps,
// and what it does when asked.

import type { Answer, TextRequest } from "../../src/engine/client.ts";
import type { ProjectStore } from "../../src/respond/kept-text.ts";
import type { Kept } from "../../src/respond/rounds.ts";

export class StandInStore implements ProjectStore {
  /** By project, as the shell keeps them. */
  readonly kept = new Map<string, string>();
  /** What another program had when the next one was kept, or when it was to go. */
  readonly older = new Map<string, string>();
  /** What Windows says, where it does not let the letter be read or kept. */
  says: string | null = null;
  /** The letter another program has open, and what Windows says of it: it can be read, and another can
   * be written, but it cannot go. */
  open: { letter: string; says: string } | null = null;

  /** Another program opens the letter that is kept for this project. */
  opens(project: string, says = "Another program has it open."): void {
    this.open = { letter: this.kept.get(project) ?? "", says };
  }

  held = async (project: string) => {
    this.#may();
    return this.kept.get(project) ?? this.older.get(project) ?? null;
  };
  keep = async (project: string, letter: string) => {
    this.#may();
    const before = this.kept.get(project);
    if (before !== undefined && before === this.open?.letter) this.older.set(project, before);
    this.kept.set(project, letter);
    if (this.older.get(project) !== this.open?.letter) this.older.delete(project);
  };
  /** The oldest goes first, and where it cannot, none does. */
  drop = async (project: string) => {
    await this.dropOlder(project);
    this.#goes(this.kept, project);
  };
  dropOlder = async (project: string) => {
    this.#may();
    this.#goes(this.older, project);
  };

  #goes(from: Map<string, string>, project: string): void {
    if (this.open && from.get(project) === this.open.letter) {
      throw { code: "not-kept", quoted: this.open.says };
    }
    from.delete(project);
  }

  #may(): void {
    if (this.says !== null) throw { code: "not-kept", quoted: this.says };
  }
}

/** Of a test in which no letter is divided. */
export const noLetters = (): Kept => ({
  text: async (request: TextRequest): Promise<Answer> => {
    throw new Error(`no test here asks for ${request}`);
  },
  store: new StandInStore(),
  answers: new StandInStore(),
});
