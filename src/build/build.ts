// The paper built from its project: a Word file, or a PDF of one written in LaTeX. The engine says
// which files it built in what it prints, and in no other way yet (engine 0.2.568).

import type { Desk, Run } from "../commands/desk.ts";
import type { Command } from "../engine/capabilities.ts";
import type { Project } from "../project/project.ts";

/** The arguments of the engine's `build` this screen knows by name. */
export const KNOWN = { offline: "offline", unchecked: "skip_checks" } as const;

export interface Wanted {
  /** Whether the citations stay linked to Zotero, or are plain text. */
  live: boolean;
  /** Whether it is built though checks fail. The engine then puts that in its name. */
  unchecked: boolean;
}

/** What the shell does with a document that was built (src-tauri/src/documents.rs). */
export interface Documents {
  /** Opens it in the program Windows opens such a file with. */
  open: (path: string) => Promise<void>;
  /** Shows it in its folder. */
  show: (path: string) => Promise<void>;
}

/** A line such as `built C:\papers\one\build\manuscript.docx (offline)`. */
const BUILT = /^built (.+\.(?:docx|pdf))(?: \([^()]*\))?\r?$/gim;

/** The documents that were built, the paper first. */
export const builtIn = ({ printed }: Run): string[] => [
  ...new Set([...printed.matchAll(BUILT)].flatMap(([, path]) => path ?? [])),
];

export type Went = "built" | "draft" | "doubtful" | "not" | "done";

/** How a build went that ran to its end. */
export function wentHow(run: Run): Went | null {
  if (run.kind !== "ended" || run.outcome.kind !== "done") return null;
  const isBuilt = builtIn(run).length > 0;
  if (run.outcome.exit !== 0) return isBuilt ? "doubtful" : "not";
  if (!isBuilt) return "done";
  return KNOWN.unchecked in run.more ? "draft" : "built";
}

/** Whether a build that had begun ended before its end. It writes a document some time before it
 * names it. One the engine refused never began. */
export const isUnfinished = (run: Run): boolean =>
  run.kind === "ended" && ["stopped", "late", "lost"].includes(run.outcome.kind);

/** What the engine prints where it built nothing because checks fail. It ends as it does then for
 * other faults too, such as one in a paper's LaTeX, which stop a draft as well. */
const REFUSED = /^\d+ failing; not building\. Use --skip-checks/m;

/** Whether a draft can be built of what was not. */
export const canBeDraft = (run: Run): boolean =>
  wentHow(run) === "not" && !(KNOWN.unchecked in run.more) && REFUSED.test(run.printed);

/** Whether a run was asked for citations that stay linked to Zotero. */
export const isLive = ({ more }: Run): boolean => !(KNOWN.offline in more);

export class Builds {
  readonly desk: Desk;
  readonly documents: Documents;
  readonly #project: Pick<Project, "built">;

  constructor(desk: Desk, documents: Documents, project: Pick<Project, "built">) {
    this.desk = desk;
    this.documents = documents;
    this.#project = project;
  }

  async start(command: Command, folder: string, { live, unchecked }: Wanted): Promise<void> {
    const more = {
      ...(!live && { [KNOWN.offline]: true }),
      ...(unchecked && { [KNOWN.unchecked]: true }),
    };
    await this.desk.run(command, { folder, values: {}, more });
    const { run } = this.desk.of(command);
    if (run && (isUnfinished(run) || builtIn(run).length > 0)) this.#project.built(folder);
  }
}
