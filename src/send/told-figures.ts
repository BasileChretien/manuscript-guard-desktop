// The figures of the paper, and where the reading of each stands, as the engine says it
// (`review --figures --json`), by its own schema `figures`. Whether somebody has looked at one as it is
// now is the engine's word.

import type { Outcome } from "../engine/client.ts";
import { documentOf } from "../engine/providers.ts";
import { type Finding, readFinding, type Severity } from "../findings/findings.ts";

export const VERDICTS = ["pass", "concerns"] as const;
export type Verdict = (typeof VERDICTS)[number];

/** What a reading of a figure answers. */
export interface Question {
  id: string;
  asks: string;
}

export interface Reading {
  by: string;
  on: string;
  verdict: Verdict;
  /** Of the picture that they saw. */
  content_sha256: string;
  checks: { id: string; ok: boolean; note: string | null }[];
  /** `answer` is the words of the paper that an author answered with. */
  raised: { severity: Severity; message: string; where: string | null; answer: string | null }[];
}

const STATES = ["unread", "unreadable", "stale", "incomplete", "concerns", "passed"] as const;

interface Printed {
  /** What the engine's checks call it. */
  name: string;
  /** One file of it, from the project's folder. Of a picture outside it, the file's name alone. */
  file: string;
  /** Whether it is outside: a file of its name in the project's folder is another picture then. */
  outside: boolean;
  /** All of them, one to a format. */
  files: string[];
  supplementary: boolean | null;
  content_sha256: string;
  legend: { text: string; file: string; line: number } | null;
  alt: string | null;
  alt_file: string;
  state: string;
  review_file: string;
  reading: Reading | null;
  /** The ones before it, the newest first. */
  earlier: { file: string; reading: Reading | null }[];
  findings: unknown[];
}

export interface Figure extends Omit<Printed, "state" | "findings"> {
  /** `other` is one that this version of the app has no words for. */
  state: (typeof STATES)[number] | "other";
  /** What the check says of its reading, at the paper's stage. */
  findings: readonly Finding[];
}

export interface Figures {
  questions: readonly Question[];
  figures: readonly Figure[];
}

const SCHEMA = "manuscript-guard/figures/1";

/** `null` where any of it cannot be read: one left out would be one that nobody is asked to look at. */
export function figuresOf(outcome: Outcome): Figures | null {
  const printed = documentOf<{ questions: Question[]; figures: Printed[] }>(outcome, SCHEMA);
  if (!printed) return null;
  const figures = printed.figures.map(figureOf);
  return figures.every((one) => one !== null) ? { questions: printed.questions, figures } : null;
}

function figureOf(printed: Printed): Figure | null {
  const findings = printed.findings.map(readFinding);
  // An engine that does not say where it is would have the person look at another.
  if (!findings.every((one) => one !== null) || typeof printed.outside !== "boolean") return null;
  return { ...printed, findings, state: STATES.find((one) => one === printed.state) ?? "other" };
}

/** Whether somebody has looked at it, whole, as it is now. */
export const isLookedAt = ({ state }: Figure): boolean =>
  state === "passed" || state === "concerns";

/** Whether what a reading says stops the paper until the figure is put right and looked at again. */
export const stops = ({
  verdict,
  checks,
  raised,
}: {
  verdict: Verdict | null;
  checks: readonly { ok: boolean | null }[];
  raised: readonly { severity: Severity | null }[];
}): boolean =>
  verdict === "concerns" ||
  checks.some(({ ok }) => ok === false) ||
  raised.some(({ severity }) => severity === "fail");

/** Whether nothing of a figure stands between the paper and the journal. An early stage of the paper
 * does not say so by its findings: much is not due then. */
export const isDone = ({ state, reading, findings }: Figure): boolean =>
  state === "passed" &&
  reading !== null &&
  !stops(reading) &&
  !findings.some(({ severity }) => severity === "fail");
