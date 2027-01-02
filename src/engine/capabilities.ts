// What the engine says it can do. Its document has a number for its shape: the app draws nothing
// from a document whose number it does not know.

/** The number of the document's shape this app reads. */
export const KNOWN_VERSION = 1;

/** An argument of a command, as the engine describes it (its docs/serve.md, "Arguments"). */
export interface Argument {
  type: "boolean" | "integer" | "number" | "string" | "array";
  description?: string;
  enum?: string[];
  items?: {
    type: string;
    enum?: string[];
    "x-kind"?: string;
    /** The limits of each number of a list. */
    minimum?: number;
    maximum?: number;
  };
  minItems?: number;
  maxItems?: number;
  /** The limits of a number. */
  minimum?: number;
  maximum?: number;
  default?: unknown;
  /** How it is written: an option, with the value a flag gives when it is written, or a position. */
  "x-argv": { option: string; sets?: unknown; each?: boolean } | { position: number };
  "x-kind"?: string;
  /** What a path is: a file that is read, a folder, a file to be written, or either of two. */
  "x-path"?: string[];
  /** What an option that can be given without its value then means. */
  "x-const"?: unknown;
  /** A default in words, where it is no value. */
  "x-default"?: string;
}

/** That an argument is given, or given as one of these values. */
export interface Condition {
  argument: string;
  among?: string[];
}

/** What a command may do beyond the paper's folder, or in a person's name, where every `when` holds
 * and no `unless` does. */
export interface Effect {
  kind: string;
  /** What it does, in a sentence for the person who is asked. */
  says: string;
  when: Condition[];
  unless: Condition[];
  /** The argument that gives the person's yes, where the command asks for one itself. */
  yes: string | null;
}

export interface Command {
  name: string;
  group: string;
  daily: boolean;
  help: string;
  description: string;
  arguments: {
    type: "object";
    properties: Record<string, Argument>;
    additionalProperties: boolean;
    required?: string[];
    /** The arguments that cannot be given together. */
    "x-exclusive"?: string[][];
  };
  /** `null` where the engine says nothing of what it may do, which an older one never does. */
  effects?: Effect[] | null;
  /** The arguments whose effect it does not say. */
  undeclared?: string[];
  output: { json: boolean; schemas: string[] };
  features: string[];
}

/** A stage of the work on a paper, under which the engine puts its features. */
export interface WorkStage {
  id: string;
  title: string;
  says: string;
}

export interface Capabilities {
  engine: string;
  work_stages: WorkStage[];
  commands: Command[];
  gates: Gate[];
  features: { id: string; stage: string; commands?: string[] }[];
  codes: { code: string; route?: Route | null }[];
  /** What answers the codes that begin so and are not listed by themselves. */
  code_prefixes: { prefix: string; route?: Route | null }[];
}

/** A group of checks, and what they hold the paper to. */
export interface Gate {
  id: string;
  says?: string;
}

/** What answers a finding: a skill, for an agent, and a command, with its first words. */
export interface Route {
  skill: string | null;
  command: string[] | null;
  /** Who may settle it: an agent, or only a named person. */
  who?: string;
}

/** What answers findings of this code, where the engine says it: by the whole code, or else by the
 * longest beginning it has. */
export function routeOf(code: string, { codes, code_prefixes }: Capabilities): Route | null {
  const said =
    codes.find((one) => one.code === code) ??
    code_prefixes
      .filter((one) => code.startsWith(one.prefix))
      .toSorted((one, other) => other.prefix.length - one.prefix.length)[0];
  return said?.route ?? null;
}

export type Taken =
  | { kind: "accepted"; capabilities: Capabilities }
  | { kind: "unknown-version"; engine: string | null; version: number | null }
  /** The number is known and the shape is not: `where` names the first field that is wrong. */
  | { kind: "malformed"; where: string };

/** The lists the app reads, each with the field that names one of its items. */
const LISTS = {
  commands: "name",
  gates: "id",
  features: "id",
  codes: "code",
  code_prefixes: "prefix",
  work_stages: "id",
} as const;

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
