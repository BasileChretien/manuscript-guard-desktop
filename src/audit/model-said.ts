// What the engine says of one reading of somebody else's paper by a model on this computer, by its own
// schemas `confidential-read` and `confidential-reading`. It has held what the model said to the paper's
// own words: the points whose words are in the paper, and apart from them those that are not for use.

import type { Outcome } from "../engine/client.ts";
import { documentOf } from "../engine/providers.ts";

/** A model of this computer's Ollama. */
export interface Listed {
  name: string;
  /** Why it cannot be used, or `null` where it can: it runs here, and writes text. */
  why: "passed-on" | "no-text" | "not-said" | null;
  /** The same in the engine's words. */
  said: string | null;
}

interface Made {
  /** As the model gave it. */
  severity: "major" | "minor";
  /** The words of the paper it is about. */
  quote: string;
  point: string;
}

export interface Point extends Made {
  /** The file the words stand in, as a path from the folder. */
  file: string;
  /** The title of the section they stand in, or `null` where they stand in none. */
  section: string | null;
}

/** One that is not for use. */
export interface Apart extends Made {
  why: (typeof WHYS)[number];
}
/** Why one is not, as far as the app has words for it. */
export const WHYS = ["not-in-paper", "too-short", "verdict"] as const;

/** What a model said of the paper, as it is kept in the folder. */
export interface Reading {
  /** The day, as 2027-01-02. */
  day: string;
  model: { name: string; digest: string };
  /** The version of Ollama that ran it. */
  ollama: string;
  /** The version it read, from 1, or `null` where the files are of none or of several. */
  version: number | null;
  files: { path: string; sha256: string }[];
  /** Files of that version that it did not read. */
  not_read: string[];
  /** What else it did not read, each in a sentence of the engine's. */
  notes: string[];
  words: number;
  /** How many places in the paper tell a model what to do. */
  to_a_model: number;
  /** What the paper claims, as the model says it. */
  summary: string;
  /** `verdict` where that says what should become of the paper, and is not for use. */
  summary_apart: "verdict" | null;
  /** In the order of the paper. */
  points: Point[];
  apart: Apart[];
}

/** What would be read and by what, or how it went. */
export interface Told extends Pick<Reading, "files" | "not_read" | "notes" | "words"> {
  folder: string;
  version: number | null;
  newest: number | null;
  to_a_model: number;
  ollama: string | null;
  /** Why none of its models can be used, or `null`. */
  silent: string | null;
  /** Those that can be used first. */
  models: Listed[];
  /** The one that was named. `holds` is how many tokens it takes at most, its answer among them. */
  model: { name: string; digest: string; holds: number } | null;
  /** Stands for the folder, the files and the model as they are: the engine has nothing else read on
   * the person's yes. */
  fingerprint: string | null;
  reading: Reading | null;
  /** The file that is kept in, from the folder. */
  kept: string | null;
  draft: string | null;
  /** Why there is no reading, or why it is not kept. */
  failed: { why: string; said: string } | null;
}

/** It ends with 1 where there is no reading, or it is not kept. */
export const toldOf = (outcome: Outcome) =>
  documentOf<Told>(outcome, "manuscript-guard/confidential-read/1", [0, 1]);

/** Points that stand in one section of one file. */
export interface Place {
  file: string;
  section: string | null;
  points: readonly Numbered<Point>[];
}
/** A model can say the same twice. */
export type Numbered<One> = One & { at: number };
export const numbered = <One extends object>(all: readonly One[]): Numbered<One>[] =>
  all.map((one, at) => ({ ...one, at }));

/** The points by where they stand, in the engine's order, which is the paper's. */
export function placesOf(points: readonly Point[]): Place[] {
  const all = numbered(points);
  const first = all.filter(({ file, section, at }) => {
    const before = all[at - 1];
    return before?.file !== file || before.section !== section;
  });
  return first.map(({ file, section, at }, place) => ({
    ...{ file, section },
    points: all.slice(at, first[place + 1]?.at),
  }));
}
