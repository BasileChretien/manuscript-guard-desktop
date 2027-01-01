// The engine's assistant: its requests, what it answers and what it tells meanwhile (its docs/serve.md,
// "The assistant"). This is the one place that knows them, but for those about a change it proposes
// (`proposed.ts`). What the engine gives in another shape than its schemas say is not read at all.

import type { Capabilities } from "./capabilities.ts";
import type { EngineClient, Place, Talked } from "./client.ts";
import { PROPOSING, type Proposal, readProposal } from "./proposed.ts";
import type { Goes, Terms } from "./providers.ts";

const REQUESTS = {
  ask: "assistant/ask",
  askLetter: "assistant/ask-letter",
  begin: "assistant/begin",
  turn: "assistant/turn",
  stop: "assistant/stop",
  end: "assistant/end",
} as const;

/** Who is sent what a conversation holds. */
export interface To {
  provider: string;
  /** False for one the paper adds, at an address its author chose. */
  builtin: boolean;
  host: string;
  base_url: string;
  goes: Goes;
  /** The same in the engine's words. */
  where: string;
  key: { variable: string } | null;
  terms: Terms | null;
}

/** What a conversation may send, and what a yes to it is given as. */
export interface Sending {
  /** The project's folder. */
  project: string;
  /** The provider, a slash and the model. */
  model: string;
  to: To;
  /** `holds` is what a kind holds that its name does not say. A yes is to that too, so the person is
   * shown it with the kind. */
  sends: { kind: string; says: string; holds: string | null }[];
  /** What does not go, by whose word, and why. */
  left_out: { kind: string; says: string; by: "person" | "custodian"; why: string }[];
  can_leave_out: string[];
  never: string[];
  /** What the code can hold that nobody meant to send, where code goes. */
  mind: string | null;
  /** How often the person is asked. */
  asked: string;
  /** Whether the model can use tools, as far as it is known beforehand. */
  tools: "yes" | "no" | "not-known";
  /** Why nothing may be sent, whatever the person says. */
  stops: string[];
  fingerprint: string | null;
}

/** The same for the journal's letter of one round. */
export interface Letter {
  project: string;
  model: string;
  to: To;
  round: number;
  sends: string;
  mind: string;
  asked: string;
  stops: string[];
  fingerprint: string | null;
}

const SENDING = "manuscript-guard/assistant-sending/1";
const LETTER = "manuscript-guard/assistant-letter/1";
const RESPOND = "manuscript-guard/respond/1";

/** What a turn tells as it comes. `call` is the same in each event of one use of a tool. */
export type TurnEvent =
  | { event: "words"; text: string }
  | { event: "tool-asked"; call: string; tool: string; given: object | null }
  | { event: "tool-waits"; call: string; command: string }
  | { event: "tool-begins"; call: string }
  | {
      event: "tool-answered";
      call: string;
      tool: string;
      /** Whether it did not run, or could not do what it was asked. */
      failed: boolean;
      /** What was read, in a few words. */
      line: { text: string } | null;
      /** All that the model is given of it, and so all that leaves the computer. */
      text: string;
      /** What `screen` found in words that somebody else wrote. */
      found: string[];
      /** The change to the text that it proposes to the person, where it is the tool for that. One that
       * the app cannot read is not to be shown as if it could. */
      proposal: Proposal | "unreadable" | null;
    }
  /** The tokens of one request and of its answer, as the provider counts them. */
  | { event: "counted"; sent: number | null; received: number | null };

export const HOWS = [
  "answered",
  "stopped",
  "steps",
  "cut-short",
  "declined",
  "no-tools",
  "refused",
  "failed",
] as const;

/** How a turn ended. Of `refused` nothing was sent. */
export interface Ended {
  how: (typeof HOWS)[number];
  why: string;
  /** Which refusal or failure it was. The engine can add one, which is then said by `why`. */
  kind: string;
  steps: number;
  /** Whether something was said that has no answer yet, from which a turn can go on. */
  waits: boolean;
}

/** What is given with every turn: the engine keeps none of it. */
export interface Asked {
  conversation: string;
  model: string;
  /** What the person says, or null to go on where the last turn ended. */
  said: string | null;
  agreed: string;
  leave_out: readonly string[];
  letters: readonly { round: number; agreed: string }[];
  keys: readonly Place[];
}

/** What the engine gave, read, or why there is none. */
export type Got<Value> =
  | { kind: "given"; value: Value }
  | Exclude<Talked, { kind: "given" }>
  /** It answered in a shape this app does not know. */
  | { kind: "unreadable" };

/** The engine's code for a request, or a paper, that it cannot read. */
export const UNREADABLE = -32602;
/** And for a turn asked for while another is under way. */
export const UNDER_WAY = -32001;
/** And for a folder marked as somebody else's paper, which no assistant is given. */
export const NOT_THEIRS = -32006;
/** Each is answered before anything is sent. */
const BEFORE: readonly number[] = [UNREADABLE, UNDER_WAY, NOT_THEIRS];

/** Whether nothing was sent, by why there is no answer to a turn. An engine that stopped, or that
 * failed over it, can have sent it. */
