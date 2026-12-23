// What the window asks of the shell, which starts the engine and passes its messages on. The shell
// reads no message; it says when one comes, when the engine logs a line, and when it ends.

import {
  AbstractMessageReader,
  AbstractMessageWriter,
  type DataCallback,
  type Disposable,
  type Message,
} from "vscode-jsonrpc";

export type EngineEvent =
  | { kind: "message"; text: string }
  | { kind: "log"; line: string }
  /** `broken` says what it wrote that was no message, where that is why it was ended. */
  | { kind: "ended"; status: number | null; broken: string | null };

export interface Shell {
  /** Starts the engine, once the one before it has ended with everything it started. */
  start: (on: (event: EngineEvent) => void) => Promise<void>;
  send: (message: string) => Promise<void>;
}

export class ShellReader extends AbstractMessageReader {
  #on: DataCallback | undefined;

  listen(callback: DataCallback): Disposable {
    this.#on = callback;
    return { dispose: () => (this.#on = undefined) };
  }

  /** Takes a message, and throws where its text is not JSON. */
  take(text: string): void {
    const message = JSON.parse(text) as Message;
    this.#on?.(message);
  }
}

export class ShellWriter extends AbstractMessageWriter {
  readonly #shell: Shell;

  constructor(shell: Shell) {
    super();
    this.#shell = shell;
  }

  async write(message: Message): Promise<void> {
    try {
      await this.#shell.send(JSON.stringify(message));
    } catch (error) {
      // Tauri gives the shell's reason as text, and vscode-jsonrpc reads it from an Error.
      throw error instanceof Error ? error : new Error(String(error));
    }
  }

  end(): void {}
}
