// The reporting guidelines the paper follows, as the engine says them (`checklist --json`), by its own
// schema `checklist`: each item in the guideline's own words, what the paper answers to it, and what the
// checks say of that.

import type { Outcome } from "../engine/client.ts";
import { documentOf } from "../engine/providers.ts";
import { type Finding, readFinding } from "../findings/findings.ts";

const ITEM = [
  ...(["answered", "excluded"] as const),
  ...(["unanswered", "no-reason", "unquoted", "misplaced"] as const),
] as const;
const LIST = ["not-retrieved", "unreadable", "not-started", "open", "complete"] as const;

/** What the paper answers: the words of it that do what the item asks, and where they stand, or why the
 * item does not apply. */
export interface Said {
  where: string | null;
  quote: string | null;
  not_applicable: string | null;
}

interface PrintedItem extends Said {
  /** What stands beside the answer. The engine puts the item's topic there. */
  note: string | null;
  /** The guideline's own number for it. */
  id: string;
  section: string | null;
  topic: string;
  text: string;
  /** The designs that the guideline keeps it to. */
  applies_to: string[];
  clarification: string | null;
  options: { score: string; statement: string }[];
  state: string;
  findings: unknown[];
  /** Of the item and its answer, as they are shown here. */
  fingerprint: string;
}

interface PrintedList {
  name: string;
  long_name: string | null;
  version: string | null;
  source_url: string | null;
  /** What its document says of its use. It is shown where the items are. */
  licence: string | null;
  superseded_by: string | null;
  state: string;
  can_fetch: boolean;
  file: string | null;
  findings: unknown[];
  items: PrintedItem[];
}

interface Printed {
  findings: unknown[];
  checklists: PrintedList[];
}

/** `other` is a state that this version of the app has no words for. */
export interface Item extends Omit<PrintedItem, "state" | "findings"> {
  state: (typeof ITEM)[number] | "other";
  findings: readonly Finding[];
}

export interface Checklist extends Omit<PrintedList, "state" | "findings" | "items"> {
  state: (typeof LIST)[number] | "other";
  findings: readonly Finding[];
  items: readonly Item[];
}

export interface Checklists {
  /** What the checks say of which guidelines the paper names. */
  findings: readonly Finding[];
  all: readonly Checklist[];
}

const SCHEMA = "manuscript-guard/checklist/1";

/** `null` where any of it cannot be read: an item left out would be one that nobody is asked about. */
export function checklistsOf(outcome: Outcome): Checklists | null {
  const printed = documentOf<Printed>(outcome, SCHEMA);
  const findings = printed && findingsOf(printed.findings);
  if (!printed || !findings) return null;
  const all = printed.checklists.map(listOf);
  return all.every((one) => one !== null) ? { findings, all } : null;
}

function listOf(printed: PrintedList): Checklist | null {
  const findings = findingsOf(printed.findings);
  const items = printed.items.map(itemOf);
  if (!findings || !items.every((one) => one !== null)) return null;
  const state = LIST.find((one) => one === printed.state) ?? "other";
  return { ...printed, findings, items, state };
}

function itemOf(printed: PrintedItem): Item | null {
  const findings = findingsOf(printed.findings);
  const state = ITEM.find((one) => one === printed.state) ?? "other";
  return findings && { ...printed, findings, state };
}

function findingsOf(printed: readonly unknown[]): Finding[] | null {
  const read = printed.map(readFinding);
  return read.every((one) => one !== null) ? read : null;
}

/** Whether the paper answers it, and the checks find the answer so. */
export const isAnswered = ({ state, findings }: Item): boolean =>
  (state === "answered" || state === "excluded") &&
  !findings.some(({ severity }) => severity === "fail");

export const leftOf = ({ items }: Checklist): readonly Item[] =>
  items.filter((one) => !isAnswered(one));

export const listAt = (told: Checklists | null, name: string): Checklist | null =>
  told?.all.find((one) => one.name === name) ?? null;

export const itemAt = (told: Checklists | null, name: string, id: string): Item | null =>
  listAt(told, name)?.items.find((one) => one.id === id) ?? null;

/** Whether its items are here to be answered. */
export const isHere = ({ state }: Checklist): boolean =>
  state !== "not-retrieved" && state !== "unreadable";

/** Whether nothing of it stands between the paper and the journal. An early stage of the paper does not
 * say so by its findings: much is not due then. */
export const isDone = (list: Checklist): boolean =>
  list.state === "complete" &&
  leftOf(list).length === 0 &&
  !list.findings.some(({ severity }) => severity === "fail");

/** What the checks say that the page does not say by itself: that it is not answered yet is there to be seen,
 * with the way to do it, and that it is not here is, where the engine can fetch it. */
const SEEN = [
  ...(["checklist-not-started", "checklist-item-missing"] as const),
  ...(["checklist-item-unanswered"] as const),
] as const;

export function besides({
  findings,
  can_fetch: canFetch = false,
}: Pick<Checklist, "findings"> & Partial<Pick<Checklist, "can_fetch">>): readonly Finding[] {
  const isSeen = (code: string) =>
    SEEN.some((one) => one === code) || (canFetch && code === "checklist-not-retrieved");
  return findings.filter(({ code }) => !isSeen(code));
}

/** Whether there is an answer to lose. One can name a heading and quote nothing under it. */
export const hasSaid = ({ where, quote, not_applicable: reason }: Said): boolean =>
  [where, quote, reason].some((one) => one !== null);
