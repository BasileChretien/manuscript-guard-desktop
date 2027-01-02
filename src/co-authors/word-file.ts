// A Word file of the paper that a co-author sent back, as the engine's `import --json` says what it brings
// and what of it would go in the paper. It is asked first with nothing written. What it says is written on
// the person's own yes, as they were shown it or not at all.

import type { Command } from "../engine/capabilities.ts";
import type { Outcome } from "../engine/client.ts";
import { documentOf } from "../engine/providers.ts";
import type { NotDone } from "../panel/models.ts";

export const IMPORTS = "import";

/** Whether the engine can be held to what was shown of a Word file. Without that the file goes to the
 * engine's own tool. */
export const showsWord = (importing: Command | null): boolean =>
  importing !== null && "agreed" in importing.arguments.properties;

/** A paragraph that is written in other words, in another place, or both. */
export interface Change {
  paragraph: string;
  file: string;
  line: number;
  was: string;
  now: string;
  moved: boolean;
  /** Its words that lose their bold, their italics or the like. */
  plain: string[];
}

/** What came back and is not taken. */
export const LEFT = [
  ...(["reworded", "deleted", "moved-and-reworded", "joined"] as const),
  ...(["moved-to-another-section", "moved-beside-new-text", "moved-where-lost"] as const),
  ...(["moved-other", "not-found", "other-text", "not-compared", "not-returned"] as const),
  "formatting",
] as const;
export const THINGS = ["paragraph", "text", "table", "figure", "equation"] as const;

export interface Item {
  what: string;
  file: string | null;
  line: number | null;
  was: string | null;
  now: string | null;
}

export interface Left {
  kind: string;
  why: string[];
  items: Item[];
}

export interface Reply {
  by: string;
  date: string;
  text: string;
}

export interface Noted {
  key: string;
  by: string;
  date: string;
  text: string;
  /** The words it was made on. */
  words: string;
  file: string | null;
  line: number | null;
  /** The round of a journal's reviewers that has it as a point already. */
  round: number | null;
  replies: Reply[];
}

/** The record that the comments of one person go in. */
export interface Kept {
  file: string;
  new: string[];
  /** Those that gained a reply, or Word's "Resolve". */
  extended: string[];
  kept: number;
  reworded: string[];
  refused: string | null;
}

/** What a Word file brings, and what becomes of each part of it. */
export interface WordLook {
  /** Whether it is written, and not only would be. */
  applied: boolean;
  /** Whether it is what had been said yes to. Null where nothing had. */
  agreed: boolean | null;
  fingerprint: string | null;
  part: "main" | "supplement" | null;
  /** Why none of its changes is taken. With `force`, they can be all the same. */
  refused: { code: string; says: string; force: boolean } | null;
  screened: { said: string[] };
  /** The names on its tracked changes. */
  changed_by: string[];
  changes: Change[];
  left: Left[];
  comments: Noted[];
  records: Kept[];
  /** What was done with each change that the review panel had suggested in it. */
  suggestions: { by: string; finding: string; state: string }[];
  answers: { finding: string; closes: boolean; says: string }[];
  /** Replies to what the engine had proposed of the references. */
  reference_replies: { entry: string; by: string; text: string }[];
  notes: string[];
}

/** A Word file that came back, and what is known of it. */
export interface CameInWord {
  file: string;
  /** Whether its changes are read although the paper has changed since the file was made. */
  isForced: boolean;
  look: WordLook | null;
  failed: NotDone | null;
  /** How the yes went, as for a file of answers. */
  went: "recorded" | "changed" | "refused" | "not-known" | null;
}

/** It gives no object where it ends otherwise. */
const EXITS = [0, 1];
export const wordLookOf = (outcome: Outcome) =>
  documentOf<WordLook>(outcome, "manuscript-guard/import/1", EXITS);

/** What the engine is asked of it. */
export const askedOf = ({ file, isForced }: Pick<CameInWord, "file" | "isForced">) => ({
  document: file,
  json: true,
  ...(isForced && { force: true }),
});

/** The names in it, each once. They are what Word wrote, and prove nothing. */
export const namesIn = ({ changed_by: changed, comments }: WordLook): string[] => [
  ...new Set([...changed, ...comments.map(({ by }) => by)].filter((name) => name.trim() !== "")),
];

/** Whether anything of it would be written. */
export const bringsNew = (look: WordLook): boolean =>
  look.changes.length > 0 ||
  look.records.some((one) => one.refused === null && one.new.length + one.extended.length > 0) ||
  look.answers.some(({ closes }) => closes) ||
  look.reference_replies.length > 0;

/** Where its comments alone could be written and their record was not to be, nothing was. */
function wentOf(look: WordLook): CameInWord["went"] {
  if (look.agreed === false) return "changed";
  return look.applied && bringsNew(look) ? "recorded" : "refused";
}

/** What is known of it once the person has said yes. */
export function afterYes(came: CameInWord, done: NotDone, isUnanswered: boolean): CameInWord {
  const look = wordLookOf(done.outcome);
  if (look) return { ...came, look, failed: null, went: wentOf(look) };
  // With nothing known of it, what was shown is no longer what a yes would be to.
  if (isUnanswered) return { ...came, look: null, failed: done, went: "not-known" };
  return { ...came, failed: done, went: "refused" };
}
