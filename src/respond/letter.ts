// The response letter as a Word document, as the engine's `respond --word --json` says it: where it is,
// whether it can be sent, and why not. Whether it is ready is the engine's word.

import { type Copied, every, readCopied } from "../build/told.ts";
import type { Run } from "../commands/desk.ts";
import { type Finding, isObject, isText, readFinding } from "../findings/findings.ts";

export interface Letter {
  /** Where it goes, whether it was written or not. */
  path: string;
  isWritten: boolean;
  /** Why it was not written, and why the one that was written is not to be sent. */
  why: string | null;
  draft: string | null;
  /** The works its answers cite that the list of references does not have. */
  unknown: string[];
  /** The copies of what somebody had changed in it. */
  kept: Copied[];
  findings: Finding[];
}

/** What the engine said of the letter, or `null` where any of it cannot be read. */
export function readLetter(json: unknown): Letter | null {
  if (!isObject(json) || !isObject(json.letter)) return null;
  const { path, written: isWritten, why, draft, unknown } = json.letter;
  const kept = every(json.letter.kept, readCopied);
  const findings = every(json.letter.findings, readFinding);
  if (!isText(path) || typeof isWritten !== "boolean" || !kept || !findings) return null;
  if (!isSaid(why) || !isSaid(draft) || (!isWritten && why === null)) return null;
  if (!Array.isArray(unknown) || !unknown.every(isText)) return null;
  return { path, isWritten, why, draft, unknown, kept, findings };
}

/** Whether it is a sentence, or `null`, by which the engine says that there is none. */
const isSaid = (one: unknown): one is string | null => one === null || isText(one);

export const letterOf = (run: Run): Letter | null =>
  run.kind === "ended" && run.outcome.kind === "done" ? readLetter(run.outcome.json) : null;

/** `draft` is one that is there and is not to be sent. `unsure` is one that was cut short: the letter
 * that is there may be the one of before, or half of this. */
export type Went = "made" | "draft" | "not" | "unread" | "unsure";

export function wentHow(run: Run): Went | null {
  if (run.kind !== "ended") return null;
  const { outcome } = run;
  if (outcome.kind === "stopped" && outcome.isUnbegun) return null;
  if (outcome.kind !== "done") {
    return ["stopped", "late", "lost"].includes(outcome.kind) ? "unsure" : null;
  }
  const letter = letterOf(run);
  if (!letter) return "unread";
  if (!letter.isWritten) return "not";
  return letter.draft === null && outcome.exit === 0 ? "made" : "draft";
}
