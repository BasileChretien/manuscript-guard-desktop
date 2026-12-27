// What a review panel would send, to whom, how much and on what terms, as the engine says it
// (`review --run --dry-run --json`), by its own schema `review-sending`.

import type { Outcome, Place } from "./client.ts";
import { documentOf, type Goes, type NamedKey, placed, placeOf, type Terms } from "./providers.ts";

/** One provider, and all the calls it would be sent. */
export interface Recipient {
  provider: string;
  /** False for one the paper adds, at an address its author chose. */
  builtin: boolean;
  host: string;
  base_url: string;
  goes: Goes;
  /** Where its calls go, in the engine's words. */
  where: string;
  calls: number;
  bytes: number;
  key: NamedKey | null;
  terms: Terms | null;
}

export interface Pairing {
  reviewer: string;
  reader: string;
}

export interface Sending {
  /** The project's folder. */
  project: string;
  /** Whether it is the analysis plan that is sent, and not the paper. */
  design: boolean;
  round: number;
  panel: { path: string; exists: boolean };
  reviewers: { id: string; role: string }[];
  models: string[];
  one_each: boolean;
  /** Readings that are there already, and are not asked for again. */
  already_filed: number;
  left_out: Pairing[];
  waiting: Pairing[];
  sends: {
    files: { name: string; note: string }[];
    from_paper: string;
    from_panel: string;
    bindings_without_value: number;
    not_sent: string[];
  };
  to: Recipient[];
  size: { calls: number; largest_tokens: number; bytes: number };
  calls: (Pairing & { goes: Goes })[];
  /** The requests laid out for a person to read: a file of the project. */
  as_text: string | null;
  reply: { said: string[] };
  /** Why a run would send nothing, whatever the person says. */
  stops: string[];
  /** Stands for every request above. A run given it sends nothing else. Null where there is none. */
  fingerprint: string | null;
}

/** Exit status 1 is a document too: nothing is left to send, and the round waits for somebody. */
export const sendingOf = (outcome: Outcome) =>
  documentOf<Sending>(outcome, "manuscript-guard/review-sending/2", [0, 1]);

/** Those a yes would send something to. Last is what a person has most to look at: one the engine
 * does not know, whose name and address the paper's author chose. */
export function askedOf({ to }: Sending): Recipient[] {
  const asked = to.filter((one) => one.calls > 0);
  return [...asked.filter((one) => one.builtin), ...asked.filter((one) => !one.builtin)];
}

/** Whether Ollama has yet to say where one of the models runs. The engine then sends nothing at all. */
export const isUntold = ({ calls }: Sending): boolean =>
  calls.some((one) => one.goes === "not-known");

const callsOf = ({ calls }: Sending, { provider }: Recipient) =>
  calls.filter((one) => one.reader.startsWith(`${provider}/`));

/** The same of the models of one provider. The provider's own `goes` does not say it where another of
 * its models leaves: the engine then says of the provider that it passes on. */
export const isUntoldOf = (sending: Sending, to: Recipient): boolean =>
  callsOf(sending, to).some((one) => one.goes === "not-known");

/** The models of a provider that would be asked, as the paper names them. */
export const modelsOf = (sending: Sending, to: Recipient): string[] => [
  ...new Set(callsOf(sending, to).map((one) => one.reader)),
];

/** The key a provider takes. What the engine's environment holds counts only for a provider the
 * engine knows: the paper's author chose the variable of any other, and it can be one that holds
 * something else of the person's. */
export const keyOf = ({ builtin, key }: Recipient): NamedKey | null =>
  key && (builtin ? key : { ...key, state: "unset" });

/** Where the keys of these are kept, each place once: the engine takes no key twice. */
export function placesOf(recipients: readonly Recipient[]): Place[] {
  const places = recipients.flatMap((one) => placeOf(one) ?? []);
  return [...new Map(places.map((place) => [placed(place), place])).values()];
}
