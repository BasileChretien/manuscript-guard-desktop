// What the engine says of a journal's rules, in the shape of its schema `journal-rules` at 0.2.584. The
// contract test holds the shape to the engine itself.

import type { Command } from "../../src/engine/capabilities.ts";
import type { Outcome } from "../../src/engine/client.ts";
import { KNOWN } from "../../src/journal/command.ts";
import { done } from "./ai-use.ts";
import { command } from "./shell.ts";

export const PAGE = "profiles/journals/sources/a-journal.txt";
export const PRINT = "a".repeat(64);
const DAY = "2027-01-02";

export const JOURNAL_COMMAND: Command = (() => {
  const plain = command("journal", "what a journal asks for, and who confirmed it");
  const taken = Object.values(KNOWN).filter((one) => one !== "json");
  return {
    ...plain,
    arguments: {
      ...plain.arguments,
      required: [],
      properties: {
        ...plain.arguments.properties,
        ...Object.fromEntries(
          taken.map((one) => [one, { type: "string", "x-argv": { option: `--${one}` } }]),
        ),
      },
    },
  };
})();

/** Where the words are on the page. */
export const place = (words: string, line = 9) => ({
  ...{ page: PAGE, line, last_line: line, words },
  before: "Original research\n\n",
  after: "\n\nCite no more than 50 references.",
});

/** A rule that nobody looked for. */
export const open = (rule: string, more: object = {}) => ({
  ...{ rule, asked: true, state: "open", value: null, sha256: null, quote: null },
  ...{ places: [], times: 0, person: null, proposals: [] },
  ...more,
});
/** A rule that the project has and nobody confirmed. */
export const stated = (rule: string, value: unknown, quote: string, more: object = {}) =>
  open(rule, {
    ...{ state: "unconfirmed", value, sha256: PRINT, quote },
    ...{ places: [place(quote)], times: 1 },
    ...more,
  });
export const word = (says: "confirmed" | "none", by = "Ada Example", more: object = {}) => ({
  ...{ says, by, on: DAY, stands: true, of: null },
  ...more,
});

const WORDS = "Abstracts should not exceed 300 words.";
export const ABSTRACT = stated("limits.abstract_words", 300, WORDS);
export const CONFIRMED = { ...ABSTRACT, state: "confirmed", person: word("confirmed") };
export const ENGLISH = stated("english_variant", "en-GB", "Write in British English throughout.", {
  ...{ state: "confirmed", person: word("confirmed", "Blaise Sample") },
});
export const BY_HAND = {
  ...{ rule: "cover letter", quote: "Send a cover letter of no more than one page." },
  ...{ places: [place("Send a cover letter of no more than one page.", 33)], times: 1 },
};
export const FIGURES = [open("figures.formats"), open("figures.max_dpi")];
/** Said of the figures' files as a whole. */
export const NO_FIGURES = FIGURES.map((one) => ({
  ...{ ...one, state: "none" },
  person: word("none", "Ada Example", { of: "figures" }),
}));

const PROFILE = {
  ...{ slug: "a-journal", path: "profiles/journals/a-journal.yaml", why_unread: null },
  ...{
    name: "A Journal of Invented Papers",
    publisher: "Nobody",
    article_type: "Original research",
  },
  ...{ source_url: "https://journal.invalid/instructions", retrieved_on: "2026-12-30" },
};
export const SAVED = {
  ...{ path: PAGE, kind: "instructions", blocks: [], source_url: PROFILE.source_url },
  ...{ retrieved_on: "2026-12-30", sha256: "b".repeat(64), lines: 33, as_recorded: true },
};

/** One rule to confirm, one that is confirmed, and some that nobody looked for. */
export const RULES = [ABSTRACT, open("limits.tables"), ENGLISH, ...FIGURES];
export const told = (rules: readonly object[] = RULES, more: object = {}) => ({
  ...{ schema: "manuscript-guard/journal-rules/1", ok: true, target_journal: "a-journal" },
  ...{ available: ["a-journal"], profile: PROFILE, pages: [SAVED], rules, manual: [BY_HAND] },
  ...{ readings: [], proposed_manual: [], wrote: [], error: null },
  ...more,
});
export const NO_JOURNAL = told([], { target_journal: null, profile: null, pages: [], manual: [] });
export const NO_PROFILE = { ...NO_JOURNAL, target_journal: "another-journal" };
export const UNREAD = told([], {
  ...{ ok: false, pages: [], manual: [] },
  profile: { ...PROFILE, why_unread: "line 96 cannot be read" },
  error: { code: "profile", says: "the rules of a-journal cannot be read: line 96" },
});

export const says = (json: object): Outcome => done(json, "ok" in json && json.ok ? 0 : 2);
/** That the engine would not write it, with the rules as they are. */
export const refuses = (code: string, why: string, rules: readonly object[] = RULES) =>
  says(told(rules, { ok: false, error: { code, says: why } }));
