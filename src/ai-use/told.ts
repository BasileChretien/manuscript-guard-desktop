// How AI was used in a paper, as the engine says it (`review --ai-use --json`), by its own schema
// `ai-use`: what is on record, what an author declares beside that, and the statement the two make.

import type { Outcome } from "../engine/client.ts";
import { documentOf } from "../engine/providers.ts";

/** What came of a conversation with the writing assistant. */
export interface Assisted {
  /** Each model that answered. */
  answered: string[];
  /** What the accepted changes were for, as `purposes` lists them. */
  purposes: string[];
  as_proposed: number;
  in_part: number;
  changed: number;
  refused: number;
  /** Of those accepted, the ones that may not be in the text yet. */
  unfinished: number;
}

/** A record of a model's work. */
export interface OnRecord {
  provider: string | null;
  /** The model that was asked for. */
  model: string;
  /** The model that answered, where the record has it. */
  reported: string | null;
  /** The record's file. */
  record: string;
  number: number | null;
  /** Its day, as the record writes it. */
  on: string | null;
  /** How many of the wordings it suggested were taken. */
  taken: number;
  /** An engine that keeps no record of an assistant does not say this. */
  assistant?: Assisted | null;
}

/** A kind of record. The engine lists each that it knows, with no record of it too. */
export interface Kind {
  kind: string;
  title: string;
  /** Whether the statement names the models of these records. Every one is where it is not said. */
  in_statement?: boolean;
  records: OnRecord[];
}

/** A record that cannot be gone by. */
export interface Damaged {
  record: string;
  why: string;
  /** Whether it is whole, and a later engine wrote it. */
  later: boolean;
}

/** A use of a tool that no record shows. What authors.yaml leaves out is null. */
export interface Use {
  tool: string | null;
  provider: string | null;
  purpose: string | null;
  what: string | null;
}

export interface Declaration {
  declared_by: string | null;
  declared_on: string | null;
  /** Whether it says that the authors reviewed what the tools gave, and answer for the paper. */
  reviewed: boolean;
  uses: Use[];
}

export interface Purpose {
  purpose: string;
  says: string;
}

export interface AiUse {
  /** The project's folder. */
  project: string;
  kinds: (Kind & { did: string })[];
  damaged?: Damaged[];
  /** Null where nobody has declared, which is not that no tool was used. */
  declaration: Declaration | null;
  /** What stands in the declaration's place and cannot be read as one. */
  unread: string[];
  /** Who can declare. */
  authors: string[];
  purposes: Purpose[];
  statement: {
    text: string | null;
    /** Why there is none. */
    why: string | null;
    /** What is written in the text for the statement to stand there. */
    written: string;
    /** The files of the text that have it. */
    placed_in: string[];
  };
  /** Stands for all of this but the statement. A declaration given it is written on nothing else. */
  fingerprint: string;
}

export const aiUseOf = (outcome: Outcome) =>
  documentOf<AiUse>(outcome, "manuscript-guard/ai-use/1");

/** The kinds that have a record: those whose models the statement names, and those it leaves out. */
export function onRecord({ kinds }: AiUse): { named: Kind[]; apart: Kind[] } {
  const some = kinds.filter((one) => one.records.length > 0);
  return {
    named: some.filter((one) => one.in_statement !== false),
    apart: some.filter((one) => one.in_statement === false),
  };
}

/** Whether any record is there of a tool's work on the paper, be it one that cannot be read. */
export const hasRecords = (told: AiUse): boolean =>
  (told.damaged ?? []).length > 0 || onRecord(told).named.length > 0;
