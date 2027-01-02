/** The files that go with an audit: its report as a PDF, the paper with its findings as Word comments,
 * each citation beside its sentence, and the start of a reviewer's own report, which a comparison of
 * two versions has too. The engine writes them as it reads, to a folder the shell makes. */
export const AUDIT_FILES = ["report", "commented", "cited", "draft"] as const;
export type AuditFile = (typeof AUDIT_FILES)[number];

/** `theirs` is the folder of a paper somebody else wrote, or `null` for one of the person's own. */
export interface AuditFiles {
  /** Where the next audit is to write each. Those of the audit before go. Of somebody else's paper they
   * are in its folder, and nowhere else. */
  make: (theirs: string | null) => Promise<Record<AuditFile, string>>;
  /** Has Windows ask where a copy goes, and gives whether the person chose a place. The name is
   * without an ending. The start of a report is a Word file, and is then opened. */
  save: (which: AuditFile, name: string, theirs: string | null) => Promise<boolean>;
  /** Notes them as the engine left them, once it has ended. In the folder of somebody else's paper the
   * app removes none that is no longer so: the person wrote in it. */
  note: () => Promise<void>;
  /** Removes those in the folder of somebody else's paper. */
  drop: (theirs: string) => Promise<void>;
  /** Has Windows ask where the engine is to write a Word file of the person's own, and gives its path, or
   * `null` where they chose no place. It begins in this folder, under this name without an ending. */
  place: (name: string, folder: string) => Promise<string | null>;
  /** Opens that one, once it is written. */
  open: (path: string) => Promise<void>;
}

/** Whether the file is saved all the same, and what failed is that it was not opened then. */
export const isOnlyNotOpened = (error: unknown): boolean =>
  typeof error === "object" && error !== null && "code" in error && error.code === "not-opened";

/** What Windows said, which the shell quotes, or what refused the call. */
export function saidOf(error: unknown): string {
  const { quoted } = (typeof error === "object" && error ? error : {}) as { quoted?: unknown };
  if (typeof quoted === "string") return quoted;
  return error instanceof Error ? error.message : String(error);
}
