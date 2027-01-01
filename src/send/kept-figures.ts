// What a person has seen in the figures of a paper and has not finished, kept on this computer until the
// reading is filed in the project.

import { isObject, isText, SEVERITIES, type Severity } from "../findings/findings.ts";
import { Kept } from "../panel/kept.ts";
import type { ProjectStore } from "../respond/kept-text.ts";
import { VERDICTS, type Verdict } from "./told-figures.ts";

/** What they say of one of the engine's questions. */
export interface Answer {
  /** Whether the figure does what the question asks, or `null` before they have said. */
  ok: boolean | null;
  note: string;
}

/** Something that they raise. */
export interface Found {
  /** Which it is, among those of one reading. */
  key: number;
  severity: Severity | null;
  words: string;
  where: string;
}

/** What they looked at: another picture, caption or text for blind readers is asked about again. */
export interface Shown {
  digest: string;
  legend: string | null;
  alt: string | null;
}

/** A reading of a figure that is not finished. */
export interface Begun {
  /** The figure's file, by the engine's name. */
  file: string;
  shown: Shown;
  /** Who looks. */
  who: string;
  /** By the engine's name of the question. */
  answers: Readonly<Record<string, Answer>>;
  found: readonly Found[];
  verdict: Verdict | null;
}

/** `tell` is called where something went wrong, or no longer does. */
export const keptFigures = (store: ProjectStore, tell: () => void): Kept<Begun> =>
  new Kept({ store, readOne: readBegun, wordsOf, tell });

/** All that is the person's: an answer says something without a word, too. */
function wordsOf({ file, answers, found, verdict }: Begun) {
  const named = (what: string, words: string | null) =>
    [JSON.stringify([file, what]), words ?? ""] as const;
  return [
    named("verdict", verdict),
    ...Object.entries(answers).flatMap(([id, { ok, note }]) => [
      named(`ok ${id}`, ok === null ? null : String(ok)),
      named(`note ${id}`, note),
    ]),
    ...found.flatMap(({ key, severity, words, where }) => [
      named(`severity ${key}`, severity),
      named(`words ${key}`, words),
      named(`where ${key}`, where),
    ]),
  ];
}

const isSaid = (one: unknown): one is string => typeof one === "string";
const isSaidOrNull = (one: unknown): one is string | null => one === null || isSaid(one);

function readBegun(one: unknown): Begun | null {
  if (!isObject(one) || !isObject(one.answers) || !Array.isArray(one.found)) return null;
  const { file, who } = one;
  const shown = readShown(one.shown);
  const verdict = one.verdict === null ? null : VERDICTS.find((each) => each === one.verdict);
  const found = one.found.map(readFound);
  const answers = Object.entries(one.answers).map(([id, each]) => [id, readAnswer(each)] as const);
  if (!isText(file) || !isSaid(who) || !shown || verdict === undefined) return null;
  if (!found.every((each) => each !== null)) return null;
  if (!answers.every((each): each is [string, Answer] => each[1] !== null)) return null;
  return { file, shown, who, answers: Object.fromEntries(answers), found, verdict };
}

function readShown(one: unknown): Shown | null {
  if (!isObject(one)) return null;
  const { digest, legend, alt } = one;
  return isText(digest) && isSaidOrNull(legend) && isSaidOrNull(alt)
    ? { digest, legend, alt }
    : null;
}

function readAnswer(one: unknown): Answer | null {
  if (!isObject(one)) return null;
  const { ok, note } = one;
  return (ok === null || typeof ok === "boolean") && isSaid(note) ? { ok, note } : null;
}

function readFound(one: unknown): Found | null {
  if (!isObject(one)) return null;
  const { key, words, where } = one;
  const severity = one.severity === null ? null : SEVERITIES.find((each) => each === one.severity);
  if (typeof key !== "number" || !isSaid(words) || !isSaid(where)) return null;
  return severity === undefined ? null : { key, severity, words, where };
}
