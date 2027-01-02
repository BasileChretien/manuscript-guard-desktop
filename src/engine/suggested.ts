// The wordings that a round of the review panel asks for, each with where its words stand in the text as it
// is saved (the engine's docs/serve.md, "The wordings a round asks for"). One that can be put in the text
// comes as a change, which the person answers as they answer one of the assistant's (`proposed.ts`). This
// is the one place that knows the request.

import { isObject } from "../findings/findings.ts";
import type { Got } from "./assistant.ts";
import type { EngineClient } from "./client.ts";
import { type Proposal, readProposal } from "./proposed.ts";

export const OFFERING = "review/suggestions";
const SCHEMA = "manuscript-guard/review-suggestions/1";

/** What the text has of one: the words it changes, where the new ones can go; the new ones already; or
 * neither, and then the engine says why. */
export const STATES = ["stands", "reads-so", "no-place"] as const;
export type State = (typeof STATES)[number];

/** A place in the text, from the project's own folder. */
export interface Spot {
  file: string;
  line: number;
  /** The heading it stands under, or null before the first. */
  section: string | null;
}

export interface Wording {
  /** The record of the reading that asks for it, which of its points that is, and which of that point's
   * wordings this is, each from 1. */
  record: string;
  point: number;
  edit: number;
  old: string;
  new: string;
  state: State;
  spots: readonly Spot[];
  /** Why it has no place, in the engine's words. */
  why: string | null;
  /** Whether its point has an answer. */
  answered: boolean;
  /** What would be written, or null where nothing can be from here. */
  change: Proposal | null;
}

/** Why the wordings of a reading are not there: nobody sealed it, it is not as it was sealed, or the checks
 * do not take it for a reading. */
export const UNREAD = ["not-sealed", "altered", "refused"] as const;
export interface LeftOut {
  record: string;
  why: (typeof UNREAD)[number];
}

export interface Offered {
  wordings: readonly Wording[];
  leftOut: readonly LeftOut[];
}

/** Asks for the wordings of this round, each that can be put in held for the person's answer. Those that
 * were held for the paper before are held no more, of whichever round they were. */
export async function offered(
  engine: Pick<EngineClient, "talk">,
  folder: string,
  round: number,
): Promise<Got<Offered>> {
  const answer = await engine.talk(OFFERING, { folder, round });
  if (answer.kind !== "given") return answer;
  const value = offeredOf(answer.value);
  return value === null ? { kind: "unreadable" } : { kind: "given", value };
}

/** All of it, or `null` where any cannot be read: one that is not shown would be one nobody answers. */
function offeredOf(value: unknown): Offered | null {
  const { suggestions, proposals } = fieldsOf(value);
  const { schema, suggestions: listed, left_out } = fieldsOf(suggestions);
  if (schema !== SCHEMA || !Array.isArray(listed) || !Array.isArray(left_out)) return null;
  if (!Array.isArray(proposals)) return null;
  const changes = new Map<unknown, Proposal | null>(
    proposals.map(fieldsOf).map((one) => [one.suggestion, readProposal(one.change)]),
  );
  const wordings = listed.map((one, at) => wordingOf(one, changes.get(at + 1) ?? null));
  const leftOut = left_out.map(leftOutOf);
  const isKnown = [...changes.keys()].every(
    (one) => typeof one === "number" && wordings[one - 1] !== undefined,
  );
  const isWhole = [...changes.values(), ...wordings, ...leftOut].every((one) => one !== null);
  return isKnown && isWhole ? ({ wordings, leftOut } as Offered) : null;
}

function wordingOf(value: unknown, change: Proposal | null): Wording | null {
  const { file: record, place: point, edit, old, new: now, answered, ...more } = fieldsOf(value);
  const state = STATES.find((one) => one === more.state);
  const spots = Array.isArray(more.places) ? more.places.map(spotOf) : [null];
  const { says = null } = fieldsOf(more.why);
  if (!isText(record) || !isCount(point) || !isCount(edit) || !isText(old) || !isText(now)) {
    return null;
  }
  if (!state || spots.includes(null) || !isTextOrNull(says)) return null;
  if (typeof answered !== "boolean") return null;
  // It says why there is no place, and the person is not left without that.
  if ((state === "no-place") !== (says !== null)) return null;
  const its = { record, point, edit, old, new: now, state, answered, change };
  return { ...its, spots: spots as Spot[], why: says };
}

function spotOf(value: unknown): Spot | null {
  const { file, line, section } = fieldsOf(value);
  return isText(file) && isCount(line) && isTextOrNull(section) ? { file, line, section } : null;
}

function leftOutOf(value: unknown): LeftOut | null {
  const { file: record, why: given } = fieldsOf(value);
  const why = UNREAD.find((one) => one === given);
  return isText(record) && why ? { record, why } : null;
}

type Fields = Partial<Record<string, unknown>>;

const fieldsOf = (value: unknown): Fields => (isObject(value) ? value : {});
const isText = (one: unknown): one is string => typeof one === "string";
const isTextOrNull = (one: unknown): one is string | null => one === null || isText(one);
const isCount = (one: unknown): one is number => Number.isInteger(one) && (one as number) >= 1;
