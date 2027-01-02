// Who reads a round, as the engine says it: two reviewers, one of whom a person has read as.

import type { PanelOfRound, Reviewer } from "../../src/panel/who.ts";
import { digest } from "./panel-rounds.ts";

export const STATISTICS: Reviewer = {
  ...{ id: "statistics", role: "Statistician", remit: "Whether the numbers follow." },
  ...{ why: "They carry the claim.", read: true },
  asked: [
    { reader: "Li Wei", read: true },
    { reader: "lab/a-model", read: false },
  ],
};
export const OUTSIDER: Reviewer = {
  ...{ id: "reviewer-2", role: "門外漢", remit: "What is not explained.", why: null, read: false },
  asked: [{ reader: null, read: false }],
};

export const PANEL = {
  schema: "manuscript-guard/review-panel/1",
  ...{ round: 2, design: false, file: "review/panel-2.yaml", digest: digest("a") },
  ...{ changed: null, from: "file", before: null, starts: [], opened_on: "2027-01-01" },
  ...{ blinded: true, rationale: null },
  reviewers: [STATISTICS, OUTSIDER],
} satisfies PanelOfRound & Record<string, unknown>;

/** The same round before anything is written of it. */
export const UNWRITTEN = {
  ...PANEL,
  ...{ digest: null, from: "before", before: 1, starts: ["starter", "before"], opened_on: null },
  reviewers: [{ ...STATISTICS, asked: [{ reader: "Li Wei", read: false }], read: false }, OUTSIDER],
} satisfies PanelOfRound & Record<string, unknown>;
export const STARTER = {
  ...UNWRITTEN,
  from: "starter",
  before: null,
  reviewers: [OUTSIDER],
} as const;
