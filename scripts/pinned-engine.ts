// The pinned engine, started as the shell starts it (engine/launch.json), with vscode-jsonrpc's own
// reader and writer in the place of the shell.

import { type ChildProcess, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import {
  createMessageConnection,
  type MessageConnection,
  StreamMessageReader,
  StreamMessageWriter,
} from "vscode-jsonrpc/node";
import launch from "../engine/launch.json" with { type: "json" };
import { connect, type EngineClient } from "../src/engine/client.ts";

const VENV = join(import.meta.dirname, "../engine/.venv");
const PYTHON = [join(VENV, "Scripts/python.exe"), join(VENV, "bin/python")].find(existsSync);

export interface PinnedEngine {
  client: EngineClient;
  stop: () => Promise<void>;
}

/** The engine's language server, which speaks the protocol editors know. */
export interface PinnedLanguageServer {
  connection: MessageConnection;
  process: ReturnType<typeof startPython>;
  stop: () => Promise<void>;
}

/** Starts the engine's Python as the shell does, with `args` where they are not the shell's own. */
export function startPython(args: readonly string[]) {
  if (!PYTHON) {
    throw new Error("the pinned engine is not installed here: run `npm run engine`");
  }
  // Windows takes the names of variables in any case.
  const kept = Object.entries(process.env).filter(
    ([name]) => !launch.remove.includes(name.toUpperCase()),
  );
  // No test depends on the Ollama of the computer it runs on: the engine takes it for one that is off.
  const env = { ...Object.fromEntries(kept), ...launch.set, MANUSCRIPT_GUARD_NO_OLLAMA: "1" };
  return spawn(PYTHON, args, { stdio: ["pipe", "pipe", "pipe"], env });
}

export function startPinnedEngine(): PinnedEngine {
  const child = startPython([...launch.args, ...launch.serve]);
  child.stderr.pipe(process.stderr);
  const client = connect(
    new StreamMessageReader(child.stdout),
    new StreamMessageWriter(child.stdin),
  );
  return { client, stop: () => ended(child) };
}

export function startPinnedLanguageServer(): PinnedLanguageServer {
  const child = startPython([...launch.args, ...launch.language]);
  child.stderr.pipe(process.stderr);
  const connection = createMessageConnection(
    new StreamMessageReader(child.stdout),
    new StreamMessageWriter(child.stdin),
  );
  connection.listen();
  return { connection, process: child, stop: () => ended(child) };
}

/** Closes the engine's input, as the shell does, on which it ends. */
function ended(child: ChildProcess): Promise<void> {
  return new Promise((done) => {
    if (child.exitCode !== null || child.signalCode !== null) return done();
    child.once("exit", () => done());
    child.stdin?.end();
  });
}
