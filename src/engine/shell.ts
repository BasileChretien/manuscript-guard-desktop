// What the window asks of the shell, which starts the engine and passes its messages on. The shell
// reads no message; it says when one comes, when the engine logs a line, and when it ends.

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
  /** Starts the engine, once the one before it has ended with everything it started. */
  start: (on: (event: EngineEvent) => void) => Promise<void>;
  send: (message: string) => Promise<void>;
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
  readonly #shell: Shell;
  /** Why the last message that could not be sent was not. */
  fault: Fault | undefined;

  constructor(shell: Shell) {
    super();
    this.#shell = shell;
  }

  async write(message: Message): Promise<void> {
    try {
      await this.#shell.send(JSON.stringify(message));
    } catch (error) {
      this.fault = asFault(error);
      throw new Error(this.fault.code);
    }
  }

  end(): void {}
}
