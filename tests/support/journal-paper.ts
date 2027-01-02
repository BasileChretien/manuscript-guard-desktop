// A paper that is held to the rules of an invented journal, none of which anybody confirmed, for the tests
// of the built app.

import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readyPaper } from "./ready-paper.ts";

/** Where the rules are kept. */
export const PROFILE = "profiles/journals/a-journal.yaml";
/** The journal's page, as it was saved. */
export const SAVED = "profiles/journals/sources/a-journal.txt";
export const ABSTRACT = "Abstracts should not exceed 300 words.";
const PAGE = `For authors

Original research

${ABSTRACT}

Include no more than four tables.

Write in British English throughout.
`;
const RULES = `schema: manuscript-guard/journal/1
name: A Journal of Invented Papers
publisher: Nobody
article_type: Original research
source_url: https://journal.invalid/instructions
retrieved_on: 2026-12-30
english_variant: en-GB
limits:
  abstract_words: 300
quotes:
  limits.abstract_words: ${ABSTRACT}
  english_variant: Write in British English throughout.
`;

/** Makes such a paper in this folder, with these lines more on the journal's page. */
export async function journalPaper(folder: string, page = ""): Promise<void> {
  await readyPaper(folder);
  appendFileSync(join(folder, "paper.yaml"), "target_journal: a-journal\n");
  journalRules(folder, { page });
}

/** Puts that journal's page and its rules in a paper, with these lines more in each. */
export function journalRules(folder: string, { page = "", rules = "" } = {}): void {
  mkdirSync(join(folder, "profiles/journals/sources"), { recursive: true });
  writeFileSync(join(folder, SAVED), PAGE + page);
  writeFileSync(join(folder, PROFILE), RULES + rules);
}
