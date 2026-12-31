// Changes that the assistant proposes, as the engine gives them (its `assistant-proposal.schema.json`),
// with invented words. They go in the text of `tests/support/writing.ts`.

import type { TurnEvent } from "../../src/engine/assistant.ts";
import { answers } from "./assistant.ts";
import { MAIN } from "./writing.ts";

export const DIGEST = "d".repeat(64);

/** A change with one difference: "counted" becomes "counted twice". */
export const PROPOSAL = {
  proposal: "0123456789abcdef",
  file: MAIN,
  section: "Methods",
  digest: DIGEST,
  passage: "We counted.",
  words: "We counted twice.",
  parts: [
    { was: "We counted", now: "We counted" },
    { was: "", now: " twice" },
    { was: ".", now: "." },
  ],
  why: "It says how often.",
  purpose: "editing",
  report: { ok: true, counts: {}, findings: [] as object[] },
};

/** One with two, each of which can be taken without the other. */
export const TWO = {
  ...PROPOSAL,
  proposal: "fedcba9876543210",
  words: "They counted twice.",
  parts: [
    { was: "We", now: "They" },
    { was: " counted", now: " counted" },
    { was: "", now: " twice" },
    { was: ".", now: "." },
  ],
};

export const WARNING = {
  gate: "REWORDED",
  code: "verbatim-lost",
  severity: "warn",
  message: "The name I21 is not in the new words.",
  path: null,
  line: null,
  context: null,
  hint: "Look whether it is another name.",
  key: "REWORDED:1",
};
export const warned = { ...PROPOSAL, report: { ok: true, counts: {}, findings: [WARNING] } };

/** What `assistant/unfinished` answers of a paper in which nothing was left. */
export const NOTHING = { settled: 0, offered: [], asks: [], unread: [] };
export const ASK = {
  change: "2026-12-29-1/c1",
  file: MAIN,
  section: "Methods",
  accepted_on: "2026-12-29",
  passage: "We counted.",
  words: "We counted twice.",
};

/** The tool's answer, with this change in it. */
export const proposes = (
  proposal: Extract<TurnEvent, { event: "tool-answered" }>["proposal"] | object,
  call = "1",
): TurnEvent =>
  ({
    ...answers(call, { tool: "propose_edit", text: "The person is shown this change." }),
    proposal,
  }) as TurnEvent;
