// What the engine says of a conversation with its assistant, by the schemas it has for it, with invented
// words. MISTRAL is a provider the engine knows, LAB one that the paper adds.

import { Assistant } from "../../src/assistant/assistant.ts";
import type { Letter, Sending, To, TurnEvent } from "../../src/engine/assistant.ts";
import type { Capabilities } from "../../src/engine/capabilities.ts";
import type { Talked } from "../../src/engine/client.ts";
import type { Session } from "../../src/engine/session.ts";
import { Providers } from "../../src/settings/providers.ts";
import { MISTRAL as PROVIDER, StandInKeys } from "./keys.ts";

export const FINGERPRINT = "a".repeat(64);

export const MISTRAL: To = {
  provider: "mistral",
  builtin: true,
  host: "api.mistral.ai",
  base_url: PROVIDER.base_url,
  goes: "third-party",
  where: "a third party",
  key: { variable: "MISTRAL_API_KEY" },
  terms: PROVIDER.terms,
};

export const LAB: To = {
  provider: "lab",
  builtin: false,
  host: "llm.example.org",
  base_url: "https://llm.example.org/v1",
  goes: "third-party",
  where: "a third party",
  key: { variable: "LAB_KEY" },
  terms: null,
};

/** A model of the Ollama here, which said that it runs it. */
export const HERE: To = {
  provider: "ollama",
  builtin: true,
  host: "localhost:11434",
  base_url: "http://localhost:11434/v1",
  goes: "this-machine",
  where: "this machine",
  key: null,
  terms: null,
};

const KINDS = {
  messages: "your messages",
  paper: "the paper",
  results: "its results",
  references: "its references",
  passages: "the passages kept from cited works",
  code: "the analysis code",
};
type Kind = keyof typeof KINDS;
/** What two of them hold that their names do not say. */
export const HOLDS: Partial<Record<string, string>> = {
  paper: "The paper holds its authors' names and its co-authors' comments too.",
  code: "The scripts that draw the figures are part of the code.",
};

export const SENDING: Sending & { schema: string; tool_version: string } = {
  schema: "manuscript-guard/assistant-sending/1",
  tool_version: "9.9.9",
  project: "C:\\papers\\論文",
  model: "mistral/large",
  to: MISTRAL,
  sends: Object.entries(KINDS).map(([kind, says]) => ({
    ...{ kind, says },
    holds: HOLDS[kind] ?? null,
  })),
  left_out: [],
  can_leave_out: ["code"],
  never: ["your data files"],
  mind: "Code can hold things nobody meant to send.",
  asked: "You are asked once per conversation.",
  tools: "not-known",
  stops: [],
  fingerprint: FINGERPRINT,
};

/** The same with a kind left out, which is agreed to as another thing. */
export const without = (kind: Kind, by: "person" | "custodian" = "person"): Partial<Sending> => ({
  sends: SENDING.sends.filter((one) => one.kind !== kind),
  left_out: [{ kind, says: KINDS[kind], by, why: by === "person" ? "you left it out" : "no" }],
  can_leave_out: by === "person" ? [kind] : [],
  mind: null,
  fingerprint: "b".repeat(64),
});

export const LETTER: Letter & { schema: string; tool_version: string } = {
  schema: "manuscript-guard/assistant-letter/1",
  tool_version: "9.9.9",
  project: SENDING.project,
  model: SENDING.model,
  to: MISTRAL,
  round: 1,
  sends: "the journal's letter, the reviewers' comments and your answers to them",
  mind: "Many journals treat the letter and the comments as confidential.",
  asked: "You are asked once for each round.",
  stops: [],
  fingerprint: "c".repeat(64),
};

/** The assistant's part of the capabilities document. */
export const ASSISTANT = {
  requests: [
    ...["ask", "ask-letter", "begin", "turn", "stop", "end"],
    ...["accept", "refuse", "unfinished", "settle"],
  ].map((one) => `assistant/${one}`),
  event: "assistant/event",
  steps: 12,
  tools: [
    { name: "read_text", title: "Read the paper's text", gives: ["paper"] },
    { name: "check", title: "Check the paper", gives: ["paper", "letter"] },
    { name: "read_guide", title: "Read a guide", gives: [] },
    { name: "propose_edit", title: "Propose a change to the text", gives: ["paper"] },
  ],
  effects: [],
  schemas: ["assistant-sending.schema.json"],
};

/** What a turn of the engine answers, as this one ended. */
export const ended = (how: string, more: object = {}) => ({
  ...{ how, why: "", kind: "", steps: 1, sent: 100, received: 20, waits: false },
  ...more,
});

export const words = (text: string): TurnEvent => ({ event: "words", text });
export const asks = (call: string, tool = "read_text", given: object | null = {}): TurnEvent => ({
  event: "tool-asked",
  call,
  tool,
  given,
});
export const answers = (
  call: string,
  more: Partial<Extract<TurnEvent, { event: "tool-answered" }>> = {},
): TurnEvent => ({
  event: "tool-answered",
  call,
  tool: "read_text",
  failed: false,
  line: { text: "Methods" },
  text: '{"exit": 0, "text": "We included 412 adults."}',
  found: [],
  proposal: null,
  ...more,
});

/** One request the assistant made of the engine, which waits for the test to answer it. */
export interface Request {
  method: string;
  params: Record<string, unknown>;
  tell: (event: TurnEvent) => void;
  answer: (answer: Talked) => void;
}

/** An engine that is ready, and answers what the test makes it. */
export class StandInEngine {
  state: Session["state"] = { kind: "starting" };
  readonly requests: Request[] = [];
  readonly #told = new Set<() => void>();

  constructor() {
    this.becomes("ready");
  }

  becomes(kind: "ready" | "starting"): void {
    const capabilities = { assistant: ASSISTANT } as unknown as Capabilities;
    this.state = kind === "ready" ? { kind, capabilities } : { kind };
    for (const told of this.#told) told();
  }

  readonly subscribe = (told: () => void): (() => void) => {
    this.#told.add(told);
    return () => this.#told.delete(told);
  };

  readonly talk: Session["talk"] = (method, params, on) =>
    new Promise((answer) => {
      const tell = (event: TurnEvent) => on?.(event);
      this.requests.push({ method, params: params as Request["params"], tell, answer });
    });

  /** The requests of this kind, such as `turn`. */
  readonly of = (kind: string) => this.requests.filter((one) => one.method === `assistant/${kind}`);

  /** Answers the last request of this kind, and lets what waits for it go on. */
  async gives(kind: string, value: unknown): Promise<void> {
    await this.answers(kind, { kind: "given", value });
  }

  async answers(kind: string, answer: Talked): Promise<void> {
    const request = this.of(kind).at(-1);
    if (!request) throw new Error(`assistant/${kind} was not asked for`);
    request.answer(answer);
    await settled();
  }
}

/** With an engine of its own, of a test in which nothing is asked of it. */
export const noAssistant = (engine = new StandInEngine()): Assistant => {
  const run = () => ({ ended: new Promise<never>(() => {}), stop: () => {} });
  return new Assistant(engine, { run, own: run }, new Providers({ run }, new StandInKeys()));
};

/** In the project that is open, the person chooses a model of this computer and says yes. */
export async function begins(assistant: Assistant, engine: StandInEngine): Promise<void> {
  void assistant.choose(SENDING.model);
  await engine.gives("ask", { ...SENDING, to: HERE });
  void assistant.yes();
  await engine.gives("begin", { conversation: "5f0c" });
}

/** What was begun and waits for nothing else has gone on. */
export const settled = () => new Promise((done) => setTimeout(done, 0));
