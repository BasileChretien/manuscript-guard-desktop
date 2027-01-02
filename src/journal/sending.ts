// What a model would be sent to read a journal's pages, to whom, how much and on what terms, as the engine
// says it (`journal --propose --dry-run --json`), by its own schema `journal-sending`. It is one request, and
// nothing of the paper is in it.

import type { Outcome } from "../engine/client.ts";
import { documentOf } from "../engine/providers.ts";
import type { Recipient } from "../engine/sending.ts";

export interface Sending {
  /** The project's folder. */
  project: string;
  /** The journal's rules, by the name `paper.yaml` has for them. */
  journal: string;
  article_type: string;
  model: string;
  /** The pages whose whole text is sent. */
  pages: { path: string; sha256: string; bytes: number }[];
  /** In the engine's words. */
  sends: { what: string[]; not_sent: string[] };
  to: Omit<Recipient, "calls" | "bytes">;
  size: { bytes: number; tokens: number };
  reply: { said: string[] };
  /** The request laid out for a person to read: a file of the project. */
  request: { as_text: string };
  /** The reading that answers this very request already, which is then not sent again. */
  on_file: string | null;
  /** Whether `paper.yaml` says that the data's custodian restricts sending, which does not stop this. */
  custodian: boolean;
  /** Why a run would send nothing, whatever the person says. */
  stops: string[];
  /** Stands for the request and where it goes. A run given it sends nothing else. */
  fingerprint: string | null;
}

export const sendingOf = (outcome: Outcome) =>
  documentOf<Sending>(outcome, "manuscript-guard/journal-sending/1");

/** Whom it goes to, as the panel has its own. */
export const recipientOf = ({ to, size: { bytes } }: Sending): Recipient => ({
  ...{ ...to, calls: 1, bytes },
});
