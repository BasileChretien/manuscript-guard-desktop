// What a build did, as the engine's `build --json` says it (its build.schema.json, to which
// `tests/contract` holds what is read here). Whether the paper can be sent is the engine's
// `sendable`, and never its `ok`: a paper whose checks fail is built with exit status 0.

import { isObject, isText } from "../findings/findings.ts";

/** What the files are that a build makes, the paper first. */
export const KINDS = [
  "manuscript",
  "supplement",
  "box",
  "annotated",
  "marked-up",
  "latex-source",
  "code-links",
  "checker-page",
] as const;
export type Kind = (typeof KINDS)[number];

/** A file the build made. */
export interface Made {
  path: string;
  /** `null` where the app has no word for it. */
  kind: Kind | null;
  /** The ending of its name, or `folder`. */
  format: string;
  /** Whether the checks passed on what it was made from. */
  checked: boolean;
}

/** The copy of a Word file that was changed since it was built, or may have been. */
export interface Copied {
  path: string;
  /** Whether the engine's `import` can bring its edits into the project, and whether only by force:
   * what it was built from has changed since. */
  importable: boolean;
  force: boolean;
  /** All of this in the engine's words. */
  says: string;
}

export interface Told {
  sendable: boolean;
  /** Whether the checks were made, and so what they found is said too. */
  isChecked: boolean;
  /** Each reason not to send it, and there is one wherever it is not `sendable`. */
  against: string[];
  /** What a person does, or has to know, before it is sent. */
  before: string[];
  /** Why the citations are plain text where nobody asked for that. */
  plain: string | null;
  /** In the order of `KINDS`. */
  built: Made[];
  copied: Copied[];
  instead: Instead[];
}

/** What would work where the build stopped, or would in one case alone, which the engine then says. */
export interface Instead {
  says: string;
  /** The arguments for it, beside those the build had. */
  values: Record<string, unknown>;
}

/** What the engine said, or `null` where any of it cannot be read: a reason left out would be one the
 * person is never told of. */
export function readTold(json: unknown): Told | null {
  if (!isObject(json)) return null;
  const { sendable, error, mode_why: plain, stage } = json;
  const built = every(json.built, readMade);
  const copied = every(json.kept, readCopied);
  const against = every(json.not_sendable, readSaid);
  const before = every(json.before_sending, readSaid);
  const instead = error === null ? [] : every(isObject(error) && error.instead, readInstead);
  if (!built || !copied || !against || !before || !instead) return null;
  if (typeof sendable !== "boolean" || sendable !== (against.length === 0)) return null;
  if (plain !== null && !isText(plain)) return null;
  if (stage !== null && !isText(stage)) return null;
  const place = ({ kind }: Made) => (kind === null ? KINDS.length : KINDS.indexOf(kind));
  return {
    isChecked: stage !== null,
    ...{
      sendable,
      against: [...new Set(against)],
      before: [...new Set(before)],
      plain,
      copied,
      instead,
    },
    built: built.toSorted((one, other) => place(one) - place(other)),
  };
}

export type Read<Item> = (one: Record<string, unknown>) => Item | null;

/** All of a list, or `null` where one of it cannot be read. */
export function every<Item>(list: unknown, read: Read<Item>): Item[] | null {
  if (!Array.isArray(list)) return null;
  const all = list.map((one) => (isObject(one) ? read(one) : null));
  return all.every((one) => one !== null) ? all : null;
}

export const readSaid: Read<string> = ({ says }) => (isText(says) ? says : null);

export const readInstead: Read<Instead> = ({ says, values }) =>
  isText(says) && isObject(values) ? { says, values } : null;

const readMade: Read<Made> = ({ path, kind, format, checked }) =>
  isText(path) && isText(kind) && isText(format) && typeof checked === "boolean"
    ? { path, kind: KINDS.find((one) => one === kind) ?? null, format, checked }
    : null;

export const readCopied: Read<Copied> = ({ copy: path, importable, force, says }) =>
  isText(path) && isText(says) && typeof importable === "boolean" && typeof force === "boolean"
    ? { path, importable, force, says }
    : null;
