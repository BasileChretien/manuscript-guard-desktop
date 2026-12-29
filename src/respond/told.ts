// Where the rounds of review of a paper stand, as the engine's `respond --json` says it (its
// respond.schema.json, to which `tests/contract` holds what is read here). Whether a point is
// answered, and whether anything found refuses its answer, is the engine's word.

import { type Finding, isObject, isText, readFinding } from "../findings/findings.ts";

const SCHEMA = "manuscript-guard/respond/1";
export const STATES = ["unanswered", "answered", "refused"] as const;
export type State = (typeof STATES)[number];
/** What an answer can say was changed: the words of the text, or a thing by its name. */
export const KINDS = ["text", "manuscript", "results", "figure", "analysis"] as const;
export type Kind = (typeof KINDS)[number];

/** One change that an answer claims. */
export interface Claim {
  kind: Kind;
  name: string | null;
  /** What the text is said to read now, and the section it is said to stand in. */
  quote: string | null;
  section: string | null;
  note: string | null;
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
  /** Whether the note has the shape of a round. Where it has not, what is found says why. */
  readable: boolean;
  journal: string | null;
  editor: string | null;
  decision: string | null;
  received: string | null;
  /** The copy of the text that the round keeps, and the Word file beside it. */
  sent: { folder: string; isKept: boolean; document: string | null };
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

function every<Item>(list: unknown, read: Read<Item>): Item[] | null {
  if (!Array.isArray(list)) return null;
  const all = list.map((one) => (isObject(one) ? read(one) : null));
  return all.every((one) => one !== null) ? all : null;
}

/** Whether it is a text, or `null`, by which the engine says that there is none. */
const isSaid = (one: unknown): one is string | null => one === null || typeof one === "string";

const readRound: Read<Round> = (one) => {
  const { round, file, readable, journal, editor, decision, received_on: received } = one;
  const sent = isObject(one.sent) && readSent(one.sent);
  const reviewers = every(one.reviewers, readReviewer);
  const findings = every(one.findings, readFinding);
  if (typeof round !== "number" || !isText(file) || typeof readable !== "boolean") return null;
  if (!isSaid(journal) || !isSaid(editor) || !isSaid(decision) || !isSaid(received)) return null;
  if (!sent || !reviewers || !findings) return null;
  return {
    ...{ round, file, readable, journal, editor, decision, received },
    ...{ sent, reviewers, findings },
  };
};

const readSent: Read<Round["sent"]> = ({ folder, kept: isKept, document }) =>
  isText(folder) && typeof isKept === "boolean" && isSaid(document)
    ? { folder, isKept, document }
    : null;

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
  return { kind, name, quote, section, note, findings };
};

/** Where the person is: at this point of this round. */
export interface At {
  round: number;
  /** The point's key among those listed, and what its note calls it. */
  key: string;
  id: string;
}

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

export function listed({ reviewers }: Round): Listed[] {
  const seen = new Map<string, number>();
  return reviewers.flatMap(({ id: reviewer, points }) =>
    points.map((point) => {
      const name = JSON.stringify([reviewer, point.id]);
      const before = seen.get(name) ?? 0;
      seen.set(name, before + 1);
      return { key: `${name} ${before}`, reviewer, point };
    }),
  );
}

/** The point to begin with: the first that is not answered, or whose answer is refused. */
export const firstOpen = (all: readonly Listed[]): Listed | null =>
  all.find(({ point }) => point.state !== "answered") ?? all[0] ?? null;
