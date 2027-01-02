// What the engine says of the co-authors of a paper: where the checking of each stands (`checker status
// --json`), the pages it made for them (`checker build --json`), what a file that came back says and what
// becomes of it (`checker import --json`), and who approved the paper as it is (`approve --json`). Each is
// read by its own schema. Names, titles and notes in them are the words of whoever wrote them.

import type { Outcome } from "../engine/client.ts";
import { documentOf } from "../engine/providers.ts";

/** Why the engine stopped, in a word of its schema and in its sentence. */
export interface Refused {
  code: string;
  says: string;
  /** The file it is about. */
  file: string | null;
}

/** How a thing was answered: that it is right, that the text or the code is wrong, or that they could not
 * tell. */
export const ANSWERS = ["ok", "wrong", "code", "unsure"] as const;
export type Answer = (typeof ANSWERS)[number];

/** An answer that is in the record. */
export interface Recorded {
  by: string;
  /** Whether it came from a page made here. The name is only what the file said where it did not. */
  from_page: boolean;
  id: string;
  title: string;
  status: Answer;
  note: string;
}

export interface Person {
  by: string;
  /** Whether authors.yaml lists that name. */
  author: boolean;
  /** What is not right with the name, or null. */
  why: string | null;
  /** The last page made for them. */
  page: {
    built_on: string;
    /** From the project's folder, or in full where it is elsewhere. */
    file: string;
    /** Null where that is another computer, which is not asked. */
    there: boolean | null;
    /** Whether it asks what a page made now would. */
    asks_now: boolean;
  } | null;
  /** How many of their answers count. */
  answers: Record<Answer, number>;
  not_from_a_page: number;
  comments: { filed: number; open: number };
}

export interface Standing {
  refused: Refused | null;
  counts: { items: number; outstanding: number; already: number } | null;
  people: Person[];
  /** The answers that say something is not right, or that they could not tell. */
  flags: Recorded[];
  disagreements: { id: string; title: string; answers: Recorded[] }[];
  /** What counts for nothing: on words that changed since, on an earlier version that the same person
   * has answered again, and on what the paper no longer has. */
  changed: Recorded[];
  earlier: Recorded[];
  gone: Recorded[];
  unread_comments: string[];
  notes: string[];
}

/** A cited work of which this computer holds no full copy. */
export interface Work {
  key: string;
  state: string;
  link: string | null;
  items: number;
  /** Whether no page is made while it is so. */
  stops: boolean;
  save_as: string;
}

/** What came of making the pages. */
export interface Pages {
  refused: Refused | null;
  /** Whom each page asks to send the answers to. */
  to: string | null;
  pages: { by: string; path: string }[];
  left_out: { by: string; why: string }[];
  works: Work[];
  for_coauthors_only: boolean;
  in_git: string[];
  notes: string[];
}

/** What an import makes of an answer. */
export type Became = "counts" | "changed" | "gone" | "already" | "not-recorded";

/** An answer in a file that came back. */
export interface Given {
  id: string;
  title: string;
  /** As the file has it: one that somebody changed by hand can have another word than `ANSWERS`. */
  status: string;
  note: string;
  became: Became;
  /** Why it is not recorded or counts for nothing. */
  why: string | null;
  /** When they gave it, as the file says. */
  at: string | null;
  /** Their own answer that counts until now, whose place this one takes. */
  replaces: { status: string; note: string; at: string | null } | null;
}

/** A record that the notes of a file go in. */
export interface Filing {
  file: string;
  refused: string | null;
  filed: { id: string; text: string; anchored: string }[];
  already: number;
  reworded: string[];
}

/** An approval of the paper that a file holds, as its author gave it on their page. */
export interface ApprovalGiven {
  /** When they gave it, as the file says. */
  at: string;
  /** What an import makes of it. `approves` and `earlier` go on record: the first is of the paper as it
   * is, the other of a version that has changed since. `already` is on record, and where it `stands`
   * another of theirs is kept in its place. */
  became: "approves" | "earlier" | "already" | "stands" | "not-recorded";
  /** Why it is not put on record. Null where it is. */
  why: string | null;
}

