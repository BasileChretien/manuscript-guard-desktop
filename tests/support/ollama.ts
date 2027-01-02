// An Ollama of a test's own on this computer: it lists the models the test gives it, remembers what it is
// asked, and answers what the test says. It holds no model and sends nothing on.

import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { text } from "node:stream/consumers";

/** A model as Ollama lists one. */
export interface Row {
  name: string;
  digest: string;
  capabilities: string[];
  remote_host?: string;
  remote_model?: string;
}
export const row = (name: string, more: Partial<Row> = {}): Row => ({
  ...{ name, digest: "a".repeat(64), capabilities: ["completion"] },
  ...more,
});

/** What the engine asks a model for, as the model of a test answers it. */
export interface Answer {
  summary: string;
  points: { severity: "major" | "minor"; quote: string; point: string }[];
}

export class StandInOllama {
  models: Row[] = [row("reads-here:latest")];
  version = "0.40.0";
  /** What is in the answer of its models, or `null` where none comes. */
  says: Answer | null = { summary: "", points: [] };
  /** What is sent to a model, whole. */
  readonly given: string[] = [];
  readonly #server: Server;
  /** Tells the test that a model was asked. */
  #told = () => {};

  private constructor(server: Server) {
    this.#server = server;
  }

  static async open(): Promise<StandInOllama> {
    const server = createServer();
    const one = new StandInOllama(server);
    server.on("request", async (request, response) => {
      const body = await text(request);
      const answer = one.#answer(request.url ?? "", body);
      if (answer === null) return;
      response.setHeader("Content-Type", "application/json");
      response.end(JSON.stringify(answer));
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    return one;
  }

  #answer(path: string, body: string): object | null {
    if (path === "/api/tags") return { models: this.models };
    if (path === "/api/version") return { version: this.version };
    if (path === "/api/show") {
      return { model_info: { "general.architecture": "test", "test.context_length": 65_536 } };
    }
    this.given.push(body);
    this.#told();
    if (this.says === null) return null;
    const message = { role: "assistant", content: JSON.stringify(this.says) };
    const words = body.split(/\s+/).length;
    return { message, done: true, done_reason: "stop", prompt_eval_count: words, eval_count: 9 };
  }

  /** Ends once a model is asked from now on. */
  asked(): Promise<void> {
    return new Promise((done) => {
      this.#told = done;
    });
  }

  /** What an engine is started with, so that its jobs take this for the Ollama of the computer. */
  get environment(): Record<string, string> {
    const { port } = this.#server.address() as AddressInfo;
    return {
      STAND_IN_OLLAMA: `http://127.0.0.1:${port}/v1`,
      PYTHONPATH: join(import.meta.dirname, "ollama"),
      MANUSCRIPT_GUARD_NO_OLLAMA: "",
    };
  }

  close(): Promise<void> {
    this.#server.closeAllConnections();
    return new Promise((done) => this.#server.close(() => done()));
  }
}
