// The engine as the screens see it: starting, ready, refused or stopped.

import { accept, type Capabilities } from "./capabilities.ts";
import {
  type Answer,
  type Call,
  connect,
  type EngineClient,
  type Job,
  type JobEvent,
  type Outcome,
  type RunningJob,
  type TextRequest,
  type Written,
} from "./client.ts";
import { asFault, type Fault } from "./fault.ts";
import { type EngineEvent, type Shell, ShellReader, ShellWriter } from "./shell.ts";

/** How many of the last lines of the engine's log are kept, to be shown if it stops. */
export const LOG_KEPT = 200;

/** How long, in milliseconds, the end of an engine that takes no message is waited for: the shell
 * says it, with the engine's last lines, about a second after. */
export const END_AWAITED = 3000;

/** How long, in milliseconds, an engine may take to answer before the app says it is slow. On a busy
 * computer it took 34 seconds. */
export const SLOW = 60_000;

/** How much of a message that is no JSON is quoted. */
const QUOTED = 80;

/** Why it stopped: it did not start, it ended by itself, it wrote what is no message, or it gave an
 * answer of a shape the app cannot read. */
export type Why = "start" | "ended" | "broken" | "answer";

/** What is known of it: the exit status, the part of the answer that has another shape, what the
 * engine answered in its own words, or a fault the app has words for. */
export type Reason =
  { status: number | null } | { part: string } | { said: string } | { fault: Fault };

export type SessionState =
  | { kind: "starting" }
  /** Still starting, after longer than it should take. */
  | { kind: "slow"; log: readonly string[] }
  | { kind: "ready"; capabilities: Capabilities }
  | { kind: "refused"; engine: string | null; version: number | null }
  | { kind: "stopped"; why: Why; reason: Reason; log: readonly string[] };

type Stop = (why: Why, reason: Reason) => void;

export class Session {
  #state: SessionState = { kind: "starting" };
  #client: EngineClient | undefined;
  /** Which start the events belong to: those of an engine before the last are not listened to. */
  #run = 0;
  /** The shell is asked to start and to stop one after the other: it may take two calls made
   * together in either order. */
  #turn: Promise<void> = Promise.resolve();
  #slow: ReturnType<typeof setTimeout> | undefined;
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
    const writer = new ShellWriter(this.#shell);
    const client = connect(reader, writer);
    let log: readonly string[] = [];
    const stop: Stop = (why, reason) => {
      if (run !== this.#run || this.#isOver()) return;
      client.dispose();
      this.#become({ kind: "stopped", why, reason, log });
      this.#end();
    };
    const on = (event: EngineEvent) => {
      if (event.kind === "log") {
        log = [...log, event.line].slice(-LOG_KEPT);
        if (run === this.#run && this.#state.kind === "slow") this.#become({ kind: "slow", log });
      } else if (event.kind === "message") {
        if (reader.take(event.text)) return;
        stop("broken", { fault: { code: "not-json", quoted: event.text.slice(0, QUOTED) } });
      } else if (event.broken) stop("broken", { fault: event.broken });
      else stop("ended", { status: event.status });
    };
    this.#client = client;
    this.#become({ kind: "starting" });
    this.#slow = setTimeout(() => this.#become({ kind: "slow", log }), SLOW);
    this.#next(async () => {
      if (run !== this.#run) return;
      try {
        await this.#shell.start(on);
      } catch (error) {
        stop("start", { fault: asFault(error) });
        return;
      }
      void this.#ask(client, writer, run, stop);
    });
  };

  /** Runs a command on the engine that is ready. With none, the job is lost before it starts. */
  readonly run = (job: Job, on: (event: JobEvent) => void): RunningJob => {
    if (this.#client && this.#state.kind === "ready") return this.#client.run(job, on);
    return { ended: Promise.resolve<Outcome>({ kind: "lost" }), stop: () => {} };
  };

  /** The line of a command, from the engine that is ready, or `null` with none. */
  readonly line = async (call: Call): Promise<Written | null> =>
    this.#client && this.#state.kind === "ready" ? this.#client.line(call) : null;

  /** Asks the engine that is ready about the paper's text. */
  readonly text = async (request: TextRequest, params: object): Promise<Answer> =>
    this.#client && this.#state.kind === "ready"
      ? this.#client.text(request, params)
      : { kind: "lost" };

  /** Asks what the engine can do, and takes the answer only if the app knows its number. */
  async #ask(client: EngineClient, writer: ShellWriter, run: number, stop: Stop) {
    let document: unknown;
    try {
      document = await client.capabilities();
    } catch (error) {
      const { fault } = writer;
      if (fault) setTimeout(() => stop("ended", { fault }), END_AWAITED);
      else stop("answer", { said: error instanceof Error ? error.message : String(error) });
      return;
    }
    if (run !== this.#run) return;
    const taken = accept(document);
    if (taken.kind === "malformed") stop("answer", { part: taken.where });
    else if (taken.kind === "accepted") {
      this.#become({ kind: "ready", capabilities: taken.capabilities });
    } else {
      this.#become({ kind: "refused", engine: taken.engine, version: taken.version });
      this.#end();
    }
  }

  /** Ends an engine that is of no more use, and what one that ended by itself left running. */
  #end(): void {
    this.#next(() => this.#shell.stop());
  }

  /** Does `what` once all that was asked of the shell before is done. A failure of it stays an error
   * of the window's, and what comes after is done all the same. */
  #next(what: () => Promise<void>): void {
    this.#turn = this.#turn.then(what, what);
  }

  #isOver(): boolean {
    return this.#state.kind === "stopped" || this.#state.kind === "refused";
  }

  #become(state: SessionState): void {
    clearTimeout(this.#slow);
    this.#state = state;
    for (const told of this.#told) told();
  }
}
