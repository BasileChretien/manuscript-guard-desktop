// The engine's requests (its docs/serve.md), over any pair of a reader and a writer: the shell's in
// the app, the pinned engine's own output and input in the tests.
//
// Whoever imports this also imports `vscode-jsonrpc/browser` or `vscode-jsonrpc/node`, which gives
// the library what it runs on.

import {
  createMessageConnection,
  ErrorCodes,
  type MessageReader,
  type MessageWriter,
  NullLogger,
  ResponseError,
} from "vscode-jsonrpc";
import type { AppMap, Parity } from "./map.ts";

export interface EngineClient {
  /** The document as it came: `accept` says whether the app can read it. */
  capabilities: () => Promise<unknown>;
  parity: (map: AppMap) => Promise<Parity>;
  /** Stops listening, and refuses the requests still waiting for an answer. */
  dispose: () => void;
}

/** Whether a request failed because the engine could not be written to, and not by its answer. */
export function unsent(error: unknown): boolean {
  return error instanceof ResponseError && error.code === ErrorCodes.MessageWriteError;
}

export function connect(reader: MessageReader, writer: MessageWriter): EngineClient {
  const connection = createMessageConnection(reader, writer, NullLogger);
  connection.listen();
  return {
    capabilities: () => connection.sendRequest("capabilities"),
    parity: (map) => connection.sendRequest("parity", { map }),
    dispose: () => connection.dispose(),
  };
}
