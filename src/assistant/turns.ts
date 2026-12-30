// What was said in a conversation, as the page shows it: what the person said, then the model's words and
// each use it made of a tool, in the order they came.

import type { Ended, TurnEvent } from "../engine/assistant.ts";
import type { Proposal } from "../engine/proposed.ts";

/** One use the model made of a tool. */
export interface Use {
  kind: "tool";
  call: string;
  tool: string;
  /** What the model gave it, or null where that could not be read. */
  given: object | null;
  /** The command it waits for, where it does. */
  waits: string | null;
  answer: {
    failed: boolean;
    line: string | null;
    /** All that the model was given of it. */
    text: string;
    found: readonly string[];
    /** The change it proposed, where it is the tool for that. */
    proposal: Proposal | "unreadable" | null;
  } | null;
}

/** `model` is the one it is of: a turn can go on with another. */
export type Piece = ({ kind: "words"; text: string } | Use) & { model: string };

export type Ending =
  | Pick<Ended, "how" | "why" | "kind" | "waits">
  /** The engine stopped, or failed over it, at a moment nobody knows: it can have been sent. */
  | { how: "lost" }
  | { how: "not-known"; why: string };

export interface Turn {
  said: string;
  /** The model that answers, or was the last to. */
  model: string;
  pieces: readonly Piece[];
  /** The tokens of all its requests and answers, as far as the provider counted them. */
  sent: number | null;
  received: number | null;
  /** Null while it is under way. */
  ended: Ending | null;
  /** Not null where the last words are half of an answer that begins again: what came of the new one,
   * which takes their place once there is a word in it. */
  anew: string | null;
}

export const begun = (said: string, model: string): Turn => ({
  said,
  model,
  pieces: [],
  sent: null,
  received: null,
  ended: null,
  anew: null,
});

/** The same turn, that goes on with nothing more said. The model begins its answer again, and it can be
 * another one than before. */
export const resumed = (turn: Turn, model: string): Turn => ({
  ...turn,
  model,
  ended: null,
  anew: turn.pieces.at(-1)?.kind === "words" ? "" : null,
});

/** Whether a turn that ended can go on. */
export const waits = ({ ended }: Turn): boolean =>
  ended !== null && "waits" in ended && ended.waits;

export function heard(turn: Turn, event: TurnEvent): Turn {
  switch (event.event) {
    case "words":
      return withWords(turn, event.text);
    case "tool-asked": {
      const { call, tool, given } = event;
      const use: Use = { kind: "tool", call, tool, given, waits: null, answer: null };
      return { ...turn, pieces: [...turn.pieces, { ...use, model: turn.model }], anew: null };
    }
    case "tool-waits":
      return inUse(turn, event.call, { waits: event.command });
    case "tool-begins":
      return inUse(turn, event.call, { waits: null });
    case "tool-answered": {
      const { failed, line, text, found, proposal } = event;
      const answer = { failed, line: line?.text ?? null, text, found, proposal };
      return inUse(turn, event.call, { waits: null, answer });
    }
    case "counted":
      return {
        ...turn,
        sent: added(turn.sent, event.sent),
        received: added(turn.received, event.received),
      };
  }
}

function withWords(turn: Turn, text: string): Turn {
  const { pieces, anew, model } = turn;
  const last = pieces.at(-1);
  if (anew !== null) {
    const now = anew + text;
    if (now.trim() === "") return { ...turn, anew: now };
    const words: Piece = { kind: "words", text: now, model };
    return { ...turn, pieces: [...pieces.slice(0, -1), words], anew: null };
  }
  if (last?.kind !== "words") {
    return { ...turn, pieces: [...pieces, { kind: "words", text, model }] };
  }
  return { ...turn, pieces: [...pieces.slice(0, -1), { ...last, text: last.text + text }] };
}

/** Changes the use an event is about. A server can give the same name to a later one, so it is the last
 * of that name. */
function inUse(turn: Turn, call: string, change: Partial<Use>): Turn {
  const at = turn.pieces.findLastIndex((one) => one.kind === "tool" && one.call === call);
  if (at < 0) return turn;
  return {
    ...turn,
    pieces: turn.pieces.map((one, which) => (which === at ? { ...one, ...change } : one) as Piece),
  };
}

const added = (before: number | null, more: number | null): number | null =>
  more === null ? before : (before ?? 0) + more;
