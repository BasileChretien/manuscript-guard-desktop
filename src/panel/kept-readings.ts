// What a person has read of the paper and not finished, kept until the reading is filed in the project.

import { isObject, isText } from "../findings/findings.ts";
import type { ProjectStore } from "../respond/kept-text.ts";
import { Kept } from "./kept.ts";
import type { About } from "./paper-to-read.ts";
import { SEVERITIES, type Severity, VERDICTS, type Verdict } from "./told.ts";

/** Something they found. */
export interface Finding {
  /** Which it is, among those of one reading. */
  key: number;
  severity: Severity | null;
  words: string;
  /** The words of the paper it is about, or `null` where it is about none. */
  about: About | null;
}

/** A reading that is not finished. */
export interface Begun {
  round: number;
  /** The reviewer they read as, by the engine's name, with what the person is shown of them. */
  reviewer: string;
  role: string | null;
  remit: string;
  /** Who reads. */
  who: string;
  /** Of the paper that they read, or `null` where they were shown none yet. */
  digest: string | null;
  found: readonly Finding[];
  verdict: Verdict | null;
  summary: string;
}

/** `tell` is called where something went wrong, or no longer does. */
export const keptReadings = (store: ProjectStore, tell: () => void): Kept<Begun> =>
  new Kept({ store, readOne: readBegun, wordsOf, tell });

/** All that is the person's: how serious a point is says something too. */
function wordsOf({ round, reviewer, found, verdict, summary }: Begun) {
  const named = (what: string | number, words: string | null) =>
    [JSON.stringify([round, reviewer, what]), words ?? ""] as const;
  return [
    named("verdict", verdict),
    named("summary", summary),
    ...found.flatMap(({ key, severity, words }) => [
      named(`severity ${key}`, severity),
      named(`words ${key}`, words),
    ]),
  ];
}

const isSaid = (one: unknown): one is string => typeof one === "string";
const isCount = (one: unknown): one is number => Number.isSafeInteger(one);
const isSaidOrNull = (one: unknown): one is string | null => one === null || isSaid(one);

function readBegun(one: unknown): Begun | null {
  if (!isObject(one) || !Array.isArray(one.found)) return null;
  const { round, reviewer, role, remit, who, digest, summary } = one;
  const verdict = one.verdict === null ? null : VERDICTS.find((each) => each === one.verdict);
  const found = one.found.map(readFound);
  if (!isCount(round) || !isText(reviewer) || !isSaidOrNull(role) || !isSaid(remit)) return null;
  if (!isSaid(who) || !isSaidOrNull(digest) || !isSaid(summary) || verdict === undefined)
    return null;
  if (!found.every((each) => each !== null)) return null;
  return { round, reviewer, role, remit, who, digest, found, verdict, summary };
}

function readFound(one: unknown): Finding | null {
  if (!isObject(one)) return null;
  const { key, words } = one;
  const severity = one.severity === null ? null : SEVERITIES.find((each) => each === one.severity);
  const about = one.about === null ? null : readAbout(one.about);
  if (!isCount(key) || !isSaid(words) || severity === undefined || about === undefined) return null;
  return { key, severity, words, about };
}

/** `undefined` where it cannot be read. */
function readAbout(one: unknown): About | undefined {
  if (!isObject(one)) return undefined;
  const { file, from, source, quote } = one;
  if (!isText(file) || !isCount(from) || !isText(source) || !isText(quote)) return undefined;
  return { file, from, source, quote };
}
