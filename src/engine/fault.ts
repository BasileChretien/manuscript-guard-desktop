// What went wrong between the app and its engine: a code, for which the catalogue has the words,
// and what those words quote. The shell's codes are in crates/engine-host/src/fault.rs, and a test
// in src-tauri/src/engine.rs holds the catalogue to them.

import app from "../../locales/en/app.json" with { type: "json" };

export type FaultCode = keyof typeof app.stopped.faults;

export interface Fault {
  code: FaultCode;
  /** A line the engine wrote, or what Windows said. */
  quoted: string | null;
}

/** The fault a call to the shell failed with, and `unknown` where it is none the app has words for:
 * what Tauri itself refuses comes as text. */
export function asFault(error: unknown): Fault {
  const { code, quoted } = (typeof error === "object" && error ? error : {}) as Partial<Fault>;
  if (code !== undefined && code in app.stopped.faults) return { code, quoted: quoted ?? null };
  return { code: "unknown", quoted: error instanceof Error ? error.message : String(error) };
}
