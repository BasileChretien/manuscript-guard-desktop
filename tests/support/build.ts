// What the engine's `build --json` says of a build, for the tests of the page that shows it. The
// contract test holds its fields to the engine's schema.

/** A file the build made. */
export const file = (path: string, kind = "manuscript", checked = true) => ({
  ...{ path, kind, checked },
  format: path.split(".").at(-1) ?? "file",
});

/** A paper that was built with nothing against sending it, but for what a test says otherwise. */
export const said = (path: string, otherwise: object = {}) => ({
  ...{ ok: true, stage: "drafting", mode: "offline", mode_why: null },
  ...{ built: [file(path)], kept: [], sendable: true, not_sendable: [], before_sending: [] },
  ...{ error: null, counts: {}, findings: [] },
  ...otherwise,
});

/** The same, with a reason not to send it. */
export const held = (path: string, code: string, says: string, otherwise: object = {}) =>
  said(path, { ok: false, sendable: false, not_sendable: [{ code, says }], ...otherwise });

/** A build that stopped before it had made anything. */
export const stopped = (
  code: string,
  says: string,
  instead: readonly { says: string; values: object }[] = [],
) => held("", "stopped", says, { mode: null, built: [], error: { code, says, instead } });

export const FINDING = {
  ...{ gate: "G2", code: "unclassified-number", severity: "fail", key: "G2|45|main.md" },
  message: "the number 45 is bound to nothing",
};

/** One whose checks fail. */
export const REFUSED = {
  ...stopped("checks-failing", "1 failing; not building.", [
    { says: "Use --skip-checks to override.", values: { skip_checks: true } },
  ]),
  counts: { numbers: 2 },
  findings: [FINDING],
};

/** One for which Zotero is not ready. */
export const NO_ZOTERO = stopped("zotero-not-ready", "Zotero is not running.", [
  { says: "`--offline` formats citations from references.bib instead.", values: { offline: true } },
]);

/** One that failed for a reason that may be Zotero's, or not. */
export const PERHAPS_ZOTERO = stopped("build", "pandoc failed: a filter ended with an error.", [
  {
    says: "If Zotero is not running, `--offline` formats citations from references.bib instead.",
    values: { offline: true },
  },
]);

/** A Word file that was changed, and the copy of it. */
export const kept = (folder: string, otherwise: object = {}) => ({
  file: `${folder}\\manuscript.docx`,
  copy: `${folder}\\manuscript.edited-2026-12-26.docx`,
  ...{ known: true, importable: true, force: false },
  says: "kept build/manuscript.edited-2026-12-26.docx: build/manuscript.docx had changed",
  ...otherwise,
});
