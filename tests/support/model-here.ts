// What the engine says of a reading of somebody else's paper by a model on this computer, by its schemas
// `confidential-read` and `confidential-reading`. The paper and the words are invented.

import type { Reading, Told } from "../../src/audit/model-said.ts";
import { FOLDER } from "./audit-page.tsx";

export const READS = "reads-here:latest";
const LETTER = { path: "version-1/theirs.docx", sha256: "b".repeat(64) };

export const told = (more: Partial<Told> = {}): Told => ({
  ...({ schema: "manuscript-guard/confidential-read/1" } as object),
  ...{ folder: FOLDER, version: 1, newest: 1, files: [LETTER], not_read: [], notes: [] },
  ...{ words: 4210, to_a_model: 0, ollama: "0.40.0", silent: null, models: [], model: null },
  ...{ fingerprint: null, reading: null, kept: null, draft: null, failed: null },
  ...more,
});

/** The models of an Ollama that has one of each kind. */
export const MODELS = told({
  models: [
    { name: READS, why: null, said: null },
    { name: "another:8b", why: null, said: null },
    { name: "far:cloud", why: "passed-on", said: "Ollama passes it on to ollama.com" },
    { name: "no-words:1b", why: "no-text", said: "it writes no text" },
  ],
});

/** What would be read, once a model is named. */
export const shownTo = (name = READS, more: Partial<Told> = {}): Told =>
  told({
    model: { name, digest: "a".repeat(64), holds: 65_536 },
    fingerprint: "0123456789abcdef",
    ...more,
  });

export const reading = (more: Partial<Reading> = {}): Reading => ({
  ...({ schema: "manuscript-guard/confidential-reading/1" } as object),
  ...{ day: "2027-01-02", model: { name: READS, digest: "a".repeat(64) }, ollama: "0.40.0" },
  version: 1,
  ...{ files: [LETTER], not_read: [], notes: ["No figure is read."], words: 4210, to_a_model: 0 },
  ...{ summary: "The treatment prevents falls.", summary_apart: null },
  points: [
    {
      ...{ severity: "major", point: "No group got nothing.", quote: "45 of 120 people fell" },
      ...{ file: LETTER.path, section: "Results" },
    },
    {
      ...{ severity: "minor", point: "Who counted?", quote: "falls were counted at each visit" },
      ...{ file: LETTER.path, section: "Results" },
    },
    {
      ...{ severity: "major", point: "It says too much.", quote: "prevents falls in everyone" },
      ...{ file: LETTER.path, section: null },
    },
  ],
  apart: [
    {
      ...{ severity: "major", point: "It is a trial of mice.", quote: "forty mice were bought" },
      why: "not-in-paper",
    },
  ],
  ...more,
});

/** Where the person has the start of their report written. */
export const REPORT = `${FOLDER}/theirs - from a model.docx`;

/** That it was written there, from a reading that is kept. */
export const drafted = (more: Partial<Told> = {}): Told =>
  told({ reading: reading(), kept: "readings/1.json", draft: REPORT, ...more });

/** A reading that came, and is kept. */
export const came = (more: Partial<Reading> = {}, about: Partial<Told> = {}): Told =>
  shownTo(READS, { reading: reading(more), kept: "readings/1.json", ...about });
