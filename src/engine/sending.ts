// What a review panel would send, to whom, how much and on what terms, as the engine says it
// (`review --run --dry-run --json`), by its own schema `review-sending`.

import type { Outcome } from "./client.ts";
import { documentOf, type NamedKey, type Terms } from "./providers.ts";

/** One provider, and all the calls it would be sent. */
export interface Recipient {
  provider: string;
  /** False for one the paper adds, at an address its author chose. */
  builtin: boolean;
  host: string;
  base_url: string;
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
  /** The requests laid out for a person to read: a file of the project. */
  as_text: string | null;
  reply: { said: string[] };
  /** Why a run would send nothing, whatever the person says. */
  stops: string[];
  /** Stands for every request above. A run given it sends nothing else. */
  fingerprint: string;
}

export const sendingOf = (outcome: Outcome) =>
  documentOf<Sending>(outcome, "manuscript-guard/review-sending/1");
