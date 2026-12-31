// A submission pack, as the engine's `submit --json` says it (its submit.schema.json, to which
// `tests/contract` holds what is read here). Whether there is one is its `pack`, and never its `ok`.

import {
  type Copied,
  every,
  type Instead,
  type Read,
  readCopied,
  readInstead,
  readSaid,
} from "../build/told.ts";
import { isObject, isText } from "../findings/findings.ts";

/** What the files of a pack are, in the order the page has them: what is read first, then what goes
 * with it, and the list of them all. */
export const KINDS = [
  "manuscript",
  "marked-up",
  "supplement",
  "box",
  "title-page",
  "credit-statement",
  "declarations",
  "abstract",
  "covering-letter",
  "response-letter",
  "journal-checklist",
  "reporting",
  "figure",
  "alternative-text",
  "coauthor-verification",
  "latex-source",
  "manifest",
] as const;
export type Kind = (typeof KINDS)[number];

/** A file of the pack. */
export interface Packed {
  /** Its name in the pack's folder, with a `/` before each part of it. */
  name: string;
  path: string;
  /** `null` where the app has no word for it. */
  kind: Kind | null;
}

export interface Pack {
  folder: string;
  /** Whether the checks passed on what it was made from. One for which they did not is not to be sent. */
  isChecked: boolean;
  /** In the order of `KINDS`. */
  files: Packed[];
}

export interface Told {
  /** Whether the engine ended with no error. */
  isOk: boolean;
  /** Whether the checks were made, and so what they found is said too. */
  isChecked: boolean;
  /** The one that was made. */
  pack: Pack | null;
  /** Where none was made, the folder of the one that an earlier run left. */
  earlier: string | null;
  /** Why it stopped, before it made a pack or after. */
  error: string | null;
  instead: Instead[];
  /** What a pack holds and this one does not, with why. */
  absent: string[];
  /** What a person does, or has to know, before it is sent. */
  before: string[];
  /** Why the citations are plain text where nobody asked for that. */
  plain: string | null;
  copied: Copied[];
}

/** What the engine said, or `null` where any of it cannot be read: what is left out would be something
 * the person is never told of. */
export function readPacked(json: unknown): Told | null {
  if (!isObject(json)) return null;
  const { ok: isOk, stage, earlier_pack: earlier, mode_why: plain, error } = json;
  const pack = json.pack === null ? null : readPack(json.pack);
  const absent = every(json.not_packed, readSaid);
  const before = every(json.before_sending, readSaid);
  const copied = every(json.kept, readCopied);
  const why = error === null ? null : readError(error);
  if (pack === undefined || why === undefined || !absent || !before || !copied) return null;
  if (typeof isOk !== "boolean" || (pack === null && why === null)) return null;
  if (!isSaid(stage) || !isSaid(earlier) || !isSaid(plain)) return null;
  return {
    ...{ isOk, isChecked: stage !== null, pack, earlier, plain, copied },
    ...{ error: why?.says ?? null, instead: why?.instead ?? [] },
    ...{ absent: [...new Set(absent)], before: [...new Set(before)] },
  };
}

/** Whether it is a sentence or a name, or `null`, by which the engine says that there is none. */
const isSaid = (one: unknown): one is string | null => one === null || isText(one);

/** `undefined` where it cannot be read. */
function readPack(one: unknown): Pack | undefined {
  if (!isObject(one) || !isText(one.folder) || typeof one.checked !== "boolean") return undefined;
  const files = every(one.files, readFile);
  if (!files || files.length === 0) return undefined;
  const place = ({ kind }: Packed) => (kind === null ? KINDS.length : KINDS.indexOf(kind));
  return {
    ...{ folder: one.folder, isChecked: one.checked },
    files: files.toSorted((first, second) => place(first) - place(second)),
  };
}

const readFile: Read<Packed> = ({ name, path, kind }) =>
  isText(name) && isText(path) && isText(kind)
    ? { name, path, kind: KINDS.find((one) => one === kind) ?? null }
    : null;

/** `undefined` where it cannot be read. */
function readError(one: unknown): { says: string; instead: Instead[] } | undefined {
  if (!isObject(one) || !isText(one.says)) return undefined;
  const instead = every(one.instead, readInstead);
  return instead ? { says: one.says, instead } : undefined;
}
