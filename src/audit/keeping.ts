// Where a paper that a journal sent is to be kept, from what the person filled in.

import type { TFunction } from "i18next";
import type { Entries, Filled } from "../commands/form.ts";
import { folderOf, inFolder, pathFrom } from "../commands/paths.ts";
import { pathsIn } from "./audit.ts";
import type { Place } from "./their-folder.ts";

/** What stops it, by the field, or the folder that is to be made. */
export interface Keeping {
  /** What the folder is called: as the person has it, or as the app proposes. */
  name: string;
  folder: string | null;
  wrong: Filled["wrong"];
}

/** The day as 2026-12-31, on this computer's clock. It says nothing of the paper. */
export function dayOf(now: Date): string {
  const two = (number: number) => String(number).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

export function keeping(
  entries: Entries,
  { place, name }: Place,
  t: TFunction,
  now = new Date(),
): Keeping {
  const [paper] = pathsIn(entries.paper);
  const at = pathFrom(place);
  const called = name ?? t("audit.keep.proposed", { day: dayOf(now) });
  const wrong: Filled["wrong"] = {
    ...wrongIn("paper", paper ?? ""),
    ...wrongIn("place", at),
    ...(called.trim() === "" && { name: { kind: "missing" as const } }),
  };
  const isRight = Object.keys(wrong).length === 0;
  return { name: called, folder: isRight ? inFolder(at, called.trim()) : null, wrong };
}

function wrongIn(field: string, path: string): Filled["wrong"] {
  if (path === "") return { [field]: { kind: "missing" } };
  return folderOf(path) === null ? { [field]: { kind: "not-whole" } } : {};
}
