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
import { asKeyFault, type Fault, type KeyFaultCode } from "./fault.ts";
import type { AppMap, Parity } from "./map.ts";

/** Which key: the variable the engine names it by, and the one address it is sent to. The window has
 * no key itself, and the shell adds it. */
export interface Place {
  variable: string;
  address: string;
}

/** A command, with the values of its form. */
export interface Call {
  command: string;
  values: Record<string, unknown>;
}

/** A command to run. With no folder it runs where the engine does, for what is about no paper. */
export interface Job extends Call {
  folder?: string;
  keys?: readonly Place[];
}

export type JobEvent =
  | { kind: "output"; stream: "stdout" | "stderr"; text: string }
  /** `done` and `total` are both 0 for a step the engine does not count. */
  | { kind: "step"; step: string; done: number; total: number }
  /** It has not begun: an AI agent's tool runs `command` in the paper, and it goes next. The name is
   * empty where the engine does not know it. */
  | { kind: "waiting"; command: string }
  /** It waited, and has begun. */
  | { kind: "begun" };

/** What a job waits for once it has said this, or `null` where it runs. */
export const waitsAfter = (event: JobEvent): string | null =>
  event.kind === "waiting" ? event.command : null;

export type Outcome =
  /** `line` is what a person would type at a terminal for the same, after the program's name. */
  | { kind: "done"; exit: number; line: string[]; json: unknown }
  /** `isUnbegun` where it was stopped while it waited for an agent's tool, so that nothing was run. */
  | { kind: "stopped"; isUnbegun?: true }
  /** Another job of the person's, of `command`, has the paper, or waits for an agent's tool there itself.
   * It is one of this window's, or one that another window or program started, of which the name can be
   * empty. */
  | { kind: "busy"; command: string; isElsewhere: boolean }
  | { kind: "late" }
  /** The engine did not run it, or failed over it, and says why. */
  | { kind: "refused"; said: string }
  /** The shell did not send it, for want of a key it needs. */
  | { kind: "unsent"; fault: Fault<KeyFaultCode> }
  /** The engine stopped, and the job with it. */
  | { kind: "lost" };

/** The command line of a job, after the program's name, or why the engine would not run it. */
export type Written = { line: string[] } | { said: string };

/** The requests that give or take a text, which is on no command line. `texts.ts` reads what those about
 * the paper's give, `finished.ts` the one about a person's reading of it, `figure-reading.ts` the one about
 * their reading of a figure, and `journal-letter.ts` those about a journal's letter. */
export type TextRequest =
  | ("text/files" | "text/read" | "text/reworded" | "text/save")
  | ("letter/divide" | "letter/enter")
  | ("reading/finish" | "figure/finish");

/** What the engine gave, or why it did not. */
export type Answer =
  | { kind: "given"; value: unknown }
  | { kind: "refused"; code: number; said: string; data: unknown }
  /** The engine stopped. */
  | { kind: "lost" };

/** The same of one of the assistant's requests, which can need a key. */
export type Talked =
  | Answer
  /** The shell did not send it, for want of a key it needs. */
  | { kind: "unsent"; fault: Fault<KeyFaultCode> };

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
   * asked for as a form is filled in, so no folder is: the engine would look at it before it answers,
   * which takes most of a minute where its computer is away. */
  line: (call: Call) => Promise<Written | null>;
  /** Asks about a text. No job is waited for, but by a save while one writes the paper's. */
  text: (request: TextRequest, params: object) => Promise<Answer>;
  /** Makes one of the assistant's requests, which `assistant.ts` knows, and passes on what the engine
   * tells of it until it answers. */
  talk: (request: string, params: object, on?: (event: unknown) => void) => Promise<Talked>;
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
  connection.onNotification("job/waiting", ({ id, command }) =>
    jobs.get(id)?.({ kind: "waiting", command }),
  );
  connection.onNotification("job/begun", ({ id }) => jobs.get(id)?.({ kind: "begun" }));

  const talks = new Map<Id, (event: unknown) => void>();
  connection.onNotification("assistant/event", (event) => talks.get(event.id)?.(event));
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
      let isWaiting = false;
      const hear = (event: JobEvent) => {
        isWaiting = event.kind === "waiting";
        on(event);
      };
      if (id !== undefined) jobs.set(id, hear);
      const ended = answer
        .then(
          ({ exit, line, json }): Outcome => ({ kind: "done", exit, line, json }),
          (error): Outcome => {
            const outcome = noting.keyFault(id) ?? outcomeOf(error);
            return outcome.kind === "stopped" && isWaiting
              ? { ...outcome, isUnbegun: true }
              : outcome;
          },
        )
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
    text: (request, params) =>
      connection.sendRequest<unknown>(request, params).then(given, answerOf),
    talk: (request, params, on) => {
      const answer = connection.sendRequest<unknown>(request, params);
      const id = noting.last;
      if (id !== undefined && on) talks.set(id, on);
      return answer
        .then(given, (error): Talked => noting.keyFault(id) ?? answerOf(error))
        .finally(() => {
          if (id !== undefined) talks.delete(id);
        });
    },
    dispose: () => connection.dispose(),
  };
}

/** Whether the engine said it, and not the library of an engine that is gone. */
const isAnswer = (error: unknown): error is ResponseError<{ id?: Id | null; command?: string }> =>
  error instanceof ResponseError && !UNANSWERED.includes(error.code);

const given = (value: unknown): Answer => ({ kind: "given", value });

const answerOf = (error: unknown): Answer =>
  isAnswer(error)
    ? { kind: "refused", code: error.code, said: error.message, data: error.data }
    : { kind: "lost" };

function outcomeOf(error: unknown): Outcome {
  if (!isAnswer(error)) return { kind: "lost" };
  if (error.code === CANCELLED) return { kind: "stopped" };
  if (error.code === BUSY) {
    const { id, command } = error.data ?? {};
    return { kind: "busy", command: String(command), isElsewhere: id === null };
  }
  if (error.code === LATE) return { kind: "late" };
  return { kind: "refused", said: error.message };
}

/** Passes messages on, and keeps the number of the last request and what went wrong with each. */
class NotingWriter implements MessageWriter {
  last: Id | undefined;
  /** The library gives whoever made a request the message of the error alone. */
  readonly #errors = new Map<Id | undefined, unknown>();
  readonly onError: MessageWriter["onError"];
  readonly onClose: MessageWriter["onClose"];
  readonly #writer: MessageWriter;

  constructor(writer: MessageWriter) {
    this.#writer = writer;
    this.onError = writer.onError;
    this.onClose = writer.onClose;
  }

  async write(message: Message): Promise<void> {
    const { id, method } = message as { id?: Id; method?: string };
    if (id !== undefined && method !== undefined) this.last = id;
    try {
      await this.#writer.write(message);
    } catch (error) {
      if (id !== undefined) this.#errors.set(id, error);
      throw error;
    }
  }

  /** That request `id` was not sent for want of a key, where that is why. */
  keyFault(id: Id | undefined): Extract<Talked, { kind: "unsent" }> | undefined {
    const error = this.#errors.get(id);
    this.#errors.delete(id);
    const fault = asKeyFault(error instanceof Error ? error.cause : undefined);
    return fault.code === "unknown" ? undefined : { kind: "unsent", fault };
  }

  end(): void {
    this.#writer.end();
  }

  dispose(): void {
    this.#writer.dispose();
  }
}
