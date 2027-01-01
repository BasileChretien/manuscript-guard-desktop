// The revised version of a paper that a journal sent, set beside the version the person read before:
// what the engine is asked, and the parts in which what was found is shown. Which two they are, the
// authors' letter and the person's comments, the engine finds in the paper's folder.

import type { Desk } from "../commands/desk.ts";
import { fieldsOf, filled } from "../commands/form.ts";
import type { Command } from "../engine/capabilities.ts";
import { type Finding, filtered, type Report } from "../findings/findings.ts";
import { OPTION, type Parted, type Wanted } from "./audit.ts";
import { filesIn, type Held } from "./held.ts";

/** The arguments of the engine's `compare` this page knows by name. */
export const COMPARED = {
  /** Those it gives by itself. The first is the folder. */
  given: ["old", "json", OPTION.draft],
  /** Those the engine finds in the folder. */
  found: ["new", "response", "comments"],
  /** It would put the findings in a file, where the app does not read them. */
  left: ["out"],
} as const;

/** The steps of a comparison the app has words for. */
export const COMPARE_STEPS = [
  ...["versions", "differences", "before", "after", "letter", "comments", "written"],
] as const;

/** The fields of `compare` that the page asks for: what an engine may have beside those it knows. */
export function partedAgain(command: Command): Parted {
  const known: readonly string[] = Object.values(COMPARED).flat();
  return { first: [], others: fieldsOf(command).filter((one) => !known.includes(one.name)) };
}

/** The comparison of the last two versions, or what stops it. It runs in the paper's folder, and sends
 * nothing. */
export function askedAgain(command: Command, desk: Desk, held: Held): Wanted {
  const { folder } = held;
  const { values, wrong } = filled(command, { ...desk.of(command).entries, old: folder });
  const papers = filesIn(held);
  const [paper] = papers;
  const [before] = filesIn(held, 1);
  if (paper === undefined || before === undefined || Object.keys(wrong).length > 0) {
    return { wrong, audit: null };
  }
  const what = { paper, papers, before, theirs: folder, folder, whose: "theirs" } as const;
  return { wrong, audit: { values, ...what, sends: false, tells: false, files: ["draft"] } };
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
