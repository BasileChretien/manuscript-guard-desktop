// What the engine says of the folder it keeps somebody else's paper in, and of what goes when that is
// deleted, by its own schemas `confidential` and `confidential-deletion`.

import { inFolder } from "../commands/paths.ts";
import type { Outcome } from "../engine/client.ts";
import { documentOf } from "../engine/providers.ts";

/** A version of the paper. Each file is a path from the folder. */
export interface Version {
  /** The paper, then what came with it. */
  files: string[];
  /** The authors' letter that came with it. */
  letter?: string;
  /** The person's own comments on it. */
  comments?: string;
}

export interface Held {
  folder: string;
  /** The day it was made, or `null` where the list cannot be read. */
  since: string | null;
  /** In order, or `null` where the list cannot be read. The folder is marked all the same. */
  versions: Version[] | null;
  /** Why it cannot. */
  unread: string | null;
  /** Files the list names that are not there. */
  gone: string[];
  /** Files that are there and in no list, such as a report. In the app those of an audit that are its own
   * are left out. */
  other: string[];
  /** What a model that runs on this computer said of the paper, a file for each time it read it. */
  readings: string[];
  /** What making the folder left to the person. */
  started?: {
    copied_from: string[];
    /** The git repository the folder is in, whose commits would carry the paper. */
    repository: string | null;
    /** What keeps Claude Code's file tools out, for the person's own settings of it. */
    claude_code_rules: string[];
  };
  added?: { version: number; copied_from: string[] };
}

export interface Deletion {
  folder: string;
  /** Every file in it, those the person put there and the mark too. */
  files: { path: string; size: number; link: boolean }[];
  folders: string[];
  bytes: number;
  repository: string | null;
  /** Stands for all of this: the engine deletes nothing else on the person's yes. */
  fingerprint: string;
  /** Whether the folder is gone. */
  deleted: boolean;
  left: { path: string; why: string }[];
  /** As in the folder. Where there is one, the program that ran the model can keep what it read. */
  readings: string[];
}

export const heldOf = (outcome: Outcome) =>
  documentOf<Held>(outcome, "manuscript-guard/confidential-told/1");

/** It ends with 1 where something is left. */
export const deletionOf = (outcome: Outcome) =>
  documentOf<Deletion>(outcome, "manuscript-guard/confidential-deletion/1", [0, 1]);

/** Whether all that was in the folder is gone. The folder itself can stay, empty and with no mark, where
 * a program is in it or the person may not delete it. */
export const isGone = ({ deleted, left }: Deletion): boolean =>
  deleted || (left.length === 1 && left[0]?.path === ".");

/** The files of the newest version, or of the one before it, by their whole paths. Empty where there is
 * no such version, or none can be read. */
export function filesIn({ folder, versions }: Held, before = 0): string[] {
  const version = versions?.at(-1 - before);
  return (version?.files ?? []).map((one) => inFolder(folder, one));
}

/** Whether there is a version before the newest, to set it beside. */
export const isRevised = ({ versions }: Held): boolean => (versions?.length ?? 0) > 1;
