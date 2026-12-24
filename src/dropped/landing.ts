// Where what is dropped on the window goes: a paper to its audit, the folder of a project to its
// screen.

import { folderOf } from "../commands/paths.ts";

export interface Thing {
  path: string;
  folder: boolean;
}

/** What the shell tells of what is dragged over the window (src-tauri/src/dropped.rs). */
export type Drag = { kind: "over" } | { kind: "left" } | { kind: "dropped"; things: Thing[] };

/** Has each drag over the window told from now on. */
export type Drops = (tell: (drag: Drag) => void) => void;

export type Landing =
  | { to: "project"; folder: string }
  /** A paper, or none, and what its numbers come from. */
  | { to: "audit"; paper: string | null; outputs: string[] };

const PAPER = /\.(docx|pdf|tex|md|markdown)$/i;
const OF_A_PROJECT = /[\\/]paper\.yaml$/i;

/** `null` where the app cannot tell what is meant. On the page of the audit, what is no paper is
 * where the numbers of one come from. */
export function landing(things: readonly Thing[], auditing: boolean): Landing | null {
  const [first] = things;
  if (first === undefined) return null;
  const alone = things.length === 1;
  if (alone && !first.folder && OF_A_PROJECT.test(first.path)) {
    const folder = folderOf(first.path);
    return folder === null ? null : { to: "project", folder };
  }
  const isPaper = (one: Thing) => !one.folder && PAPER.test(one.path);
  const [paper, another] = things.filter(isPaper);
  const outputs = things.filter((one) => !isPaper(one)).map((one) => one.path);
  // Of two, which is the paper and which goes with it is the person's to say.
  if (another) return null;
  if (paper || auditing) return { to: "audit", paper: paper?.path ?? null, outputs };
  return alone && first.folder ? { to: "project", folder: first.path } : null;
}
