// The shell's side of a journal's letter, in a test: what it keeps, and what it does when asked.

import type { Answer, TextRequest } from "../../src/engine/client.ts";
import type { LetterStore } from "../../src/respond/journal-letter.ts";
import type { Kept } from "../../src/respond/rounds.ts";

export class StandInStore implements LetterStore {
  /** By project, as the shell keeps them. */
  readonly kept = new Map<string, string>();
  /** What Windows says, where it does not let the letter be read or kept. */
  says: string | null = null;

  held = async (project: string) => {
    this.#may();
    return this.kept.get(project) ?? null;
  };
  keep = async (project: string, letter: string) => {
    this.#may();
    this.kept.set(project, letter);
  };
  drop = async (project: string) => {
    this.#may();
    this.kept.delete(project);
  };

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
