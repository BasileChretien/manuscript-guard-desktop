// What an author declares of the AI use no record shows, from the first field to what the engine is given.
// The engine writes the whole declaration each time, so what is declared already is sent again with the
// rest, and what is not sent again is said to go before the person says yes.

import { type AiUse, type Declaration, hasRecords, type Use } from "./told.ts";

/** A use as it is filled in. */
export interface UseTyped {
  /** Its own among the others, for as long as it is on the page. */
  id: number;
  tool: string;
  provider: string;
  purpose: string | null;
  what: string;
}

/** The declaration as it is filled in. */
export interface Draft {
  /** The author who declares. */
  by: string | null;
  /** Whether a tool was used that no record shows. Null until the person has said. */
  more: boolean | null;
  uses: readonly UseTyped[];
  reviewed: boolean;
}

/** What is declared now and would not be any more. */
export interface Gone {
  uses: readonly Use[];
  reviewed: boolean;
  unread: readonly string[];
  /** Another author, who made the declaration there is. The engine lets the next one take their place. */
  by: string | null;
}

/** What the person is asked to say yes to, and what the engine is given on that yes. */
export interface Asked {
  by: string;
  uses: readonly Use[];
  reviewed: boolean;
  gone: Gone;
  values: Readonly<Record<string, unknown>>;
}

/** The form as it begins: with what is declared, but for who says it and that the authors answer for the
 * paper. Those are a person's word, which no form gives for them. */
export function begun({ declaration, unread }: Pick<AiUse, "declaration" | "unread">): Draft {
  const uses = (declaration?.uses ?? []).map((one, id) => ({
    id,
    tool: one.tool ?? "",
    provider: one.provider ?? "",
    purpose: one.purpose,
    what: one.what ?? "",
  }));
  const isNone = declaration !== null && unread.length === 0;
  return { by: null, more: uses.length > 0 || (isNone ? false : null), uses, reviewed: false };
}

export function withAnother(draft: Draft): Draft {
  const id = Math.max(-1, ...draft.uses.map((one) => one.id)) + 1;
  const empty = { id, tool: "", provider: "", purpose: null, what: "" };
  return { ...draft, uses: [...draft.uses, empty] };
}

/** With an answer to whether there is more. What was typed stays, for a person who takes a no back. */
export function answered(draft: Draft, more: boolean): Draft {
  const now = { ...draft, more };
  return more && draft.uses.length === 0 ? withAnother(now) : now;
}

export const changed = (
  draft: Draft,
  id: number,
  change: Partial<Omit<UseTyped, "id">>,
): Draft => ({
  ...draft,
  uses: draft.uses.map((one) => (one.id === id ? { ...one, ...change } : one)),
});

/** That there was nothing is for the person to say, and not what the last button leaves. */
export function without(draft: Draft, id: number): Draft {
  const uses = draft.uses.filter((one) => one.id !== id);
  return { ...draft, uses, more: uses.length > 0 ? draft.more : null };
}

export interface MissingInUse {
  tool: boolean;
  purpose: boolean;
  what: boolean;
}

export interface Missing {
  by: boolean;
  more: boolean;
  /** Of each use, by its id. */
  uses: ReadonlyMap<number, MissingInUse>;
}

export function missingOf(draft: Draft, { authors, purposes }: AiUse): Missing {
  const known = (purpose: string | null) => purposes.some((one) => one.purpose === purpose);
  const uses = givenIn(draft).map((one): [number, MissingInUse] => [
    one.id,
    { tool: onOneLine(one.tool) === "", purpose: !known(one.purpose), what: !onOneLine(one.what) },
  ]);
  return {
    by: draft.by === null || !authors.includes(draft.by),
    more: draft.more === null,
    uses: new Map(uses),
  };
}

const isWhole = ({ by, more, uses }: Missing): boolean =>
  !by && !more && [...uses.values()].every((one) => !one.tool && !one.purpose && !one.what);

/** Whether there is a tool of whose work the authors can say that they reviewed it. */
export const hasTools = (draft: Draft, told: AiUse): boolean =>
  draft.more === true || hasRecords(told);

/** What a yes would declare, or null while something of it is missing. */
export function askedOf(draft: Draft, told: AiUse): Asked | null {
  const { by } = draft;
  if (by === null || !isWhole(missingOf(draft, told))) return null;
  const uses = givenIn(draft).map(({ id: _, ...use }) => plain(use));
  const reviewed = draft.reviewed && hasTools(draft, told);
  const kept = new Set(uses.map(saidOf));
  const { declaration, unread } = told;
  const gone = {
    uses: (declaration?.uses ?? []).filter((one) => !kept.has(saidOf(one))),
    reviewed: declaration?.reviewed === true && !reviewed,
    unread,
    by: declaration && declaration.declared_by !== by ? declaration.declared_by : null,
  };
  const lists = {
    tool: uses.map((one) => one.tool),
    provider: uses.map((one) => one.provider),
    purpose: uses.map((one) => one.purpose),
    what: uses.map((one) => one.what),
  };
  const values = {
    ...{ subject: "ai-use", as_: by },
    ...(uses.length > 0 ? lists : { none: true }),
    ...(reviewed && { reviewed }),
    ...((gone.uses.length > 0 || gone.reviewed || unread.length > 0) && { replace: true }),
    agreed: told.fingerprint,
  };
  return { by, uses, reviewed, gone, values };
}

/** Whether this is what was asked for. */
export function holds(now: Declaration | null, { by, uses, reviewed }: Asked): boolean {
  if (now?.declared_by !== by || now.reviewed !== reviewed) return false;
  return JSON.stringify(now.uses.map(saidOf)) === JSON.stringify(uses.map(saidOf));
}

const givenIn = ({ more, uses }: Draft) => (more === true ? uses : []);

/** As the engine writes what a person typed. */
const onOneLine = (text: string | null) => (text ?? "").trim().split(/\s+/).join(" ");

const plain = ({ tool, provider, purpose, what }: Use) => ({
  tool: onOneLine(tool),
  provider: onOneLine(provider),
  purpose: purpose ?? "",
  what: onOneLine(what),
});

/** A use as it is compared with another. */
const saidOf = (use: Use): string => JSON.stringify(Object.values(plain(use)));
