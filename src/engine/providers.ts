// What the engine says of the AI providers its review panel can ask, and of the models a paper lists
// (`review --providers --json`), by its own schema `review-providers`. The app has no list of its own.

import type { Outcome, Place } from "./client.ts";

/** What a provider's own pages say it does with what it is sent. The sentences are the engine's. */
export interface Terms {
  who: string;
  trains: "yes" | "no" | "depends";
  trained: string;
  kept: string;
  nothing_kept: string;
  mind: string | null;
  pages: { title: string; url: string }[];
  /** The day the pages were read, as 2026-12-24. */
  read: string;
}

export interface NamedKey {
  /** The variable a terminal has the key in. */
  variable: string;
  /** What the engine's own environment has in it. */
  state: "set" | "unset" | "unusable";
}

export interface Provider {
  name: string;
  /** Whether the engine knows it. The others are those a paper adds, whose terms it does not know. */
  builtin: boolean;
  host: string;
  base_url: string;
  key: NamedKey | null;
  terms: Terms | null;
  /** The terms of whom it passes a request on to, where it can. */
  terms_passed_on: Terms | null;
}

/** Where what a model is sent goes. It is `not-known` where the Ollama of this computer did not say
 * whether it runs the model here: never to be shown as staying. */
export type Goes = "this-machine" | "third-party" | "passed-on" | "not-known";

/** A model that reads a paper's panel. */
export interface Reader {
  /** As the paper's settings name it: the provider, a slash and the model. */
  reader: string;
  provider: string;
  model: string;
  goes: Goes;
  /** The same in the engine's words, with why where it is not known. */
  where: string;
  /** Of whoever reads what it is sent, or may where that is not known. Null where the engine knows
   * none. */
  terms: Terms | null;
}

/** What a folder's paper says of who reads it. */
export interface PaperReaders {
  /** The folder of its settings, or null where the folder is in no paper. */
  project: string | null;
  models: Reader[];
  /** Those the engine knows, and those the paper adds. */
  providers: Provider[];
}

const PROVIDERS = "manuscript-guard/review-providers/2";

/** The document a command gave, where it gave one of `schema` and ended with one of `exits`. */
export function documentOf<Read>(outcome: Outcome, schema: string, exits = [0]): Read | null {
  if (outcome.kind !== "done" || !exits.includes(outcome.exit)) return null;
  const { json } = outcome;
  const said = typeof json === "object" && json !== null && "schema" in json ? json.schema : null;
  return said === schema ? (json as Read) : null;
}

/** The providers the engine knows. */
export function providersOf(outcome: Outcome): Provider[] | null {
  const document = documentOf<{ providers: Provider[] }>(outcome, PROVIDERS);
  return document?.providers.filter((one) => one.builtin) ?? null;
}

/** Who reads the paper of the folder the engine was asked in. */
export const paperReadersOf = (outcome: Outcome) => documentOf<PaperReaders>(outcome, PROVIDERS);

/** Where the key of a provider is kept, for one that takes a key. */
export function placeOf({ key, base_url }: Pick<Provider, "key" | "base_url">): Place | null {
  return key && { variable: key.variable, address: base_url };
}

/** One word for a place, to look it up by. */
export const placed = ({ variable, address }: Place) => `${variable} ${address}`;
