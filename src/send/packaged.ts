// What a deposit of the data and the code holds, as the engine's `package --json` says it (its
// packaging.schema.json, to which `tests/contract` holds what is read here), of one that it would make
// or has made. Whether there is a file is its `written`, and never its `ok`.

import { every, type Read } from "../build/told.ts";
import type { Outcome } from "../engine/client.ts";
import { type Finding, isNumber, isObject, isText, readFinding } from "../findings/findings.ts";

/** A file in it, and why it is there. */
export interface Put {
  path: string;
  why: string;
  bytes: number;
}

/** Something of the project that stays out of it, and why. */
export interface Withheld {
  path: string;
  why: string;
}

/** What an analysis read. */
export interface Input {
  path: string;
  isIn: boolean;
  /** One word for why, in the engine's names. */
  code: string;
  why: string;
  /** Whether it is the person's to say that it goes in. */
  isAskable: boolean;
  /** Whether `package.share` lists it now. */
  isShared: boolean;
  /** `null` where the analysis did not record it. */
  bytes: number | null;
}

export interface Packaged {
  isOk: boolean;
  isWritten: boolean;
  /** Whether the checks were made and passed, or `null` where it stopped before them. */
  isChecked: boolean | null;
  /** The one file to deposit. */
  archive: string;
  files: readonly Put[];
  withheld: readonly Withheld[];
  inputs: readonly Input[];
  /** What `paper.yaml` says under `package`. */
  licence: readonly string[];
  request: string | null;
  doi: string | null;
  /** Why it stopped, where no finding says it. */
  error: string | null;
  /** What keeps it from being made, and what there is to look at. */
  stops: readonly Finding[];
  others: readonly Finding[];
}

/** What the engine said of one, or `null` where any of it cannot be read: what is left out would be a file
 * that the person deposits and was not told of. */
export function packagedOf(outcome: Outcome): Packaged | null {
  return outcome.kind === "done" && outcome.exit <= 2 ? readPackaged(outcome.json) : null;
}

export function readPackaged(json: unknown): Packaged | null {
  if (!isObject(json)) return null;
  const { ok, written, checked, archive, request, doi } = json;
  const files = every(json.files, readPut);
  const withheld = every(json.withheld, readWithheld);
  const inputs = every(json.inputs, readInput);
  const licence = Array.isArray(json.licence) && json.licence.every(isText) ? json.licence : null;
  const findings = every(json.findings, readFinding);
  const error = json.error === null ? null : saysOf(json.error);
  if (!files || !withheld || !inputs || !licence || !findings || error === undefined) return null;
  if (typeof ok !== "boolean" || typeof written !== "boolean" || !isText(archive)) return null;
  if (checked !== null && typeof checked !== "boolean") return null;
  if (!isTextOrNull(request) || !isTextOrNull(doi)) return null;
  const stops = findings.filter(({ severity }) => severity === "fail");
  // It would be a file that nothing keeps from being made, and is not.
  if (!ok && stops.length === 0 && error === null && checked !== false) return null;
  return {
    ...{ isOk: ok, isWritten: written, isChecked: checked, archive, files, withheld, inputs },
    ...{ licence, request, doi, error, stops },
    others: findings.filter((one) => !stops.includes(one)),
  };
}

const isTextOrNull = (one: unknown): one is string | null => one === null || isText(one);

/** `undefined` where it cannot be read. */
const saysOf = (one: unknown): string | undefined =>
  isObject(one) && isText(one.says) ? one.says : undefined;

const readPut: Read<Put> = (one) =>
  isText(one.path) && isText(one.why) && isNumber(one.bytes)
    ? { path: one.path, why: one.why, bytes: one.bytes }
    : null;

const readWithheld: Read<Withheld> = ({ path, why }) =>
  isText(path) && isText(why) ? { path, why } : null;

const readInput: Read<Input> = (one) => {
  const { path, included, code, why, shareable, shared, bytes } = one;
  if (!isText(path) || !isText(code) || !isText(why)) return null;
  if (typeof included !== "boolean" || typeof shareable !== "boolean") return null;
  if (typeof shared !== "boolean" || (bytes !== null && !isNumber(bytes))) return null;
  return { path, isIn: included, code, why, isAskable: shareable, isShared: shared, bytes };
};
