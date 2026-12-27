// What the window asks of the shell, which starts the engine and passes its messages on. The shell
// reads none of these; it says when one comes, when the engine logs a line, and when it ends.

import {
  AbstractMessageReader,
  AbstractMessageWriter,
  type DataCallback,
  type Disposable,
  type Message,
} from "vscode-jsonrpc";
import { asFault, type Fault } from "./fault.ts";

export type EngineEvent =
  | { kind: "message"; text: string }
  | { kind: "log"; line: string }
  /** `broken` says what it wrote that was no message, where that is why it was ended. */
  | { kind: "ended"; status: number | null; broken: Fault | null };

export interface Shell {
  /** Starts the engine, once the one before it has ended. */
  start: (on: (event: EngineEvent) => void) => Promise<void>;
  send: (message: string) => Promise<void>;
  /** Sends a run that names the keys it needs, to which the shell adds them. */
  sendWithKeys: (message: string) => Promise<void>;
  /** Stops the engine, where one runs. */
  stop: () => Promise<void>;
}

export class ShellReader extends AbstractMessageReader {
  #on: DataCallback | undefined;

  listen(callback: DataCallback): Disposable {
    this.#on = callback;
    return { dispose: () => (this.#on = undefined) };
  }

  /** Takes a message, and answers false where its text is not JSON. */
  take(text: string): boolean {
    let message: Message;
    try {
      message = JSON.parse(text);
    } catch {
      return false;
    }
    this.#on?.(message);
    return true;
  }
}

export class ShellWriter extends AbstractMessageWriter {
  readonly #shell: Pick<Shell, "send" | "sendWithKeys">;
  /** The last message, until it is sent. */
  #last: Promise<void> | undefined;
  /** Why the last message that could not be sent was not. */
  fault: Fault | undefined;

  constructor(shell: Pick<Shell, "send" | "sendWithKeys">) {
    super();
    this.#shell = shell;
  }

  /** Sends each once the one before it has gone. The shell may take two in either order, and one
   * that stops a job is nothing to an engine that does not have the job yet. */
  write(message: Message): Promise<void> {
    const send = () => this.#send(message);
    const sent = this.#last ? this.#last.then(send, send) : send();
    this.#last = sent;
    const over = () => {
      if (this.#last === sent) this.#last = undefined;
    };
    sent.then(over, over);
    return sent;
  }

  async #send(message: Message): Promise<void> {
    const { params } = message as { params?: { keys?: unknown } };
    const text = JSON.stringify(message);
    try {
      await (params?.keys ? this.#shell.sendWithKeys(text) : this.#shell.send(text));
    } catch (error) {
      this.fault = asFault(error);
      throw new Error(this.fault.code, { cause: error });
    }
  }

  end(): void {}
}
