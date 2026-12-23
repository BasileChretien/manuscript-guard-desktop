// The pinned engine, started as the shell starts it, with vscode-jsonrpc's own reader and writer in
// the place of the shell.

import { type ChildProcess, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { StreamMessageReader, StreamMessageWriter } from "vscode-jsonrpc/node";
import { connect, type EngineClient } from "../src/engine/client.ts";

const VENV = join(import.meta.dirname, "../engine/.venv");
const PYTHON = [join(VENV, "Scripts/python.exe"), join(VENV, "bin/python")].find(existsSync);

export interface PinnedEngine {
  client: EngineClient;
  stop: () => Promise<void>;
}

export function startPinnedEngine(): PinnedEngine {
  if (!PYTHON) {
    throw new Error("the pinned engine is not installed here: run `npm run engine`");
  }
  const child = spawn(PYTHON, ["-m", "manuscript_guard", "serve"], {
    stdio: ["pipe", "pipe", "inherit"],
  });
  const client = connect(
    new StreamMessageReader(child.stdout),
    new StreamMessageWriter(child.stdin),
  );
  return { client, stop: () => ended(child) };
}

/** Closes the engine's input, as the shell does, on which it ends. */
function ended(child: ChildProcess): Promise<void> {
  return new Promise((done) => {
    child.once("exit", () => done());
    child.stdin?.end();
  });
}
