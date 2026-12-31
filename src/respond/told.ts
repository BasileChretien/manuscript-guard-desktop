// Where the rounds of review of a paper stand, as the engine's `respond --json` says it (its
// respond.schema.json, to which `tests/contract` holds what is read here). Whether a point is
// answered, and whether anything found refuses its answer, is the engine's word.

import { every } from "../build/told.ts";
import { type Finding, isObject, isText, readFinding } from "../findings/findings.ts";

const SCHEMA = "manuscript-guard/respond/1";
export const STATES = ["unanswered", "answered", "refused"] as const;
export type State = (typeof STATES)[number];
/** What an answer can say was changed: the words of the text, or a thing by its name. */
export const KINDS = ["text", "manuscript", "results", "figure", "analysis"] as const;
export type Kind = (typeof KINDS)[number];

/** What the engine needs a person's word for: whether these words are new to what the journal received. */
export interface Unsure {
  /** What the engine calls it, by which an author gives their word. */
  finding: string;
  /** The words of the change with their values filled in, for which an author's word is kept. `null` where
   * the engine gives a part of them alone. */
  filled: string | null;
  /** The words of that file which come nearest, or `null` where none do. */
  nearest: string | null;
  /** The author who said that theirs are new, and the day. */
  signed: { by: string; on: string } | null;
}

/** One change that an answer claims. */
export interface Claim {
  kind: Kind;
  name: string | null;
  /** What the text is said to read now, and the section it is said to stand in. */
  quote: string | null;
  section: string | null;
  note: string | null;
  unsure: Unsure | null;
  findings: Finding[];
}

export interface Point {
  id: string;
  state: State;
  /** The reviewer's words, which the journal sent in confidence. */
  comment: string;
  /** The paragraph the comment was attached to. */
  where: string | null;
  /** Empty where there is none. */
  answer: string;
  /** Why nothing was changed, and empty where the answer does not say so. */
  why: string;
  claims: Claim[];
  /** What is found of the point, and of none of its claims. */
  findings: Finding[];
}

export interface Reviewer {
  id: string;
  points: Point[];
}

export interface Round {
  round: number;
  /** Its note, from the project's folder. */
  file: string;
  /** By which the engine knows that the note is still the one it read, or `null` where it was not read. */
  digest: string | null;
  /** Whether the note has the shape of a round. Where it has not, what is found says why. */
  readable: boolean;
  journal: string | null;
  editor: string | null;
  decision: string | null;
  received: string | null;
  /** The copy of the text that the round keeps, and the Word file beside it. `files` are the names of
   * those the journal received, where the round was opened from them. */
  sent: { folder: string; isKept: boolean; document: string | null; files: string[] };
  reviewers: Reviewer[];
  /** What is found of the round, and of none of its points. */
  findings: Finding[];
}

export interface Told {
  /** Whether every point is answered, and nothing found would stop a resubmission. */
  isComplete: boolean;
  rounds: Round[];
}

/** What the engine said, or `null` where any of it cannot be read: a point left out would be one that
 * nobody answers. */
export function readRounds(json: unknown): Told | null {
  if (!isObject(json) || json.schema !== SCHEMA || typeof json.complete !== "boolean") return null;
  const rounds = every(json.rounds, readRound);
  return rounds && { isComplete: json.complete, rounds };
}

type Read<Item> = (one: Record<string, unknown>) => Item | null;

/** Whether it is a text, or `null`, by which the engine says that there is none. */
const isSaid = (one: unknown): one is string | null => one === null || typeof one === "string";

const readRound: Read<Round> = (one) => {
  const { round, file, digest, readable, journal, editor, decision, received_on: received } = one;
  const sent = isObject(one.sent) && readSent(one.sent);
  const reviewers = every(one.reviewers, readReviewer);
  const findings = every(one.findings, readFinding);
  if (typeof round !== "number" || !isText(file) || typeof readable !== "boolean") return null;
  if (!isSaid(journal) || !isSaid(editor) || !isSaid(decision) || !isSaid(received)) return null;
  if (!sent || !reviewers || !findings || !isSaid(digest)) return null;
  return {
    ...{ round, file, digest, readable, journal, editor, decision, received },
    ...{ sent, reviewers, findings },
  };
};

