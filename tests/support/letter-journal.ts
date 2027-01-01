// The invented journal that a covering letter of the tests goes to, in the project of the invented paper.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** The letter to it, as the engine names the file. */
export const LETTER = "covering-letters/demo-journal.md";
/** What its rules say of the letter, which no check reads. */
export const ASKED = {
  rule: "covering letter",
  quote: "The covering letter must say why it fits this journal.",
};
const RULES = `schema: manuscript-guard/journal/1
name: An invented journal
source_url: https://invalid.example/authors
retrieved_on: 2027-01-01
manual:
  - {rule: ${ASKED.rule}, quote: ${ASKED.quote}}
`;

/** Has the paper of this folder go to it. */
export function goesToTheJournal(folder: string): void {
  const paper = join(folder, "paper.yaml");
  const before = readFileSync(paper, "utf8");
  writeFileSync(paper, before.replace("study_type:", "target_journal: demo-journal\nstudy_type:"));
  const journals = join(folder, "profiles", "journals");
  mkdirSync(journals, { recursive: true });
  writeFileSync(join(journals, "demo-journal.yaml"), RULES);
}

/** The letter that was begun, once the person has written something in each of its gaps. */
export const filled = (begun: string, reports: string): string =>
  begun
    .replace(/\[TO BE WRITTEN: what the paper reports[^\]]*\]/, reports)
    .replace(/\[TO BE WRITTEN: why this journal[^\]]*\]/, "Its readers ask how old people are.");
