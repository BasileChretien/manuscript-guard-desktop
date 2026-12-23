// The engine as the screens see it: starting, ready, refused or stopped.

import { accept, type Capabilities } from "./capabilities.ts";
import { connect, type EngineClient, unsent } from "./client.ts";
import { type EngineEvent, type Shell, ShellReader, ShellWriter } from "./shell.ts";

/** How many of the last lines of the engine's log are kept, to be shown if it stops. */
export const LOG_KEPT = 200;

/** How long, in milliseconds, the end of an engine that takes no message is waited for: the shell
 * says it, with the engine's last lines, about a second after. */
export const END_AWAITED = 3000;

/** Why it stopped: it did not start, it ended by itself, it wrote what is no message, or it gave an
 * answer of a shape the app cannot read. */
export type Why = "start" | "ended" | "broken" | "answer";

/** What is known of it: the exit status, the part of the answer that has another shape, or what
 * the engine or the shell said, in its own words. */
export type Reason = { status: number | null } | { part: string } | { said: string };

export type SessionState =
  | { kind: "starting" }
  | { kind: "ready"; capabilities: Capabilities }
  | { kind: "refused"; engine: string | null; version: number | null }
  | { kind: "stopped"; why: Why; reason: Reason; log: readonly string[] };

export class Session {
  #state: SessionState = { kind: "starting" };
  #client: EngineClient | undefined;
  /** Which start the events belong to: those of an engine before the last are not listened to. */
  #run = 0;
  readonly #shell: Shell;
  readonly #told = new Set<() => void>();

  constructor(shell: Shell) {
    this.#shell = shell;
  }

  get state(): SessionState {
    return this.#state;
  }

  /** Calls `told` at each change, until the function it gives back is called. */
  readonly subscribe = (told: () => void): (() => void) => {
    this.#told.add(told);
    return () => this.#told.delete(told);
  };

  /** Starts the engine, or starts it again. */
  readonly start = (): void => {
    this.#client?.dispose();
    const run = ++this.#run;
    const reader = new ShellReader();
    const client = connect(reader, new ShellWriter(this.#shell));
    let log: readonly string[] = [];
    const stop = (why: Why, reason: Reason) => {
      if (run !== this.#run || this.#state.kind === "stopped") return;
      client.dispose();
      this.#become({ kind: "stopped", why, reason, log });
    };
    const on = (event: EngineEvent) => {
      if (event.kind === "message") {
        try {
          reader.take(event.text);
        } catch (error) {
          stop("broken", saidBy(error));
        }
      } else if (event.kind === "log") log = [...log, event.line].slice(-LOG_KEPT);
      else if (event.broken !== null) stop("broken", { said: event.broken });
      else stop("ended", { status: event.status });
    };
    this.#client = client;
    this.#become({ kind: "starting" });
    this.#shell.start(on).then(
      () => this.#ask(client, run, stop),
      (error) => stop("start", saidBy(error)),
    );
  };

  /** Asks what the engine can do, and takes the answer only if the app knows its number. */
  async #ask(client: EngineClient, run: number, stop: (why: Why, reason: Reason) => void) {
    let document: unknown;
    try {
      document = await client.capabilities();
    } catch (error) {
      if (unsent(error)) setTimeout(() => stop("ended", saidBy(error)), END_AWAITED);
      else stop("answer", saidBy(error));
      return;
    }
    if (run !== this.#run) return;
    const taken = accept(document);
    if (taken.kind === "malformed") stop("answer", { part: taken.where });
    else if (taken.kind === "accepted") {
      this.#become({ kind: "ready", capabilities: taken.capabilities });
    } else this.#become({ kind: "refused", engine: taken.engine, version: taken.version });
  }

  #become(state: SessionState): void {
    this.#state = state;
    for (const told of this.#told) told();
  }
}

function saidBy(error: unknown): Reason {
  return { said: error instanceof Error ? error.message : String(error) };
}
