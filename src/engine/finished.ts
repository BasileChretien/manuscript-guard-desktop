// A person's finished reading of the paper, which the engine files whole and seals (`reading/finish` in
// its docs/serve.md). What it answers is checked here, and against the engine in `tests/contract`.

import type { EngineClient } from "./client.ts";
import { type Failure, got } from "./texts.ts";

/** The reading, by the engine's own schema `finished-reading`. */
export interface Finished {
  round: number;
  reviewer: string;
  /** Who read. */
  reader: string;
  /** What the reviewer looks at. */
  remit: string;
  /** Of the paper as it was shown. */
  manuscript_sha256: string;
  verdict: string;
  summary?: string;
  findings: { severity: string; finding: string; quote?: string }[];
}

/** What becomes of the words that a point is about. */
export interface Quoted {
  quote: "found" | "not-found" | "too-short" | null;
  /** How many words there are, where they are too few to be looked for. */
  words: number | null;
}

export interface Filed {
  /** The record of the reading, in the paper's folder. */
  file: string;
  /** In the order of the points. */
  findings: Quoted[];
  /** Why the paper could not be made as it is printed. A number in it could then not be looked for. */
  notPrinted: string | null;
}

export type Filing =
  | { kind: "given"; value: Filed }
  /** The paper is no longer the one that was read, and nothing was filed. */
  | { kind: "changed" }
  /** Windows does not let the record be written, or another program writes the panel. */
  | { kind: "held"; said: string }
  | Failure;

const CHANGED = -32003;
const HELD = -32004;

/** Has it filed and sealed, or with `isLook` only says what would become of it. */
export async function finish(
  engine: Pick<EngineClient, "text">,
  folder: string,
  finished: Finished,
  isLook: boolean,
): Promise<Filing> {
  const reading = { schema: "manuscript-guard/finished-reading/1", ...finished };
  const answer = await engine.text("reading/finish", { folder, reading, look: isLook });
  if (answer.kind === "refused" && answer.code === CHANGED) return { kind: "changed" };
  if (answer.kind === "refused" && answer.code === HELD) return { kind: "held", said: answer.said };
  const filed = got(answer, (value) => readFiled(value, finished.findings.length, isLook));
  // It begins with the name of the request, which is nothing to a person.
  return filed.kind === "refused" ? { ...filed, said: filed.said.replace(NAMED, "") } : filed;
}

const NAMED = /^reading\/finish: /;

const QUOTES = ["found", "not-found", "too-short", null] as const;

function readFiled(value: unknown, count: number, isLook: boolean): Filed | null {
  if (typeof value !== "object" || value === null) return null;
  const { file, filed, findings, not_printed } = value as Record<string, unknown>;
  if (typeof file !== "string" || filed !== !isLook || !Array.isArray(findings)) return null;
  if (not_printed !== null && typeof not_printed !== "string") return null;
  const read = findings.map(readQuoted);
  if (read.length !== count || !read.every((one) => one !== null)) return null;
  return { file, findings: read, notPrinted: not_printed };
}

function readQuoted(one: unknown): Quoted | null {
  if (typeof one !== "object" || one === null) return null;
  const { quote: given, words } = one as Record<string, unknown>;
  const quote = QUOTES.find((known) => known === given);
  if (quote === undefined || (words !== null && typeof words !== "number")) return null;
  return { quote, words };
}
