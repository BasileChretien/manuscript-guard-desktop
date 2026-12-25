// What went wrong between the app and its engine: a code, for which the catalogue has the words,
// and what those words quote. The shell's codes are in crates/engine-host/src/fault.rs, and a test
// in src-tauri/src/engine.rs holds the catalogue to them. Those for the person's keys have one of
// their own, in src-tauri/src/keys.rs.

import app from "../../locales/en/app.json" with { type: "json" };

export type FaultCode = keyof typeof app.stopped.faults;
/** What can go wrong with a person's key, a sign-in or the look for Ollama. */
export type KeyFaultCode = keyof typeof app.keys.faults;

export interface Fault<Code = FaultCode> {
  code: Code;
  /** A line the engine wrote, or what Windows said. */
  quoted: string | null;
}

/** The fault a call to the shell failed with, and `unknown` where it is none the app has words for:
 * what Tauri itself refuses comes as text. */
export const asFault = (error: unknown): Fault => faultOf(app.stopped.faults, error);

export const asKeyFault = (error: unknown): Fault<KeyFaultCode> => faultOf(app.keys.faults, error);

function faultOf<Words extends { unknown: string }>(words: Words, error: unknown) {
  type Known = Fault<keyof Words | "unknown">;
  const { code, quoted } = (typeof error === "object" && error ? error : {}) as Partial<Known>;
  if (code !== undefined && code in words) return { code, quoted: quoted ?? null };
  const said = error instanceof Error ? error.message : String(error);
  return { code: "unknown" as const, quoted: said };
}
