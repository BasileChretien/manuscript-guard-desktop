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
import { asFault } from "./fault.ts";
import { END_AWAITED, Heard, type Reason, type Stop, type Why } from "./heard.ts";
import { type Shell, ShellReader, ShellWriter } from "./shell.ts";

/** How long, in milliseconds, an engine may take to answer before the app says it is slow. On a busy
 * computer it took 34 seconds. */
export const SLOW = 60_000;

export type SessionState =
  | { kind: "starting" }
  /** Still starting, after longer than it should take. */
  | { kind: "slow"; log: readonly string[] }
  | { kind: "ready"; capabilities: Capabilities }
  | { kind: "refused"; engine: string | null; version: number | null }
  | { kind: "stopped"; why: Why; reason: Reason; log: readonly string[] };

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
    const stop: Stop = (why, reason) => {
      if (run !== this.#run || this.#isOver()) return;
      client.dispose();
      this.#become({ kind: "stopped", why, reason, log: heard.log });
      this.#end();
    };
    const heard = new Heard(reader, stop, () => {
      if (run !== this.#run || this.#state.kind !== "slow") return;
      this.#become({ kind: "slow", log: heard.log });
    });
    this.#client = client;
    this.#become({ kind: "starting" });
    this.#slow = setTimeout(() => this.#become({ kind: "slow", log: heard.log }), SLOW);
    this.#next(async () => {
      if (run !== this.#run) return;
      try {
        await this.#shell.start(heard.on);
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

  /** Makes one of the assistant's requests of the engine that is ready. */
  readonly talk: EngineClient["talk"] = async (request, params, on) =>
    this.#client && this.#state.kind === "ready"
      ? this.#client.talk(request, params, on)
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
