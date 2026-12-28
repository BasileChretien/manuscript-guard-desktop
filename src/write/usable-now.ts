// What the text of one paper can use now, asked of the engine's language server: when it has begun, and
// each time a file of the project has changed.

import { samePath } from "../commands/paths.ts";
import type { LiveChecks, Usables } from "../engine/live.ts";
import type { Failure } from "../engine/texts.ts";
import { readUsable, type Usable } from "./usable.ts";

export interface Listed {
  /** `null` while it is not known, and where it could not be read. */
  usable: Usable | null;
  /** Why it could not be read. */
  why: Exclude<Failure, { kind: "lost" }> | null;
  /** Whether the engine was asked for it and has not answered. */
  late: boolean;
}

type Asked = Pick<LiveChecks, "state" | "subscribe" | "project" | "usable">;

const NOTHING: Listed = { usable: null, why: null, late: false };
const LATE: Listed = { ...NOTHING, late: true };

/** How long what was listed stands with no answer. */
export const UNANSWERED = 10_000;

export class UsableNow {
  readonly #live: Asked;
  readonly #project: string;
  readonly #told = new Set<() => void>();
  #state = NOTHING;
  /** A Markdown file of the text: the engine writes the names as a file of its kind does. */
  #file: string | null = null;
  #wasOn = false;
  #asking = false;
  #again = false;
  /** Whether the engine could not read the files the last time. */
  #failed = false;

  constructor(live: Asked, project: string) {
    this.#live = live;
    this.#project = project;
    live.subscribe(() => this.#hear());
  }

  get state(): Listed {
    return this.#state;
  }

  readonly subscribe = (told: () => void): (() => void) => {
    this.#told.add(told);
    return () => this.#told.delete(told);
  };

  /** This file of the text is open. */
  opened(file: string): void {
    if (this.#file !== null) return;
    this.#file = file;
    void this.ask();
  }

  /** Asks again: a file of the project has changed. What was listed before stands until it is answered,
   * and where nothing answers, it goes: a number that may be another by now is not shown. */
  async ask(): Promise<void> {
    this.#again = true;
    if (!this.#asking) await this.#ask(false);
  }

  /** Asks again while files go on changing, once what was asked is answered: each answer would be
   * overtaken by the next question. A file that is half written is no reason to take the numbers away:
   * where the engine cannot read it, what was listed stands until it cannot a second time. */
  askOn(): void {
    if (!this.#asking) void this.#ask(true);
  }

  async #ask(isMeanwhile: boolean): Promise<void> {
    if (this.#file === null) return;
    this.#asking = true;
    const late = setTimeout(() => this.#become(LATE), UNANSWERED);
    let canWait = isMeanwhile;
    do {
      this.#again = false;
      const now = listed(await this.#live.usable(this.#project, this.#file));
      if (this.#again) {
        canWait = false;
        continue;
      }
      const waits = canWait && now.why !== null && !this.#failed;
      this.#failed = now.why !== null;
      if (!waits) this.#become(now);
    } while (this.#again);
    clearTimeout(late);
    this.#asking = false;
  }

  /** What was listed stands when the server stops by itself: the files are as they were. */
  #hear(): void {
    const { state, project } = this.#live;
    const isHere = project !== null && samePath(project, this.#project);
    const isOn = isHere && state.kind === "on";
    if (isOn && !this.#wasOn) void this.ask();
    if (!isHere) this.#become(NOTHING);
    this.#wasOn = isOn;
  }

  #become(state: Listed): void {
    if (state === this.#state) return;
    this.#state = state;
    for (const told of this.#told) told();
  }
}

/** The engine's answer, or its refusal, or that nothing answered. */
export function listed(got: Usables | null): Listed {
  if (got === null) return NOTHING;
  if ("refused" in got) return { ...NOTHING, why: { kind: "refused", said: got.refused } };
  const usable = readUsable(got.said);
  if (!usable) return { ...NOTHING, why: { kind: "unread" } };
  return usable.why === null
    ? { ...NOTHING, usable }
    : { ...NOTHING, why: { kind: "refused", said: usable.why } };
}
