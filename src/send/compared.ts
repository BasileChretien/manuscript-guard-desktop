// What the engine's `proof --json` says of the publisher's proof (its proof.schema.json, to which
// `tests/contract` holds what is read here): where it differs from the document that was sent, or why
// there is no report. An answer of which a part cannot be read is none: a correction that is left out
// would be printed.

import type { Outcome } from "../engine/client.ts";
import { isObject, isText } from "../findings/findings.ts";

/** `correction` is to ask for, and `copy-edit` to accept or to ask about. The others are only told. */
export const KINDS = ["correction", "copy-edit", "typography", "moved", "added"] as const;
export type Kind = (typeof KINDS)[number];

/** A place where the two differ. */
export interface Change {
  kind: Kind;
  what: string;
  /** The part of the document it is in. Empty where it is in none, as each of the texts can be. */
  part: string;
  sent: string;
  printed: string;
  page: number | null;
  line: number | null;
  source: string;
  note: string;
  /** What to ask of the production office, for a correction alone. */
  ask: string | null;
}

export interface Report {
  kind: "report";
  proof: string;
  document: string;
  reader: string;
  /** 0 where the format of the proof has none. */
  pages: number;
  takenOut: string[];
  found: number;
  total: number;
  provenance: string[];
  changes: Change[];
  notCompared: string[];
  neverCompared: string[];
}

/** There is no report. */
export interface Refused {
  kind: "refused";
  code: string;
  error: string;
}

/** The code where the engine knows of no document that was sent. */
export const NOT_SENT = "not-sent";

const isCount = (one: unknown): one is number => Number.isInteger(one) && Number(one) >= 0;
/** Words of which there can be none. */
const isWords = (one: unknown): one is string => typeof one === "string";
const isPlace = (one: unknown): one is number | null => one === null || Number.isInteger(one);
const isKind = (one: unknown): one is Kind => KINDS.some((kind) => kind === one);
const isSaid = (one: unknown): one is string[] => Array.isArray(one) && one.every(isText);

/** What the engine said of a run that came to its end, or `null` where the app cannot read it whole or
 * the way it ended says another thing. */
export function comparedOf(outcome: Outcome): Report | Refused | null {
  if (outcome.kind !== "done") return null;
  const { json, exit } = outcome;
  const told = readCompared(json);
  if (!told) return null;
  const ends = told.kind === "refused" ? 2 : Number(asksOf(told).length > 0);
  return exit === ends ? told : null;
}

/** What is to be asked of the production office, in the order of the proof. */
export const asksOf = ({ changes }: Report): Change[] =>
  changes.filter(({ kind }) => kind === "correction");

export function readCompared(json: unknown): Report | Refused | null {
  if (!isObject(json)) return null;
  if (json.ok === false) {
    const { code, error } = json;
    return isText(code) && isText(error) ? { kind: "refused", code, error } : null;
  }
  const { ok, proof, document, reader, pages, found, total } = json;
  const { taken_out: takenOut, provenance, corrections } = json;
  const { not_compared: notCompared, never_compared: neverCompared } = json;
  if (ok !== true || !isText(proof) || !isText(document) || !isText(reader)) return null;
  if (!isCount(pages) || !isCount(found) || !isCount(total)) return null;
  if (!isSaid(takenOut) || !isSaid(provenance)) return null;
  if (!isSaid(notCompared) || !isSaid(neverCompared)) return null;
  if (!Array.isArray(json.changes)) return null;
  const read = json.changes.map(changeOf);
  const changes = read.filter((one) => one !== null);
  const told = { proof, document, reader, pages, takenOut, found, total, provenance, changes };
  const report: Report = { kind: "report", ...told, notCompared, neverCompared };
  // The engine counts the corrections too.
  return changes.length === read.length && asksOf(report).length === corrections ? report : null;
}

function changeOf(json: unknown): Change | null {
  if (!isObject(json)) return null;
  const { kind, what, part, sent, printed, page, line, source, note, ask } = json;
  if (!isKind(kind) || !isText(what) || !isWords(part) || !isWords(sent)) return null;
  if (!isWords(printed) || !isWords(source) || !isWords(note)) return null;
  if (!isPlace(page) || !isPlace(line)) return null;
  if (ask !== null && !isText(ask)) return null;
  if ((ask !== null) !== (kind === "correction")) return null;
  return { kind, what, part, sent, printed, page, line, source, note, ask };
}
