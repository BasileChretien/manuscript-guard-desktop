// What a process of the engine says through the shell: its messages, the lines of its log, and its end.

import type { Fault } from "./fault.ts";
import type { EngineEvent, ShellReader } from "./shell.ts";

/** How many of the last lines of the engine's log are kept, to be shown if it stops. */
export const LOG_KEPT = 200;

/** How long, in milliseconds, the end of an engine that takes no message is waited for: the shell
 * says it, with the engine's last lines, about a second after. */
export const END_AWAITED = 3000;

/** How much of a message that is no JSON is quoted. */
const QUOTED = 80;

/** Why it stopped: it did not start, it ended by itself, it wrote what is no message, or it gave an
 * answer of a shape the app cannot read. */
export type Why = "start" | "ended" | "broken" | "answer";

/** What is known of it: the exit status, the part of the answer that has another shape, what the
 * engine answered in its own words, or a fault the app has words for. */
export type Reason =
  { status: number | null } | { part: string } | { said: string } | { fault: Fault };

export type Stop = (why: Why, reason: Reason) => void;

export class Heard {
  /** Its last lines. */
  log: readonly string[] = [];
  readonly #reader: ShellReader;
  readonly #stop: Stop;
  readonly #logged: () => void;

  /** `stop` is called where it ended, or can no longer be read. */
  constructor(reader: ShellReader, stop: Stop, logged: () => void = () => {}) {
    this.#reader = reader;
    this.#stop = stop;
    this.#logged = logged;
  }

  readonly on = (event: EngineEvent): void => {
    if (event.kind === "log") {
      this.log = [...this.log, event.line].slice(-LOG_KEPT);
      this.#logged();
    } else if (event.kind === "message") {
      if (this.#reader.take(event.text)) return;
      const fault = { code: "not-json", quoted: event.text.slice(0, QUOTED) } as const;
      this.#stop("broken", { fault });
    } else if (event.broken) this.#stop("broken", { fault: event.broken });
    else this.#stop("ended", { status: event.status });
  };
}
