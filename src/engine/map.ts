// The app's map: what it lists of the engine, and how it shows each. The engine's `parity` holds it
// to what the engine has.

/** The kinds of name the engine keeps apart, since a name can be in two of them. */
export const KINDS = ["commands", "gates", "features", "codes", "code_prefixes"] as const;
export type Kind = (typeof KINDS)[number];

export interface Listed {
  name: string;
  /** By a screen of its own, or by the one drawn from the engine's description. */
  shows: "screen" | "generic";
}

export type AppMap = { engine: string } & Record<Kind, Listed[]>;

export interface Named {
  kind: Kind;
  name: string;
}

export interface Parity {
  /** What the engine has and the map does not list. */
  missing: Named[];
  /** What the map lists and the engine has not. */
  unknown: Named[];
}