export const isUnsent = (got: Exclude<Got<unknown>, { kind: "given" }>): boolean =>
  got.kind === "unsent" || (got.kind === "refused" && BEFORE.includes(got.code));

/** The names of the assistant's tools, as a person reads them, or null where the engine has none. */
export function toolsOf(capabilities: Capabilities): ReadonlyMap<string, string> | null {
  const { assistant } = capabilities as { assistant?: unknown };
  if (!isObject(assistant) || !Array.isArray(assistant.requests)) return null;
  const { requests, tools } = assistant;
  const needed = [...Object.values(REQUESTS), ...Object.values(PROPOSING)];
  if (!needed.every((one) => requests.includes(one))) return null;
  const named = Array.isArray(tools) ? tools.filter(isObject) : [];
  return new Map(named.map((one) => [String(one.name), String(one.title)]));
}

export class AssistantCalls {
  readonly #engine: Pick<EngineClient, "talk">;

  constructor(engine: Pick<EngineClient, "talk">) {
    this.#engine = engine;
  }

  /** What a conversation with this model may send. Nothing is sent by asking. */
  ask(folder: string, model: string, leave_out: readonly string[]): Promise<Got<Sending>> {
    return this.#got(REQUESTS.ask, { folder, model, leave_out }, documentOf<Sending>(SENDING));
  }

  askLetter(folder: string, model: string, round: number): Promise<Got<Letter>> {
    return this.#got(REQUESTS.askLetter, { folder, model, round }, documentOf<Letter>(LETTER));
  }

  /** Begins a conversation, and gives its name. */
  begin(folder: string, model: string): Promise<Got<string>> {
    return this.#got(REQUESTS.begin, { folder, model }, (given) =>
      typeof given.conversation === "string" ? given.conversation : null,
    );
  }

  /** One turn, which tells what it does until it has ended. */
  turn({ keys, ...asked }: Asked, on: (event: TurnEvent) => void): Promise<Got<Ended>> {
    // With no key to add, the message is one that the shell passes on as it is.
    const params = { ...asked, ...(keys.length > 0 && { keys }) };
    return this.#got(REQUESTS.turn, params, endedOf, (event) => {
      if (isEvent(event)) on(event.event === "tool-answered" ? withProposal(event) : event);
    });
  }

  /** Stops the turn under way, which then ends as `stopped`. */
  stop(conversation: string): void {
    void this.#engine.talk(REQUESTS.stop, { conversation });
  }

  /** Has the engine forget a conversation. */
  end(conversation: string): void {
    void this.#engine.talk(REQUESTS.end, { conversation });
  }

  async #got<Value>(
    request: string,
    params: object,
    read: (given: Record<string, unknown>) => Value | null,
    on?: (event: unknown) => void,
  ): Promise<Got<Value>> {
    const answer = await this.#engine.talk(request, params, on);
    if (answer.kind !== "given") return answer;
    const value = isObject(answer.value) ? read(answer.value) : null;
    return value === null ? { kind: "unreadable" } : { kind: "given", value };
  }
}

const documentOf =
  <Document>(schema: string) =>
  (given: Record<string, unknown>): Document | null =>
    given.schema === schema ? (given as Document) : null;

function endedOf(given: Record<string, unknown>): Ended | null {
  const how = HOWS.find((one) => one === given.how);
  if (!how || typeof given.why !== "string" || typeof given.kind !== "string") return null;
  const { why, kind, steps, waits } = given;
  return { how, why, kind, steps: Number(steps), waits: waits === true };
}

/** The fields the app reads of each event, with what each is. One of another shape is let go. */
const EVENTS: Record<TurnEvent["event"], Record<string, (one: unknown) => boolean>> = {
  words: { text: isText },
  "tool-asked": { call: isText, tool: isText },
  "tool-waits": { call: isText, command: isText },
  "tool-begins": { call: isText },
  "tool-answered": { call: isText, tool: isText, text: isText, found: Array.isArray },
  counted: {},
};

function isEvent(event: unknown): event is TurnEvent {
  if (!isObject(event) || typeof event.event !== "string") return false;
  if (!Object.hasOwn(EVENTS, event.event)) return false;
  const fields = EVENTS[event.event as TurnEvent["event"]];
  return Object.entries(fields).every(([name, holds]) => holds(event[name]));
}

function withProposal(event: Extract<TurnEvent, { event: "tool-answered" }>): TurnEvent {
  const given: unknown = event.proposal ?? null;
  return { ...event, proposal: given === null ? null : (readProposal(given) ?? "unreadable") };
}

/** The rounds of review of the paper, by their numbers, from `respond --json`. */
export function roundsOf(json: unknown): number[] | null {
  if (!isObject(json) || json.schema !== RESPOND || !Array.isArray(json.rounds)) return null;
  return json.rounds.flatMap((one) =>
    isObject(one) && typeof one.round === "number" ? [one.round] : [],
  );
}

function isText(one: unknown): one is string {
  return typeof one === "string";
}

function isObject(one: unknown): one is Record<string, unknown> {
  return typeof one === "object" && one !== null && !Array.isArray(one);
}
