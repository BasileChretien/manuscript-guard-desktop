// Who has approved the paper as it is and what needs a person's signature, as the engine says both
// (`approve --json`, `sign --json`), by its own schemas `approve` and `sign`.

import type { Outcome } from "../engine/client.ts";
import { documentOf } from "../engine/providers.ts";

/** A finding, as `check --json` gives one. */
interface Said {
  code: string;
  message: string;
}

export interface Author {
  name: string;
  /** What names them to the engine and nobody else, or null where authors.yaml does not. */
  as: string | null;
  /** `another` where the file that would hold theirs is another author's. */
  state: "approved" | "none" | "earlier" | "another" | "unread";
  approved_on: string | null;
  note: string | null;
  file: string;
  findings: Said[];
}

/** A document in the build folder that an author may have read. */
export interface Built {
  file: string;
  /** `edited` where another program has saved it since; `unknown` where it does not say, as no PDF does. */
  version: "current" | "earlier" | "edited" | "unknown";
}

export interface Approving {
  /** Stands for all that an approval is of. */
  fingerprint: string;
  documents: Built[];
  /** What the journal is given in the authors' names. An approval is of it too. */
  front: { part: "title_page" | "credit" | "declarations"; text: string }[];
  authors: Author[];
}

export interface SignOff {
  id: string;
  /** The role in words: `the statistician`. */
  role_says: string;
  who: Pick<Author, "name" | "as">[];
  /** Why nobody may sign it as authors.yaml stands. */
  nobody: string | null;
  state: "signed" | "none" | "earlier" | "another" | "unread" | "nobody";
  signed: { person: string; on: string; note: string | null } | null;
  file: string;
  /** The words that the person judges the paper by, each with the rule it is of. */
  quotes: { of: string; quote: string }[];
  findings: Said[];
  /** Stands for this one as it is said here. */
  fingerprint: string;
}

export interface Signing {
  sign_offs: SignOff[];
  /** The kinds the list leaves out, since each is worked out from more than the paper. */
  named_only: { starts: string; says: string; command: string | null }[];
}

export const approvingOf = (outcome: Outcome) =>
  documentOf<Approving>(outcome, "manuscript-guard/approve/1");
export const signingOf = (outcome: Outcome) =>
  documentOf<Signing>(outcome, "manuscript-guard/sign/1");
