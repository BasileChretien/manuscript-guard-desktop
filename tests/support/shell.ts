// A shell of the tests' own, with an engine that answers what the test gives it.

import type { EngineEvent, Shell } from "../../src/engine/shell.ts";

export const DOCUMENT = {
  version: 1,
  engine: "9.9.9",
  commands: [{ name: "check" }, { name: "audit" }],
  gates: [{ id: "G1" }],
  features: [{ id: "editor" }],
  codes: [{ code: "no-review" }],
  code_prefixes: [],
};

/** Each start of the engine, in order: what the test makes it say, and what it was sent. */
export interface Start {
  say: (event: EngineEvent) => void;
  sent: string[];
}

export class StandInShell implements Shell {
  readonly starts: Start[] = [];
  /** The answer to `capabilities`; left undefined, none comes. */
  document: unknown = DOCUMENT;
  /** Why the engine cannot be started, where it cannot. */
  failure: string | undefined;
  /** Why no message can be sent, where none can. */
  unsent: string | undefined;

  start(on: (event: EngineEvent) => void): Promise<void> {
    this.starts.push({ say: on, sent: [] });
    return this.failure === undefined ? Promise.resolve() : Promise.reject(this.failure);
  }

  send(message: string): Promise<void> {
    const engine = this.latest;
    engine.sent.push(message);
    // As Tauri does, with the text alone and no Error around it.
    if (this.unsent !== undefined) return Promise.reject(this.unsent);
    const { id, method } = JSON.parse(message);
    if (method === "capabilities" && this.document !== undefined) {
      const text = JSON.stringify({ jsonrpc: "2.0", id, result: this.document });
      queueMicrotask(() => engine.say({ kind: "message", text }));
    }
    return Promise.resolve();
  }

  get latest(): Start {
    const last = this.starts.at(-1);
    if (!last) throw new Error("the engine was not started");
    return last;
  }
}
