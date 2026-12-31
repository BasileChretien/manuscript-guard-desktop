// A change that the assistant proposes to the paper's text, and what the person answers to it (the
// engine's docs/serve.md, "A change the assistant proposes"). The engine writes one, and only on
// `assistant/accept`, which is for the person's own yes. This is the one place that knows these requests.

import { isObject, type Report, readReport } from "../findings/findings.ts";
import type { Got } from "./assistant.ts";
import type { EngineClient, Talked } from "./client.ts";
import type { ReadText } from "./texts.ts";

export const PROPOSING = {
  accept: "assistant/accept",
  refuse: "assistant/refuse",
  unfinished: "assistant/unfinished",
  settle: "assistant/settle",
} as const;

/** What a change is for, which says what it may do to the numbers, and what its record says. */
export const PURPOSES = ["editing", "drafting", "translation"] as const;
export type Purpose = (typeof PURPOSES)[number];

/** A stretch of a change: what stands there, and what would. They are the same where nothing changes. */
export interface Part {
  was: string;
  now: string;
}

export interface Proposal {
  id: string;
  file: string;
  /** The heading it stands under, or null before the first. */
  section: string | null;
  passage: string;
  words: string;
  /** Joined, each side of them is the passage and the words. */
  parts: readonly Part[];
  /** The model's reason, or null for one that is offered again. */
  why: string | null;
  purpose: Purpose;
  /** What it changes besides the wording. */
  report: Report;
}

/** How a change was taken, as the engine works it out. */
export const HOWS = ["as proposed", "in part", "changed"] as const;
export type How = (typeof HOWS)[number];

/** Why something was not done. */
export type NotDone = Exclude<Got<unknown>, { kind: "given" }>;

export type Accepted =
  /** It is in the file, which has this text now. */
  | ({ kind: "taken"; how: How } & ReadText)
  /** The file is no longer the one that was read, as for a save. `digest` is null where it is gone. */
  | { kind: "changed"; digest: string | null }
  /** A rule stops it, or it is no longer there to be answered: `why` is the engine's word for that. */
  | { kind: "not-taken"; said: string; why: string; report: Report | null }
  | NotDone;

/** A change of which nobody can tell whether it is in the text: the engine stopped as it was written, and
 * the file was changed since. */
export interface Ask {
  change: string;
  file: string;
  section: string | null;
  /** The day the person accepted it. */
  on: string;
  passage: string;
  words: string;
}

export interface Unfinished {
  /** Not written before the engine stopped, and proposed again. */
  offered: readonly Proposal[];
  asks: readonly Ask[];
  /** The files of those that could not be looked at. */
  unread: readonly string[];
}

const CHANGED = -32003;
const NOT_TAKEN = -32005;
const GONE = "gone";

export class Proposing {
  readonly #engine: Pick<EngineClient, "talk">;

  constructor(engine: Pick<EngineClient, "talk">) {
    this.#engine = engine;
  }

  /** Has the change written in this text, which is the one on the screen, and saved. `words` is the whole
   * passage as it is to read, or null for the change as it was proposed. */
  async accept(
    proposal: string,
    { text, digest }: ReadText,
    words: string | null,
    purpose: Purpose | null,
  ): Promise<Accepted> {
    const params = { proposal, text, digest, words, purpose };
    const answer = await this.#engine.talk(PROPOSING.accept, params);
    if (answer.kind === "refused") return refusalOf(answer);
    if (answer.kind !== "given") return answer;
    return takenOf(answer.value) ?? { kind: "unreadable" };
  }

  /** Leaves a change out. It gives null once that is done. */
  async refuse(proposal: string): Promise<NotDone | null> {
    return undoneOf(await this.#engine.talk(PROPOSING.refuse, { proposal }));
  }

  /** Has the engine put right what it was writing in this paper when it last stopped, and say what is
   * left for the person. */
  async unfinished(folder: string): Promise<Got<Unfinished>> {
    const answer = await this.#engine.talk(PROPOSING.unfinished, { folder });
    if (answer.kind !== "given") return answer;
    const value = unfinishedOf(answer.value);
    return value === null ? { kind: "unreadable" } : { kind: "given", value };
  }

  /** The person's word on one of `asks`. */
  async settle(folder: string, change: string, is_in: boolean): Promise<NotDone | null> {
    return undoneOf(await this.#engine.talk(PROPOSING.settle, { folder, change, is_in }));
  }
}

/** Whether the change is no longer there to be answered. */
export function isGone(got: Accepted): boolean {
  if (got.kind === "not-taken") return got.why === GONE;
  return got.kind === "refused" && got.code === NOT_TAKEN && fieldsOf(got.data).why === GONE;
}

const undoneOf = (answer: Talked): NotDone | null => (answer.kind === "given" ? null : answer);

function refusalOf(answer: Extract<Talked, { kind: "refused" }>): Accepted {
  const { digest, why, report } = fieldsOf(answer.data);
  if (answer.code === CHANGED) {
    const isRead = digest === null || isText(digest);
    return isRead ? { kind: "changed", digest } : { kind: "unreadable" };
  }
  if (answer.code !== NOT_TAKEN) return answer;
  const named = isText(why) ? why : "";
  return { kind: "not-taken", said: answer.said, why: named, report: readReport(report) };
}

function takenOf(value: unknown): Accepted | null {
  const { text, digest, taken } = fieldsOf(value);
  const how = HOWS.find((one) => one === taken);
  return isText(text) && isText(digest) && how ? { kind: "taken", text, digest, how } : null;
}

/** The change, or `null` where any of it cannot be read: the person would say yes to what they do not
 * see. */
export function readProposal(value: unknown): Proposal | null {
  const { proposal: id, file, section, passage, words, why, ...more } = fieldsOf(value);
  const purpose = PURPOSES.find((one) => one === more.purpose);
  const report = readReport(more.report);
  const parts = Array.isArray(more.parts) ? more.parts.map(fieldsOf) : [];
  if (!isText(id) || !isText(file) || !isText(passage) || !isText(words)) return null;
  if (!isTextOrNull(section) || !isTextOrNull(why) || !purpose || !report) return null;
  if (!parts.every(isPart)) return null;
  if (joined(parts, "was") !== passage || joined(parts, "now") !== words) return null;
  return { id, file, section, passage, words, parts, why, purpose, report };
}

const joined = (parts: readonly Part[], side: keyof Part): string =>
  parts.map((one) => one[side]).join("");

function unfinishedOf(value: unknown): Unfinished | null {
  const { offered, asks, unread } = fieldsOf(value);
  if (!Array.isArray(offered) || !Array.isArray(asks) || !Array.isArray(unread)) return null;
  const read = { offered: offered.map(readProposal), asks: asks.map(askOf) };
  const isRead = [...read.offered, ...read.asks].every((one) => one !== null);
  return isRead && unread.every(isText) ? ({ ...read, unread } as Unfinished) : null;
}

function askOf(value: unknown): Ask | null {
  const { change, file, section, accepted_on: on, passage, words } = fieldsOf(value);
  if (!isText(change) || !isText(file) || !isTextOrNull(section) || !isText(on)) return null;
  return isText(passage) && isText(words) ? { change, file, section, on, passage, words } : null;
}

type Fields = Partial<Record<string, unknown>>;

const fieldsOf = (value: unknown): Fields => (isObject(value) ? value : {});
const isPart = (one: Fields): one is Fields & Part => isText(one.was) && isText(one.now);
const isText = (one: unknown): one is string => typeof one === "string";
const isTextOrNull = (one: unknown): one is string | null => one === null || isText(one);
