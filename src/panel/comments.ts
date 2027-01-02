// The comments that co-authors left on the paper, in Word or on their page, as the engine says them
// (`comments` of `review --json`). Whether one is answered, where its paragraph is now and whether that
// has changed is the engine's word.

import type { Finding } from "../findings/findings.ts";
import type { Answer, Filed, Severity } from "./told.ts";

export type Block =
  | "paragraph"
  | "heading"
  | "caption"
  | "table"
  | "list item"
  | "quotation"
  | "reference list"
  | "text";

export interface Comment {
  id: string;
  /** Filed as `comment`, and the authors' to change. Each with no answer stops a submission. */
  severity: Severity;
  /** In the words of whoever wrote it. Empty where it has none, as for a picture alone. */
  finding: string;
  date: string | null;
  /** What it was made on, and the words of it that were marked, if any were. */
  block: Block;
  anchored: string;
  /** Where its paragraph is now, or null where that cannot be told. */
  at: { file: string; line: number } | null;
  /** What became of the paragraph. That it changed is not that the comment is answered. */
  paragraph: "as-filed" | "changed" | "not-known";
  /** Whether it was made on the page that was sent to them, and not in Word. */
  on_the_page: boolean;
  /** Whether its thread was marked resolved in Word, which is no answer. */
  resolved_in_word: boolean;
  /** What was replied to it in Word, which is no answer either. */
  replies: { by: string; date: string | null; text: string }[];
  answered: boolean;
  answer: Answer | null;
  findings: Finding[];
}

/** The comments of one person on one of the two documents. */
export interface Commented extends Filed {
  /** As the file names them, which does not prove who it was. */
  commenter: string;
  document: "manuscript" | "supplementary";
  filed_on: string;
  counts: { raised: number; open: number };
  raised: Comment[];
  /** What the checks say of the record, and of none of its comments. */
  findings: Finding[];
}