const readSent: Read<Round["sent"]> = ({ folder, kept: isKept, document, files }) =>
  isText(folder) && typeof isKept === "boolean" && isSaid(document) && areTexts(files)
    ? { folder, isKept, document, files }
    : null;

const areTexts = (list: unknown): list is string[] => Array.isArray(list) && list.every(isText);

const readReviewer: Read<Reviewer> = ({ id, points: given }) => {
  const points = every(given, readPoint);
  return isText(id) && points ? { id, points } : null;
};

const readPoint: Read<Point> = (one) => {
  const { id, comment, where, response: answer, rebutted: why } = one;
  const state = STATES.find((known) => known === one.state);
  const claims = every(one.claims, readClaim);
  const findings = every(one.findings, readFinding);
  if (!isText(id) || !state || !claims || !findings || !isSaid(where)) return null;
  if (typeof comment !== "string" || typeof answer !== "string" || typeof why !== "string") {
    return null;
  }
  return { id, state, comment, where, answer, why, claims, findings };
};

const readClaim: Read<Claim> = (one) => {
  const { name, quote, section, note } = one;
  const kind = KINDS.find((known) => known === one.kind);
  const findings = every(one.findings, readFinding);
  if (!kind || !findings) return null;
  if (!isSaid(name) || !isSaid(quote) || !isSaid(section) || !isSaid(note)) return null;
  const whole = wholeOf(quote, findings);
  const unsure = isObject(one.unsure) ? readUnsure({ filled: whole, ...one.unsure }) : null;
  if (one.unsure !== null && !unsure) return null;
  return { kind, name, quote, section, note, unsure, findings };
};

const readUnsure: Read<Unsure> = ({ finding, filled, nearest, signed }) => {
  if (!isText(finding) || !isSaid(filled) || !isSaid(nearest)) return null;
  if (signed === null) return { finding, filled, nearest, signed };
  if (!isObject(signed) || !isText(signed.by) || !isText(signed.on)) return null;
  return { finding, filled, nearest, signed: { by: signed.by, on: signed.on } };
};

/** How much of such words is in the finding. */
const IN_FINDING = 140;

/** The words with their values filled in, for an engine that does not say `filled`, as 0.2.582 does not: they
 * are in its finding, and of long ones a part. */
function wholeOf(quote: string | null, findings: Finding[]): string | null {
  if (quote === null || !quote.includes("{{")) return quote;
  const said = findings.find(({ code }) => code === "quoted-text-unsure")?.context ?? "";
  return said === "" || said.length >= IN_FINDING ? null : said;
}

/** Where the person is: at this point of this round. */
export interface At {
  round: number;
  /** The point's key among those listed, and what its note calls it. */
  key: string;
  id: string;
}

export const sameAt = (one: At, { round, key }: At): boolean =>
  one.round === round && one.key === key;

/** The round and the point there, or `null` where what was told has no such point. */
export function pointAt(told: Told | null, at: At): { round: Round; point: Listed } | null {
  const round = told?.rounds.find((one) => one.round === at.round);
  const point = round && listed(round).find(({ key }) => key === at.key);
  return point ? { round, point } : null;
}

/** Whether the note of this round is there and has not the shape of one: nothing is known of its points. */
export const isSpoiled = (told: Told, { round }: At): boolean =>
  told.rounds.some((one) => one.round === round && !one.readable);

/** A point as the page lists it. */
export interface Listed {
  /** The same from one reading to the next. A note can give two points one number. */
  key: string;
  reviewer: string;
  point: Point;
}

/** The key of a reviewer's point, where they have others of that number `before` it. */
export const keyOf = (reviewer: string, id: string, before = 0): string =>
  `${JSON.stringify([reviewer, id])} ${before}`;

export function listed({ reviewers }: Round): Listed[] {
  const seen = new Map<string, number>();
  return reviewers.flatMap(({ id: reviewer, points }) =>
    points.map((point) => {
      const first = keyOf(reviewer, point.id);
      const before = seen.get(first) ?? 0;
      seen.set(first, before + 1);
      return { key: keyOf(reviewer, point.id, before), reviewer, point };
    }),
  );
}

/** The point to begin with: the first that is not answered, or whose answer is refused. */
export const firstOpen = (all: readonly Listed[]): Listed | null =>
  all.find(({ point }) => point.state !== "answered") ?? all[0] ?? null;
