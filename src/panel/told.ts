// What the panel's readers wrote, and where each round of theirs stands, as the engine says it
// (`review --json`), by its own schema `review-rounds`. What counts, what is answered and what still
// stands in the paper is the engine's word. The rounds of the analysis plan are not in it. The comments
// of the co-authors are (comments.ts), which are answered in the same way.

import type { Outcome } from "../engine/client.ts";
import { documentOf } from "../engine/providers.ts";
import { type Finding, readFinding } from "../findings/findings.ts";
import type { Commented } from "./comments.ts";

/** How serious a point is to its reader. The first is the most. */
export const SEVERITIES = ["major", "minor", "comment"] as const;
export type Severity = (typeof SEVERITIES)[number];
export const VERDICTS = ["pass", "minor-revision", "major-revision", "reject"] as const;
export type Verdict = (typeof VERDICTS)[number];

/** A sentence of the paper, or a heading. */
export interface Place {
  /** Its path in the folder of the manuscript. */
  file: string;
  /** Its section, as the engine names it. */
  label: string;
  sentence: string;
}

/** What was found of the words that a point is about. `not-checked` is not that they are not there. */
export interface Looked {
  quote: "found" | "not-found" | "too-short" | "none" | "not-checked";
  places: Place[] | null;
}

export interface Answer {
  /** What was done. */
  resolution: string | null;
  resolved_on: string | null;
  /** Why it is left as it is, and who decided that. */
  overridden: string | null;
  overridden_by: string | null;
}

/** The record of a reading. */
export interface Filed {
  /** From the project's root. */
  file: string;
  /** Of the file as it was read, or `null` where nothing can be written in it. */
  digest: string | null;
}

/** One point of a reader, in their words. */
export interface Raised {
  id: string;
  severity: Severity;
  finding: string;
  /** Where the reader says it is. */
  where: string | null;
  /** The words of the paper it is about, as the reader copied them. */
  quote: string | null;
  ask: "disclosure" | "computation" | "new-data" | null;
  /** What the paper leaves out, where the point is that. */
  missing: string | null;
  /** The wording it asks for. */
  edits: { old: string; new: string }[];
  /** In what its reader read, and in the paper as it is now. */
  filed: Looked;
  today: Looked;
  answered: boolean;
  answer: Answer | null;
  findings: Finding[];
}

export interface Reading extends Filed {
  who: string;
  reviewed_on: string;
  /** It decides nothing. */
  verdict: Verdict;
  summary: string | null;
  /** Whether what it read has changed since. */
  outdated: boolean;
  raised: Raised[];
  findings: Finding[];
}

export interface Reviewer {
  id: string;
  role: string | null;
  /** Who is to read as this reviewer, `null` for anybody, and whether a reading of theirs counts. */
  asked: { reader: string | null; filed: boolean }[];
  readings: Reading[];
}

export interface Round {
  round: number;
  /** Its panel. Two files can have one number. */
  file: string;
  /** Whether the file has the shape of a panel. Where it has not, what is found says why. */
  readable: boolean;
  opened_on: string | null;
  /** Whether everybody asked has read. A round that is complete can still not count (`outdated`). */
  complete: boolean;
  /** Whether it does not cover the paper as it is now (`lacksOf` says why), and the later round that
   * does. */
  outdated: boolean;
  superseded_by: number | null;
  reviewers: Reviewer[];
  /** The sentences that two readers or more are about. */
  shared: {
    places: { readers: { who: string; findings: { reviewer: string; id: string }[] }[] }[];
  };
  findings: Finding[];
}

export interface Told {
  /** By which the engine knows the text of the paper again. */
  manuscript_sha256: string;
  rounds_required: number;
  /** Those that count: complete, and of the whole paper as it is, or before one that is. */
  rounds_complete: number;
  /** Why the paper could not be made as the engine prints it. What stands in it is then not known. */
  not_printed: string | null;
  rounds: Round[];
  /** What the co-authors noted on the paper, which is in no round. */
  comments: Commented[];
  /** What is found of the review, and of none of its rounds. */
  findings: Finding[];
}

/** What the engine said, or `null` where any of it cannot be read. Exit status 1 is a document too:
 * something found would stop a submission. */
export function toldOf(outcome: Outcome): Told | null {
  const said = documentOf<Told>(outcome, "manuscript-guard/review-rounds/1", [0, 1]);
  if (!said) return null;
  let isWhole = true;
  const held = <Of extends { findings: Finding[] }>(one: Of): Of => {
    const findings = one.findings.map(readFinding).filter((each) => each !== null);
    isWhole &&= findings.length === one.findings.length;
    return { ...one, findings };
  };
  const ofReading = (one: Reading) => held({ ...one, raised: one.raised.map(held) });
  const ofComments = (one: Commented) => held({ ...one, raised: one.raised.map(held) });
  const ofRound = (one: Round) => {
    const reviewers = one.reviewers.map((each) => ({
      ...each,
      readings: each.readings.map(ofReading),
    }));
    return held({ ...one, reviewers });
  };
  // An engine that says nothing of comments has no page that shows them either.
  const comments = (said.comments ?? []).map(ofComments);
  const told = held({ ...said, rounds: said.rounds.map(ofRound), comments });
  return isWhole ? told : null;
}

