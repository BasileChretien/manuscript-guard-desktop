// The engine's requests (its docs/serve.md), over any pair of a reader and a writer: the shell's in
// the app, the pinned engine's own output and input in the tests.
//
// Whoever imports this also imports `vscode-jsonrpc/browser` or `vscode-jsonrpc/node`, which gives
// the library what it runs on.

import {
  CancellationTokenSource,
  createMessageConnection,
  ErrorCodes,
  type Message,
  type MessageReader,
  type MessageWriter,
  NullLogger,
  ResponseError,
} from "vscode-jsonrpc";
import type { AppMap, Parity } from "./map.ts";

/** A command to run, with the values of its form, in a folder. */
export interface Call {
  command: string;
  values: Record<string, unknown>;
}

export interface Job extends Call {
  folder: string;
}

export type JobEvent =
  | { kind: "output"; stream: "stdout" | "stderr"; text: string }
  /** `done` and `total` are both 0 for a step the engine does not count. */
  | { kind: "step"; step: string; done: number; total: number };

export type Outcome =
  /** `line` is what a person would type at a terminal for the same, after the program's name. */
  | { kind: "done"; exit: number; line: string[]; json: unknown }
  | { kind: "stopped" }
  /** Another job, of `command`, runs in the folder. */
  | { kind: "busy"; command: string }
  | { kind: "late" }
  /** The engine did not run it, or failed over it, and says why. */
  | { kind: "refused"; said: string }
  /** The engine stopped, and the job with it. */
  | { kind: "lost" };

/** The command line of a job, after the program's name, or why the engine would not run it. */
export type Written = { line: string[] } | { said: string };

export interface RunningJob {
  ended: Promise<Outcome>;
  /** Asks the engine to stop it, which `ended` tells once it is done. */
  stop: () => void;
}

export interface EngineClient {
  /** The document as it came: `accept` says whether the app can read it. */
  capabilities: () => Promise<unknown>;
  parity: (map: AppMap) => Promise<Parity>;
  run: (job: Job, on: (event: JobEvent) => void) => RunningJob;
  /** The line `run` would run, with nothing run for it. It is `null` where the engine stopped. It is
   * asked for as a form is filled in, so no folder is: the engine would look at it before all else,
   * and does nothing meanwhile, which takes most of a minute where its computer is away. */
  line: (call: Call) => Promise<Written | null>;
  /** Stops listening, and refuses the requests still waiting for an answer. */
  dispose: () => void;
}

/** The engine's own codes for a job that did not run to its end. */
const BUSY = -32001;
const LATE = -32002;
const CANCELLED = -32800;
/** The library's, for a request the engine never answered. */
const UNANSWERED: readonly number[] = [
  ErrorCodes.PendingResponseRejected,
  ErrorCodes.MessageWriteError,
  ErrorCodes.ConnectionInactive,
];

type Id = number | string;

export function connect(reader: MessageReader, writer: MessageWriter): EngineClient {
  const noting = new NotingWriter(writer);
  const connection = createMessageConnection(reader, noting, NullLogger);
  const jobs = new Map<Id, (event: JobEvent) => void>();
  connection.onNotification("job/output", ({ id, stream, text }) =>
    jobs.get(id)?.({ kind: "output", stream, text }),
  );
  connection.onNotification("job/step", ({ id, step, done, total }) =>
    jobs.get(id)?.({ kind: "step", step, done, total }),
  );
  connection.listen();
  return {
    capabilities: () => connection.sendRequest("capabilities"),
    parity: (map) => connection.sendRequest("parity", { map }),
    run: (job, on) => {
      const stopping = new CancellationTokenSource();
      const answer = connection.sendRequest<{ exit: number; line: string[]; json: unknown }>(
        "run",
        job,
        stopping.token,
      );
      // The library writes a request as it is made, and does not say which number it gave it.
      const id = noting.last;
      if (id !== undefined) jobs.set(id, on);
      const ended = answer
        .then(({ exit, line, json }): Outcome => ({ kind: "done", exit, line, json }), outcomeOf)
        .finally(() => {
          if (id !== undefined) jobs.delete(id);
        });
      return { ended, stop: () => stopping.cancel() };
    },
    line: (call) =>
      connection.sendRequest<{ line: string[] }>("line", call).then(
        ({ line }) => ({ line }),
        (error) => (isAnswer(error) ? { said: error.message } : null),
      ),
    dispose: () => connection.dispose(),
  };
}

/** Whether the engine said it, and not the library of an engine that is gone. */
const isAnswer = (error: unknown): error is ResponseError<{ command?: string }> =>
  error instanceof ResponseError && !UNANSWERED.includes(error.code);

function outcomeOf(error: unknown): Outcome {
  if (!isAnswer(error)) return { kind: "lost" };
  if (error.code === CANCELLED) return { kind: "stopped" };
  if (error.code === BUSY) return { kind: "busy", command: String(error.data?.command) };
  if (error.code === LATE) return { kind: "late" };
  return { kind: "refused", said: error.message };
}

/** Passes messages on, and keeps the number of the last request. */
class NotingWriter implements MessageWriter {
  last: Id | undefined;
  readonly onError: MessageWriter["onError"];
  readonly onClose: MessageWriter["onClose"];
  readonly #writer: MessageWriter;

  constructor(writer: MessageWriter) {
    this.#writer = writer;
    this.onError = writer.onError;
    this.onClose = writer.onClose;
  }

  write(message: Message): Promise<void> {
    const { id, method } = message as { id?: Id; method?: string };
    if (id !== undefined && method !== undefined) this.last = id;
    return this.#writer.write(message);
  }

  end(): void {
    this.#writer.end();
  }

  dispose(): void {
    this.#writer.dispose();
  }
}