/** A file that came back. */
export interface Returned {
  file: string;
  /** Whom its answers are recorded under. */
  by: string;
  /** The name that the file gives. */
  says_by: string;
  author: boolean;
  orcid_differs: boolean;
  /** The page made here that it came from. Null where it names none, and the name is only its word. */
  page: { built_for: string; built_on: string; file: string; asks_now: boolean } | null;
  counts: Record<Became, number>;
  answers: Given[];
  comments: Filing[];
  /** Null where it holds none. A yes to the file is a yes to this as well. */
  approval: ApprovalGiven | null;
  /** What it hides from its reader, and what in it speaks to a model. */
  screened: { said: string[] };
}

/** What a look at the files says that an import would do, or what one did. */
export interface Look {
  refused: Refused | null;
  /** Whether what `files` holds is recorded, and not only would be. */
  written: boolean;
  /** Stands for all the import does. Null where it was refused before that was known. */
  fingerprint: string | null;
  files: Returned[];
  notes: string[];
}

/** Where the approval of an author stands. */
export interface Approval {
  name: string;
  state: "approved" | "none" | "earlier" | "another" | "unread";
  /** The day, as 2026-12-24. */
  approved_on: string | null;
  /** The file of answers that it came in, where they gave it on their own page. */
  came_by: { page: string; answered_at: string; file_sha256: string } | null;
}

/** The engine gives its object where it stopped as well, with why. */
const EXITS = [0, 1, 2];

export const standingOf = (outcome: Outcome) =>
  documentOf<Standing>(outcome, "manuscript-guard/checker-status/1", EXITS);
export const pagesOf = (outcome: Outcome) =>
  documentOf<Pages>(outcome, "manuscript-guard/checker-build/1", EXITS);
export const lookOf = (outcome: Outcome) =>
  documentOf<Look>(outcome, "manuscript-guard/checker-import/1", EXITS);
export const approvalsOf = (outcome: Outcome): Approval[] | null =>
  documentOf<{ authors: Approval[] }>(outcome, "manuscript-guard/approve/1")?.authors ?? null;

/** Whether a page can be made for them by their name. */
export const canHavePage = ({ author, why }: Person): boolean => author && why === null;

const isAnswer = (status: string): status is Answer => ANSWERS.some((one) => one === status);

/** The answer that a file gives, or null where it is a word that the engine has not. */
export const answerIn = (status: string): Answer | null => (isAnswer(status) ? status : null);

/** The answers of a file that a person should see one by one before they say yes: each that says that
 * something is not right, that says something more beside its yes, that counts for nothing or cannot
 * be recorded, or that takes the place of another. What is in the record already changes nothing. */
export const toSee = ({ answers }: Returned): Given[] =>
  answers.filter(
    ({ status, note, became, replaces }) =>
      became !== "already" &&
      (status !== "ok" || (note ?? "").trim() !== "" || became !== "counts" || replaces !== null),
  );

/** Whether it takes the place of an answer that was given after it, as where an older file is brought in
 * after a newer one. */
export function isOlder({ at, replaces }: Given): boolean {
  if (!at || !replaces?.at) return false;
  return Date.parse(at) < Date.parse(replaces.at);
}

/** Whether an approval goes on record. */
export const isOnRecord = ({ became }: ApprovalGiven): boolean =>
  became === "approves" || became === "earlier";

/** Whether anything in the files would be written. */
export const hasNew = ({ files }: Look): boolean =>
  files.some(
    ({ counts, comments, approval }) =>
      counts.counts + counts.changed + counts.gone > 0 ||
      comments.some(({ filed }) => filed.length > 0) ||
      (approval !== null && isOnRecord(approval)),
  );
