// What a journal asks of a paper, as the engine's `journal --json` says it (its journal-rules.schema.json,
// to which `tests/contract` holds what is read here): the journal, the pages of its instructions, and each
// rule with what is known of it, its words, where they stand, and who said what of it.

import { every, type Read } from "../build/told.ts";
import type { Outcome } from "../engine/client.ts";
import { isNumber, isObject, isText } from "../findings/findings.ts";

/** What is known of a rule that a person is asked about. */
export const STATES = ["confirmed", "unconfirmed", "proposed", "none", "open"] as const;
export type State = (typeof STATES)[number];

/** A place on a page where the words stand, with the page's text around them. */
export interface Place {
  page: string;
  line: number;
  before: string;
  words: string;
  after: string;
}

/** What a named person said of a rule. */
export interface Word {
  says: "confirmed" | "none";
  by: string;
  on: string;
  /** False once what they said it of was changed. */
  stands: boolean;
  /** The block they said it of as a whole. */
  of: string | null;
}

export interface Rule {
  /** Its name to the engine. */
  rule: string;
  /** `null` for one that the profile states and that nobody is asked about. */
  state: State | null;
  /** What the profile says, as it writes it. `null` where it does not state the rule. */
  value: unknown;
  /** Stands for its value and its words. */
  sha256: string | null;
  quote: string | null;
  /** The first five. `times` counts them all. */
  places: readonly Place[];
  times: number;
  person: Word | null;
  /** How many different values models propose for it. */
  proposals: number;
}

/** A rule that no check reads. */
export type ByHand = Pick<Rule, "quote" | "places" | "times"> & { rule: string };

export interface Page {
  path: string;
  kind: "instructions" | "further" | "own";
  url: string | null;
  readOn: string | null;
  /** `null` where its text is not stored in this copy of the project. */
  sha256: string | null;
  /** Whether its text is what the profile was filled from. `null` where it is not stored. */
  isAsRecorded: boolean | null;
}

export interface Profile {
  slug: string;
  path: string;
  /** Why its rules cannot be read, where they cannot. */
  whyUnread: string | null;
  name: string | null;
  articleType: string | null;
  url: string | null;
  readOn: string | null;
}

export interface Journal {
  /** The journal that `paper.yaml` names. */
  target: string | null;
  /** `null` where the project holds no rules of it. */
  profile: Profile | null;
  pages: readonly Page[];
  rules: readonly Rule[];
  byHand: readonly ByHand[];
  /** How many rules of that kind models propose. */
  proposedByHand: number;
  /** Why the engine did not do what it was asked. */
  error: { code: string; says: string } | null;
}

/** What the engine said, or `null` where any of it cannot be read: what is left out would be a rule that
 * the paper is held to and the person was not told of. */
export function journalOf(outcome: Outcome): Journal | null {
  return outcome.kind === "done" && outcome.exit <= 2 ? readJournal(outcome.json) : null;
}

export function readJournal(json: unknown): Journal | null {
  if (!isObject(json)) return null;
  const { target_journal: target, ok } = json;
  const profile = json.profile === null ? null : readProfile(json.profile);
  const pages = every(json.pages, readPage);
  const rules = every(json.rules, readRule);
  const byHand = every(json.manual, readByHand);
  const error = json.error === null ? null : readError(json.error);
  const { proposed_manual: proposed } = json;
  if (profile === undefined || error === undefined || !isMaybe(target)) return null;
  if (!pages || !rules || !byHand || !Array.isArray(proposed)) return null;
  if (ok !== (error === null)) return null;
  return { ...{ target, profile, pages, rules, byHand, error }, proposedByHand: proposed.length };
}

const isMaybe = (one: unknown): one is string | null => one === null || isText(one);
const isWritten = (one: unknown): one is string => typeof one === "string";

/** `undefined` where it cannot be read. */
function readProfile(one: unknown): Profile | undefined {
  if (!isObject(one) || !isText(one.slug) || !isText(one.path)) return undefined;
  const { slug, path, why_unread: whyUnread, name, article_type: articleType } = one;
  const { source_url: url, retrieved_on: readOn } = one;
  if (!isMaybe(whyUnread) || !isMaybe(name) || !isMaybe(articleType)) return undefined;
  if (!isMaybe(url) || !isMaybe(readOn)) return undefined;
  return { slug, path, whyUnread, name, articleType, url, readOn };
}

/** `undefined` where it cannot be read. */
const readError = (one: unknown): { code: string; says: string } | undefined =>
  isObject(one) && isText(one.code) && isText(one.says)
    ? { code: one.code, says: one.says }
    : undefined;

const readPage: Read<Page> = (one) => {
  const { path, source_url: url, retrieved_on: readOn, sha256, as_recorded: isAsRecorded } = one;
  const kind = (["instructions", "further", "own"] as const).find((each) => each === one.kind);
  if (!isText(path) || !kind || !isMaybe(url) || !isMaybe(readOn) || !isMaybe(sha256)) return null;
  if (isAsRecorded !== null && typeof isAsRecorded !== "boolean") return null;
  return { path, kind, url, readOn, sha256, isAsRecorded };
};

const readPlace: Read<Place> = ({ page, line, before, words, after }) =>
  isText(page) && isNumber(line) && isWritten(before) && isText(words) && isWritten(after)
    ? { page, line, before, words, after }
    : null;

const readByHand: Read<ByHand> = ({ rule, quote, places: all, times }) => {
  const places = every(all, readPlace);
  return isText(rule) && isMaybe(quote) && places && isNumber(times)
    ? { rule, quote, places, times }
    : null;
};

const readRule: Read<Rule> = (one) => {
  const words = readByHand(one);
  const { asked, value, sha256, proposals } = one;
  const state = STATES.find((each) => each === one.state) ?? null;
  const person = one.person === null ? null : readWord(one.person);
  if (!words || person === undefined || value === undefined || !isMaybe(sha256)) return null;
  // One that somebody is asked about in a way the app does not know is no rule that nobody is asked about.
  if (typeof asked !== "boolean" || asked !== (state !== null)) return null;
  if (!Array.isArray(proposals)) return null;
  return { ...words, state, value, sha256, person, proposals: proposals.length };
};

/** `undefined` where it cannot be read. */
function readWord(one: unknown): Word | undefined {
  if (!isObject(one) || !isText(one.by) || !isText(one.on) || !isMaybe(one.of)) return undefined;
  const { says, by, on, stands, of } = one;
  if ((says !== "confirmed" && says !== "none") || typeof stands !== "boolean") return undefined;
  return { says, by, on, stands, of };
}
