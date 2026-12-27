// The results and the works one text names: what the editor shows of them, and the one the cursor is at.

import type { Result, Usable, Work } from "./usable.ts";
import type { UsableNow } from "./usable-now.ts";

/** What is asked of the editor (`editor.ts`). */
export interface Using {
  use: (usable: Usable | null) => void;
}

export class CodesInText {
  readonly now: Pick<UsableNow, "state" | "subscribe">;
  readonly #told = new Set<() => void>();
  #at: Result | Work | null = null;
  #editor: Using | null = null;
  readonly #leave: () => void;

  constructor(now: Pick<UsableNow, "state" | "subscribe">) {
    this.now = now;
    this.#leave = now.subscribe(() => this.#editor?.use(now.state.usable));
  }

  /** Has them stand in this editor. */
  shows(editor: Using): void {
    this.#editor = editor;
    editor.use(this.now.state.usable);
  }

  /** The one the cursor is at. */
  get at(): Result | Work | null {
    return this.#at;
  }

  readonly subscribe = (told: () => void): (() => void) => {
    this.#told.add(told);
    return () => this.#told.delete(told);
  };

  /** The cursor came to this one, or left the last. */
  readonly comes = (at: Result | Work | null): void => {
    this.#at = at;
    for (const told of this.#told) told();
  };

  end(): void {
    this.#leave();
    this.#editor = null;
  }
}
