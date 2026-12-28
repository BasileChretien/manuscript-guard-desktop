// What the text of a paper can use: its results and the works it cites, each with how the text writes it
// and what the reader sees there. The list is the engine's, read from the project's files as they are
// saved.

/** The kinds of a result, as the engine names them. */
const KINDS = ["value", "table", "figure", "pointer", "number", "step", "statement"] as const;
export type Kind = (typeof KINDS)[number];

interface Named {
  /** What the engine calls it: `results.age.mean`, or a work's citation key. */
  name: string;
  /** How the text writes it. */
  written: string;
  /** The file that gave it, from the project's folder. */
  file: string | null;
  title: string | null;
}

/** The end of an interval that a value is, and of which value. */
export interface Bounds {
  of: string;
  end: "low" | "high" | null;
  level: string | null;
}

export interface Result extends Named {
  kind: Kind;
  /** What the reader sees there. A step prints nothing, and a table that is not placed yet has no
   * number. */
  shown: string | null;
  /** The script that wrote that file. */
  script: string | null;
  unit: string | null;
  bounds: Bounds | null;
  /** The key of the work it was taken from. */
  work: string | null;
}

export interface Work extends Named {
  kind: "work";
  shown: string;
}

export interface Usable {
  results: ReadonlyMap<string, Result>;
  works: ReadonlyMap<string, Work>;
  /** What the engine says where the project cannot be read. Both lists are empty then. */
  why: string | null;
}

/** The engine's answer, or `null` where any of it cannot be read: a result left out would stand in the
 * text as a code that leads nowhere. */
export function readUsable(said: unknown): Usable | null {
  if (!isObject(said)) return null;
  const { results, works, why = null } = said;
  if (!Array.isArray(results) || !Array.isArray(works) || !isTextOrNone(why)) return null;
  const read = { results: results.map(readResult), works: works.map(readWork) };
  if (!read.results.every((one) => one !== null)) return null;
  if (!read.works.every((one) => one !== null)) return null;
  return { results: byName(read.results), works: byName(read.works), why };
}

function readNamed(one: Record<string, unknown>): Named | null {
  const { name, written, file = null, title = null } = one;
  if (!isText(name) || !isText(written) || !isTextOrNone(file) || !isTextOrNone(title)) return null;
  return { name, written, file, title };
}

function readResult(one: unknown): Result | null {
  if (!isObject(one)) return null;
  const named = readNamed(one);
  const kind = KINDS.find((known) => known === one.kind);
  const { shown, script = null, unit = null, work = null, bounds = null } = one;
  if (!named || !kind || !isTextOrNone(shown)) return null;
  if (!isTextOrNone(script) || !isTextOrNone(unit) || !isTextOrNone(work)) return null;
  const end = bounds === null ? null : readBounds(bounds);
  if (bounds !== null && end === null) return null;
  return { ...named, kind, shown, script, unit, work, bounds: end };
}

function readBounds(one: unknown): Bounds | null {
  if (!isObject(one)) return null;
  const { of, end = null, level = null } = one;
  if (!isText(of) || !isTextOrNone(level)) return null;
  if (end !== null && end !== "low" && end !== "high") return null;
  return { of, end, level };
}

function readWork(one: unknown): Work | null {
  if (!isObject(one)) return null;
  const named = readNamed(one);
  return named && isText(one.shown) ? { ...named, kind: "work", shown: one.shown } : null;
}

const byName = <One extends Named>(all: readonly One[]): ReadonlyMap<string, One> =>
  new Map(all.map((one) => [one.name, one]));
const isObject = (one: unknown): one is Record<string, unknown> =>
  typeof one === "object" && one !== null && !Array.isArray(one);
const isText = (one: unknown): one is string => typeof one === "string";
const isTextOrNone = (one: unknown): one is string | null => one === null || isText(one);
