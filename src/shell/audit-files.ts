/** The files that go with an audit: its report as a PDF, the paper with its findings as Word comments,
 * each citation beside its sentence, and the start of a reviewer's own report, which a comparison of
 * two versions has too. The engine writes them as it reads, to a folder the shell makes. */
export const AUDIT_FILES = ["report", "commented", "cited", "draft"] as const;
export type AuditFile = (typeof AUDIT_FILES)[number];

export interface AuditFiles {
  /** Where the next audit is to write each. Those of the audit before go. */
  make: () => Promise<Record<AuditFile, string>>;
  /** Has Windows ask where a copy goes, and gives whether the person chose a place. The name is
   * without an ending. */
  save: (which: AuditFile, name: string) => Promise<boolean>;
}

/** What Windows said, which the shell quotes, or what refused the call. */
export function saidOf(error: unknown): string {
  const { quoted } = (typeof error === "object" && error ? error : {}) as { quoted?: unknown };
  if (typeof quoted === "string") return quoted;
  return error instanceof Error ? error.message : String(error);
}
