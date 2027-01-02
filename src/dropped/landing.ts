// Where what is dropped on the window goes: a paper to its audit, the folder of a project to its
// screen, and the publisher's proof to its line, where that is shown.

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
  | { to: "audit"; paper: string | null; outputs: string[] }
  /** The revised version of a paper that somebody else wrote, whose folder is open. */
  | { to: "again"; paper: string }
  /** What a co-author sent back, for their page. */
  | { to: "co-authors"; files: string[] }
  /** The publisher's proof of the paper that is open. */
  | { to: "proof"; proof: string };

/** The form of the audit's page, where that is shown. */
export interface Form {
  /** Whether it names a paper: what is dropped there and is no paper is where the numbers of one come
   * from. */
  named: boolean;
  /** Whether the folder of a paper somebody else wrote is open there, to which a revised version can be
   * added. */
  held: boolean;
  /** Whether two versions of that are compared, which takes nothing else. */
  compares: boolean;
}

/** What the page that is shown takes: the audit's, by its form, the co-authors' what they sent back, and
 * the one with the line of the proof what the publisher sent. */
export type Place = Form | "co-authors" | "proof";

const PAPER = /\.(docx|pdf|tex|md|markdown)$/i;
/** What the engine reads both as a paper and as the output of an analysis. */
const EITHER = /\.md$/i;
/** What a co-author sends back: files of answers, or a Word file. */
const ANSWERS = /\.json$/i;
const WORD = /\.docx$/i;
/** What the engine reads a proof from. */
const A_PROOF = /\.(pdf|xml|nxml|html|htm|xhtml|txt)$/i;
const OF_A_PROJECT = /[\\/]paper\.yaml$/i;

/** `null` where the app cannot tell what is meant. */
export function landing(things: readonly Thing[], place: Place | null): Landing | null {
  const [first] = things;
  if (first === undefined) return null;
  const alone = things.length === 1;
  if (alone && !first.folder && OF_A_PROJECT.test(first.path)) {
    const folder = folderOf(first.path);
    return folder === null ? null : { to: "project", folder };
  }
  if (place === "co-authors") {
    if (alone && first.folder) return { to: "project", folder: first.path };
    const isTaken = ({ path, folder }: Thing) =>
      !folder && (ANSWERS.test(path) || (alone && WORD.test(path)));
    return things.every(isTaken) ? { to: place, files: things.map((one) => one.path) } : null;
  }
  if (place === "proof") {
    if (!alone) return null;
    if (first.folder) return { to: "project", folder: first.path };
    return A_PROOF.test(first.path) ? { to: place, proof: first.path } : null;
  }
  const form = place;
  const papers = things.filter((one) => !one.folder && PAPER.test(one.path));
  if (form?.held) {
    // Of two, one can be the letter of the authors, and which it is is the person's to say.
    if (papers[0]) return alone ? { to: "again", paper: papers[0].path } : null;
    if (form.compares) return null;
    return { to: "audit", paper: null, outputs: things.map((one) => one.path) };
  }
  const sure = papers.filter((one) => !EITHER.test(one.path));
  // The engine reads numbers from Markdown as well, so beside a paper that is what it is for.
  const [paper, another] = sure.length > 0 || form?.named ? sure : papers;
  // Of two, which is the paper and which goes with it is the person's to say.
  if (another) return null;
  if (!paper && !form) return alone && first.folder ? { to: "project", folder: first.path } : null;
  const outputs = things.filter((one) => one !== paper).map((one) => one.path);
  return { to: "audit", paper: paper?.path ?? null, outputs };
}
