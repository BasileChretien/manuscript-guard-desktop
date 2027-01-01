// A person's finished reading of a figure, which the engine files whole (`figure/finish` in its
// docs/serve.md). What it answers is checked here, and against the engine in `tests/contract`.

import type { EngineClient } from "./client.ts";
import { type Failure, got } from "./texts.ts";

/** The reading, by the engine's own schema `figure-reading`. */
export interface Finished {
  /** Its file, as the engine names it. */
  figure: string;
  /** Of the picture as it was shown. */
  content_sha256: string;
  /** Who looked. */
  reader: string;
  verdict: string;
  checks: { id: string; ok: boolean; note: string }[];
  findings: { severity: string; message: string; where?: string }[];
}

export interface Filed {
  /** The record of the reading, in the paper's folder. */
  file: string;
  /** Where the reading before it is kept, or `null` where there was none. */
  earlier: string | null;
}

export type Filing =
  | { kind: "given"; value: Filed }
  /** What was shown is no longer so, and nothing was filed. */
  | { kind: "changed" }
  /** Windows does not let the record be written. */
  | { kind: "held"; said: string }
  | Failure;

const CHANGED = -32003;
const HELD = -32004;

/** Has it filed, or with `isLook` only says where it would be. */
export async function finish(
  text: EngineClient["text"],
  folder: string,
  finished: Finished,
  isLook: boolean,
): Promise<Filing> {
  const reading = { schema: "manuscript-guard/figure-reading/1", ...finished };
  const answer = await text("figure/finish", { folder, reading, look: isLook });
  if (answer.kind === "refused" && answer.code === CHANGED) return { kind: "changed" };
  if (answer.kind === "refused" && answer.code === HELD) return { kind: "held", said: answer.said };
  const filed = got(answer, (value) => readFiled(value, isLook));
  // It begins with the name of the request, which is nothing to a person.
  return filed.kind === "refused" ? { ...filed, said: filed.said.replace(NAMED, "") } : filed;
}

const NAMED = /^figure\/finish: /;

function readFiled(value: unknown, isLook: boolean): Filed | null {
  if (typeof value !== "object" || value === null) return null;
  const { file, filed, earlier } = value as Record<string, unknown>;
  if (typeof file !== "string" || filed !== !isLook) return null;
  return earlier === null || typeof earlier === "string" ? { file, earlier } : null;
}
