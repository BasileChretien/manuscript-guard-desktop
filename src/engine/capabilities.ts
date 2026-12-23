// What the engine says it can do. Its document has a number for its shape: the app draws nothing
// from a document whose number it does not know.

/** The number of the document's shape this app reads. */
export const KNOWN_VERSION = 1;

export interface Capabilities {
  engine: string;
  commands: { name: string }[];
  gates: { id: string }[];
  features: { id: string }[];
  codes: { code: string }[];
}

export type Taken =
  | { kind: "accepted"; capabilities: Capabilities }
  | { kind: "unknown-version"; engine: string | null; version: number | null }
  /** The number is known and the shape is not: `where` names the first field that is wrong. */
  | { kind: "malformed"; where: string };

/** The lists the app reads, each with the field that names one of its items. */
const LISTS = { commands: "name", gates: "id", features: "id", codes: "code" } as const;

export function accept(document: unknown): Taken {
  const given = isObject(document) ? document : {};
  const version = typeof given.version === "number" ? given.version : null;
  const engine = typeof given.engine === "string" ? given.engine : null;
  if (version !== KNOWN_VERSION) return { kind: "unknown-version", engine, version };
  if (engine === null) return { kind: "malformed", where: "engine" };
  for (const [list, name] of Object.entries(LISTS)) {
    const items = given[list];
    const whole =
      Array.isArray(items) && items.every((one) => isObject(one) && typeof one[name] === "string");
    if (!whole) return { kind: "malformed", where: list };
  }
  return { kind: "accepted", capabilities: given as unknown as Capabilities };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
