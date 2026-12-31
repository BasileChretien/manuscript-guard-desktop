// The revised version of a paper that a journal sent, set beside the version the person read before:
// what the form asks for, and the parts in which what was found is shown.

import type { Desk } from "../commands/desk.ts";
import { fieldsOf, filled } from "../commands/form.ts";
import { folderOf } from "../commands/paths.ts";
import type { Command } from "../engine/capabilities.ts";
import { type Finding, filtered, type Report } from "../findings/findings.ts";
import { OPTION, type Parted, type Wanted } from "./audit.ts";

/** The arguments of the engine's `compare` this page knows by name. */
export const COMPARED = {
  /** Those it asks for, in words of its own. The first is the paper that the page is about. */
  first: ["new", "old", "response", "comments"],
  /** Those it gives by itself. */
  given: ["json", OPTION.draft],
  /** It would put the findings in a file, where the app does not read them. */
  left: ["out"],
} as const;

/** The steps of a comparison the app has words for. */
export const COMPARE_STEPS = [
  ...["versions", "differences", "before", "after", "letter", "comments", "written"],
] as const;

/** The fields of `compare`: those the page has words for, and others that an engine may have. */
export function partedAgain(command: Command): Parted {
  const fields = fieldsOf(command);
  const { first, given, left } = COMPARED;
  const known: readonly string[] = [...first, ...given, ...left];
  return {
    first: first.flatMap((name) => fields.filter((one) => one.name === name)),
    others: fields.filter((one) => !known.includes(one.name)),
  };
}

/** The comparison the form asks for, or what stops it. It runs in the folder of the revised version,
 * and sends nothing. */
export function askedAgain(command: Command, desk: Desk, revised: string): Wanted {
  const { values, wrong } = filled(command, { ...desk.of(command).entries, new: revised });
  const { new: paper } = values;
  if (typeof paper !== "string") return { wrong, audit: null };
  const folder = folderOf(paper);
  if (folder === null) return { wrong: { ...wrong, new: { kind: "not-whole" } }, audit: null };
  if (Object.keys(wrong).length > 0) return { wrong, audit: null };
  const nothing = { sends: false, tells: false } as const;
  return {
    wrong,
    audit: { values, paper, folder, ...nothing, whose: "theirs", files: ["draft"] },
  };
}

/** The parts of a comparison by the engine's names, in the order a reviewer reads them. */
export const PARTS = {
  comments: "Your comments",
  letter: "Response letter",
  audited: "v2 audited",
  claims: "Claims",
  tables: "Tables",
  figures: "Figures",
  numbers: "Numbers, citations and bindings",
  sections: "Sections",
  versions: "Versions",
} as const;
export type PartId = keyof typeof PARTS;
const IDS = Object.keys(PARTS) as PartId[];

/** What the engine marks a finding of the revised version with that the version before had too. */
export const STOOD = "stood in v1";
/** How the codes end that say of a thing only that it did not change. */
const SAME = /-same$/;

export interface Part {
  /** `null` where the app has no words for it. */
  id: PartId | null;
  /** The engine's name for it. */
  name: string;
  /** What is to be read. */
  found: Finding[];
  /** What the version before had too. */
  stood: Finding[];
  /** That in which nothing the engine compared has changed. Of a figure it compares the caption alone. */
  same: Finding[];
}

/** What was found, by its parts: those the app knows first, and each other after them. */
export function partsOf({ findings }: Report): Part[] {
  const all = Map.groupBy(findings, (one) => one.section ?? one.gate);
  const known = IDS.map((id) => ({ id, name: PARTS[id] }));
  const names: ReadonlySet<string> = new Set(known.map((one) => one.name));
  const others = [...all.keys()].filter((name) => !names.has(name));
  return [...known, ...others.map((name) => ({ id: null, name }))].flatMap(({ id, name }) => {
    const here = all.get(name) ?? [];
    if (here.length === 0) return [];
    // A person reads their own comments in the order they wrote them.
    const sorted = id === "comments" ? here : filtered(here, { gate: null, severity: null });
    const isSame = (one: Finding) => SAME.test(one.code);
    const isStood = (one: Finding) => one.mark === STOOD;
    return {
      ...{ id, name, same: sorted.filter(isSame) },
      stood: sorted.filter((one) => !isSame(one) && isStood(one)),
      found: sorted.filter((one) => !isSame(one) && !isStood(one)),
    };
  });
}
