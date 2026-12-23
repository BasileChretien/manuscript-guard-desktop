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
  /** What was asked of it, in order. */
  readonly asked: ("start" | "stop")[] = [];
  /** The answer to `capabilities`; left undefined, none comes. */
  document: unknown = DOCUMENT;
  /** Why the engine cannot be started, where it cannot. */
  failure: unknown;
  /** Why no message can be sent, where none can. */
  unsent: unknown;
  /** What `stop` waits for. */
  stopping: Promise<void> = Promise.resolve();

  start(on: (event: EngineEvent) => void): Promise<void> {
    this.asked.push("start");
    this.starts.push({ say: on, sent: [] });
    return this.failure === undefined ? Promise.resolve() : Promise.reject(this.failure);
  }

  send(message: string): Promise<void> {
    const engine = this.latest;
    engine.sent.push(message);
    if (this.unsent !== undefined) return Promise.reject(this.unsent);
    const { id, method } = JSON.parse(message);
    if (method === "capabilities" && this.document !== undefined) {
      const text = JSON.stringify({ jsonrpc: "2.0", id, result: this.document });
      queueMicrotask(() => engine.say({ kind: "message", text }));
    }
    return Promise.resolve();
  }

  stop(): Promise<void> {
    this.asked.push("stop");
    return this.stopping;
  }

  get latest(): Start {
    const last = this.starts.at(-1);
    if (!last) throw new Error("the engine was not started");
    return last;
  }
}
