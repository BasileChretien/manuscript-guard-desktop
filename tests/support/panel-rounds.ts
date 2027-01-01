// What the engine says that the readers of a paper wrote (`review --json`), shortened and invented: a
// first round that the paper has left behind, and a second that waits for a model. So none counts yet.

import type { Finding } from "../../src/findings/findings.ts";
import type { Looked, Raised, Reading, Round, Told } from "../../src/panel/told.ts";

/** A finding as the engine writes it, which is how a document has it until it is read. */
export const found = (code: string, message: string, severity = "warn") =>
  ({
    gate: "G11",
    code,
    key: `G11|${code}|${message}`,
    severity,
    message,
    path: null,
    line: null,
    col: null,
    context: null,
    hint: null,
  }) as unknown as Finding;

const NONE: Looked = { quote: "none", places: null };
export const at = (label: string, sentence: string): Looked => ({
  quote: "found",
  places: [{ file: "main.md", label, sentence }],
});
export const looked = (quote: Looked["quote"]): Looked => ({ quote, places: null });

export const raised = (id: string, given: Partial<Raised> = {}): Raised => ({
  id,
  severity: "minor",
  finding: `The point ${id}.`,
  where: null,
  quote: null,
  ask: null,
  missing: null,
  edits: [],
  filed: NONE,
  today: NONE,
  answered: false,
  answer: null,
  findings: [],
  ...given,
});

/** What stands for the digest of a record. */
export const digest = (letter: string): string => letter.repeat(64);

export const reading = (who: string, points: Raised[], given: Partial<Reading> = {}): Reading => ({
  file: "review/round-2/statistics.yaml",
  digest: digest("a"),
  who,
  reviewed_on: "2026-12-28",
  verdict: "minor-revision",
  summary: null,
  outdated: false,
  raised: points,
  findings: [],
  ...given,
});

export const COUNTED = "We counted 412 reports of the event.";
export const MADE = "The drug makes the event more frequent.";

export const FIRST: Round = {
  round: 1,
  file: "review/panel-1.yaml",
  readable: true,
  opened_on: "2026-12-20",
  complete: true,
  outdated: true,
  superseded_by: null,
  reviewers: [
    {
      id: "statistics",
      role: null,
      asked: [{ reader: null, filed: true }],
      readings: [
        reading(
          "A colleague",
          [
            raised("s1", {
              severity: "major",
              finding: "The interval is not given.",
              quote: "The estimate was high in this group.",
              filed: at("Results", "The estimate was high in this group."),
              today: looked("not-found"),
              answered: true,
              answer: {
                resolution: "The interval is given in the Results.",
                resolved_on: "2026-12-22",
                overridden: null,
                overridden_by: null,
              },
            }),
          ],
          {
            ...{ file: "review/round-1/statistics.yaml", digest: digest("1") },
            ...{ verdict: "major-revision", reviewed_on: "2026-12-21", outdated: true },
          },
        ),
      ],
    },
  ],
  shared: { places: [] },
  findings: [],
};

export const SECOND: Round = {
  round: 2,
  file: "review/panel-2.yaml",
  readable: true,
  opened_on: "2026-12-27",
  complete: false,
  outdated: false,
  superseded_by: null,
  reviewers: [
    {
      id: "statistics",
      role: "Statistician",
      asked: [
        { reader: "mistral/large", filed: true },
        { reader: "lab/a-model", filed: false },
      ],
      readings: [
        reading(
          "mistral/large",
          [
            raised("s1", {
              finding: "Say how the reports were counted.",
              where: "Methods, the first paragraph",
              quote: COUNTED,
              filed: at("Methods", COUNTED),
              today: at("Methods", COUNTED),
              ask: "disclosure",
              edits: [{ old: "We counted", new: "Two of us counted" }],
            }),
            raised("s2", {
              severity: "major",
              finding: "The sample size has no reason.",
              quote: "The sample was large enough for the question.",
              filed: looked("not-found"),
              today: looked("not-found"),
              findings: [found("open-major-finding", "statistics s2: The sample size", "fail")],
            }),
            raised("s3", { severity: "comment", quote: "was high", filed: looked("too-short") }),
          ],
          { summary: "The count is clear.\n\nThe sample is not." },
        ),
      ],
    },
    {
      id: "adversarial",
      role: "Reviewer looking for the reason to reject",
      asked: [{ reader: "A colleague", filed: true }],
      readings: [
        reading(
          "A colleague",
          [
            raised("a1", {
              severity: "major",
              finding: "The design cannot show a cause.",
              quote: MADE,
              filed: at("Discussion", MADE),
              today: at("Discussion", MADE),
              missing: "That a report is not a case.",
              answered: true,
              answer: {
                resolution: null,
                resolved_on: null,
                overridden: "The sentence is about an earlier trial.",
                overridden_by: null,
              },
            }),
            raised("a2", {
              quote: COUNTED,
              filed: at("Methods", COUNTED),
              today: at("Methods", COUNTED),
            }),
          ],
          {
            ...{ file: "review/round-2/adversarial.yaml", digest: digest("b") },
            verdict: "reject",
            findings: [found("finding-unanchored", "round 2: words not found", "info")],
          },
        ),
      ],
    },
  ],
  shared: {
    places: [
      {
        readers: [
          { who: "mistral/large", findings: [{ reviewer: "statistics", id: "s1" }] },
          { who: "A colleague", findings: [{ reviewer: "adversarial", id: "a2" }] },
        ],
      },
    ],
  },
  findings: [
    found("reading-missing", "round 2: lab/a-model has not read as statistics"),
    found("round-one-provider", "round 2: every reading came from models of one family"),
  ],
};

export const TOLD: Told & { schema: string } = {
  schema: "manuscript-guard/review-rounds/1",
  manuscript_sha256: digest("d"),
  rounds_required: 2,
  rounds_complete: 0,
  not_printed: null,
  rounds: [FIRST, SECOND],
  comments: [],
  findings: [found("rounds-outstanding", "0 of 2 review round(s) complete", "fail")],
};