/** Where an answer was written, and what it is. */
interface Change {
  file: string;
  /** Which of its record, from 1. */
  place: number;
  digest: string;
  answer: Answer | null;
}

/** The same, once this of this record has another answer, or none. */
export function withAnswer(told: Told, { file, place, digest, answer }: Change): Told {
  const changed = <Of extends { answer: Answer | null; answered: boolean }>(raised: Of[]): Of[] =>
    raised.map((each, at) =>
      at === place - 1 ? { ...each, answer, answered: answer !== null } : each,
    );
  const ofReading = (one: Reading): Reading =>
    one.file === file ? { ...one, digest, raised: changed(one.raised) } : one;
  const ofComments = (one: Commented): Commented => {
    if (one.file !== file) return one;
    const raised = changed(one.raised);
    const open = raised.filter(({ answered }) => !answered).length;
    return { ...one, digest, raised, counts: { ...one.counts, open } };
  };
  const rounds = told.rounds.map((round) => ({
    ...round,
    reviewers: round.reviewers.map((each) => ({
      ...each,
      readings: each.readings.map(ofReading),
    })),
  }));
  return { ...told, rounds, comments: told.comments.map(ofComments) };
}

/** What a reviewer is called. */
export const roleOf = ({ role, id }: Pick<Reviewer, "role" | "id">): string => role ?? id;

/** A reader, and as which reviewer. */
export const namedOf = (role: string, who: string): string => `${role}: ${who}`;

/** Which it is, whatever is written in its record: two of one record can have one name. */
export interface Mark {
  file: string;
  id: string;
  /** Which of those of that name it is, from 0. */
  nth: number;
}

export const sameMark = (one: Mark, other: Mark): boolean =>
  one.file === other.file && one.id === other.id && one.nth === other.nth;

/** What an author answers, in the record that has it: a point of a reader, or a comment of a co-author. */
export interface Answerable {
  mark: Mark;
  record: Filed;
  /** Which of its record it is, from 1. */
  place: number;
  raised: Pick<Raised, "id" | "finding" | "answer">;
}

/** A point, and whose it is. */
export interface Point extends Answerable {
  key: string;
  raised: Raised;
  who: string;
  role: string;
  /** The other readers that are about the same sentence. */
  others: string[];
}

/** All that a record has, each with what tells it from the others. */
export const placedIn = <Of extends Answerable["raised"]>({
  file,
  digest,
  raised,
}: Filed & { raised: readonly Of[] }): (Answerable & { raised: Of })[] =>
  raised.map((one, at) => ({
    mark: { file, id: one.id, nth: raised.slice(0, at).filter(({ id }) => id === one.id).length },
    record: { file, digest },
    place: at + 1,
    raised: one,
  }));

/** The points of a round, those of one severity as the engine lists them. */
export function pointsOf(round: Round): Point[] {
  const all = round.reviewers.flatMap((reviewer) =>
    reviewer.readings.flatMap((reading) =>
      placedIn(reading).map((one) => ({
        ...one,
        key: `${reviewer.id} ${reading.who} ${one.place}`,
        who: reading.who,
        role: roleOf(reviewer),
        others: othersOn(round, reading.who, reviewer.id, one.raised.id),
      })),
    ),
  );
  return SEVERITIES.flatMap((severity) => all.filter(({ raised }) => raised.severity === severity));
}

/** All that can have an answer. */
export const answerablesOf = ({ rounds, comments }: Told): Answerable[] => [
  ...rounds.flatMap(pointsOf),
  ...comments.flatMap((one) => placedIn(one)),
];

function othersOn({ shared }: Round, who: string, reviewer: string, id: string): string[] {
  const about = shared.places.filter(({ readers }) =>
    readers.some(
      (one) =>
        one.who === who &&
        one.findings.some((each) => each.reviewer === reviewer && each.id === id),
    ),
  );
  const others = about.flatMap(({ readers }) => readers.map((one) => one.who));
  return [...new Set(others)].filter((one) => one !== who);
}

/** Why a round does not cover the paper as it is now. Both can hold. Of a round that a later one has
 * replaced, the engine no longer says that a file was on nobody's list. */
export const lacksOf = ({ reviewers, findings }: Round) => ({
  isChanged: reviewers.some(({ readings }) => readings.some(({ outdated }) => outdated)),
  isUncovered: findings.some(({ code }) => code === "review-uncovered"),
});

/** Those asked of whom no reading counts. */
export const awaited = ({ reviewers }: Round) =>
  reviewers.flatMap((reviewer) =>
    reviewer.asked
      .filter(({ filed }) => !filed)
      .map(({ reader }) => ({ reader, role: roleOf(reviewer) })),
  );

/** What can be said of the words a point is about, or `null` where it is about none. */
export type Standing = "never" | "short" | "stands" | "gone" | "not-there" | "not-known";

export function standingOf({ filed, today }: Raised, isPrinted: boolean): Standing | null {
  if (filed.quote === "none") return null;
  if (filed.quote === "not-found") return "never";
  if (filed.quote === "too-short") return "short";
  if (today.quote === "found") return "stands";
  if (today.quote !== "not-found" || !isPrinted) return "not-known";
  return filed.quote === "found" ? "gone" : "not-there";
}
