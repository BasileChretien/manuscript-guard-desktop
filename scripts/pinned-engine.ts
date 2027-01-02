// The pinned engine, started as the shell starts it (engine/launch.json), with vscode-jsonrpc's own
// reader and writer in the place of the shell.

import { type ChildProcess, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { StreamMessageReader, StreamMessageWriter } from "vscode-jsonrpc/node";
import launch from "../engine/launch.json" with { type: "json" };
import { connect, type EngineClient } from "../src/engine/client.ts";
import type { LiveShell } from "../src/engine/live.ts";
import type { EngineEvent } from "../src/engine/shell.ts";

const ENGINE = join(import.meta.dirname, "../engine");
/** The one `npm run engine` installs, or else the one `npm run engine:bundle` lays out for the package. */
const PYTHON = [".venv/Scripts/python.exe", ".venv/bin/python", "runtime/python/python.exe"]
  .map((program) => join(ENGINE, program))
  .find(existsSync);

/** What an AI agent sets for the programs it starts, by which the engine knows one and gives it nothing
 * of a paper somebody else wrote. A test does what a person does, with papers invented for it, whoever
 * runs it: the engine's own tests take these off as well. */
export const OF_AGENTS: readonly string[] = [
  "CLAUDECODE",
  "AI_AGENT",
  "CODEX_SANDBOX_NETWORK_DISABLED",
];

export interface PinnedEngine {
  client: EngineClient;
  stop: () => Promise<void>;
}

/** The engine's language server, behind the calls the window has of the shell. */
export class PinnedLanguageServer implements LiveShell {
  /** All it said. */
  readonly said: string[] = [];
  process: ReturnType<typeof startPython> | undefined;
  #writer: StreamMessageWriter | undefined;

  async start(on: (event: EngineEvent) => void): Promise<void> {
    const child = startPython([...launch.args, ...launch.language]);
    this.process = child;
    child.stderr.on("data", (line) => on({ kind: "log", line: String(line) }));
    child.once("exit", (status) => on({ kind: "ended", status, broken: null }));
    this.#writer = new StreamMessageWriter(child.stdin);
    new StreamMessageReader(child.stdout).listen((message) => {
      const text = JSON.stringify(message);
      this.said.push(text);
      on({ kind: "message", text });
    });
  }

  async send(message: string): Promise<void> {
    await this.#writer?.write(JSON.parse(message));
  }

  async stop(): Promise<void> {
    if (this.process) await ended(this.process);
  }
}

/** Starts the engine's Python as the shell does, with `args` where they are not the shell's own, and with
 * what a test adds to its environment. */
export function startPython(args: readonly string[], more: Readonly<Record<string, string>> = {}) {
  if (!PYTHON) {
    throw new Error("the pinned engine is not installed here: run `npm run engine`");
  }
  // Windows takes the names of variables in any case.
  const kept = Object.entries(process.env).filter(
    ([name]) => ![...launch.remove, ...OF_AGENTS].includes(name.toUpperCase()),
  );
  // No test depends on the Ollama of the computer it runs on: the engine takes it for one that is off.
  const env = {
    ...{ ...Object.fromEntries(kept), ...launch.set, MANUSCRIPT_GUARD_NO_OLLAMA: "1" },
    ...more,
  };
  return spawn(PYTHON, args, { stdio: ["pipe", "pipe", "pipe"], env });
}

export function startPinnedEngine(more: Readonly<Record<string, string>> = {}): PinnedEngine {
  const child = startPython([...launch.args, ...launch.serve], more);
  child.stderr.pipe(process.stderr);
  const client = connect(
    new StreamMessageReader(child.stdout),
    new StreamMessageWriter(child.stdin),
  );
  return { client, stop: () => ended(child) };
}

/** Closes the engine's input, as the shell does, on which it ends. */
function ended(child: ChildProcess): Promise<void> {
  return new Promise((done) => {
    if (child.exitCode !== null || child.signalCode !== null) return done();
    child.once("exit", () => done());
    child.stdin?.end();
  });
}
