// What the engine's `respond --word --json` says of the letter it writes, for the tests of the page that
// has it made.

import { ROOT, round, said } from "./respond.ts";

export const LETTER = `${ROOT}\\build\\response-to-reviewers.docx`;

/** A letter with nothing against sending it, but for what a test says otherwise. */
export const letter = (otherwise: object = {}) => ({
  ...{ path: LETTER, written: true, why: null, draft: null },
  ...{ unknown: [], kept: [], findings: [] },
  ...otherwise,
});

export const DRAFT = letter({ draft: "Draft, not to be sent: 1 of 4 points is not answered yet." });

/** Rounds in which every point is answered. */
export const COMPLETE = { complete: true };
const ANSWERED = { reviewers: round().reviewers.slice(1) };

/** The rounds of a paper whose points are all answered, the last with the Word file that was sent. */
export const answered = (document: string | null = "revision/round-1/submitted/manuscript.docx") =>
  said(
    [
      round(1, {
        ...ANSWERED,
        sent: { folder: "revision/round-1/submitted", kept: true, document, files: [] },
      }),
    ],
    COMPLETE,
  );

/** The same, once it has written this letter. */
export const withLetter = (one: object = letter(), of: object = answered()) => ({
  ...of,
  letter: one,
});
