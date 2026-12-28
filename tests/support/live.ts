// A language server of the tests' own, behind the shell's calls: it reads each text it is told, and finds
// every number of two figures or more.

import type { LiveShell } from "../../src/engine/live.ts";
import type { EngineEvent } from "../../src/engine/shell.ts";

export interface Sent {
  id?: number;
  method: string;
  // biome-ignore lint/suspicious/noExplicitAny: each test knows what it looks at
  params: any;
}

interface Opened {
  uri: string;
  version: number;
  text: string;
}

/** What it answers: this, or that it cannot, or nothing at all. */
type Answer = { says: unknown } | { refuses: string } | null;

/** A paper with no result yet, that cites nothing. */
const USABLE_NOTHING = { results: [], works: [], why: null };

export class StandInLive implements LiveShell {
  /** What was asked of the shell, and told the server, in order. */
  readonly asked: string[] = [];
  readonly sent: Sent[] = [];
  /** The texts it has now. */
  readonly texts = new Map<string, Opened>();
  /** Whether it answers that it has begun, and reads each text by itself. */
  greets = true;
  reads = true;
  /** Why it cannot be started, or told anything, where that is so. */
  failure: unknown;
  unsent: unknown;
  /** What it answers of what a text can use, and of what can be put where the cursor is. */
  usable: Answer = { says: USABLE_NOTHING };
  offers: Answer = { says: null };
  /** The files it was asked that of. */
  readonly askedUsable: string[] = [];
  /** The places it was asked that of, each with the text it had then. */
  readonly askedOffers: { text: string; line: number; character: number }[] = [];
  /** What each start waits for. */
  starting: Promise<unknown> = Promise.resolve();
  #on: (event: EngineEvent) => void = () => {};

  start(on: (event: EngineEvent) => void): Promise<void> {
    this.asked.push("start");
    this.texts.clear();
    this.#on = on;
    return this.failure === undefined ? this.starting.then(() => {}) : Promise.reject(this.failure);
  }

  async stop(): Promise<void> {
    this.asked.push("stop");
  }

  async send(message: string): Promise<void> {
    if (this.unsent !== undefined) throw this.unsent;
    const one: Sent = JSON.parse(message);
    const { id, method, params } = one;
    this.sent.push(one);
    if (method === "manuscript-guard/usable") {
      this.askedUsable.push(decodeURIComponent(params.textDocument.uri));
      return this.#answersWith(this.usable, id);
    }
    if (method === "textDocument/completion") {
      const { text = "" } = this.texts.get(params.textDocument.uri) ?? {};
      this.askedOffers.push({ text, ...params.position });
      return this.#answersWith(this.offers, id);
    }
    this.asked.push(method.replace(/^.*\//, ""));
    if (method === "initialize" && this.greets) this.answers(id, { capabilities: {} });
    const { textDocument: of, contentChanges } = params ?? {};
    if (method.endsWith("didOpen")) this.texts.set(of.uri, { ...of });
    if (method.endsWith("didChange")) this.texts.set(of.uri, { ...of, ...contentChanges[0] });
    if (method.endsWith("didClose")) this.texts.delete(of.uri);
    if (this.reads && /did(Open|Change|Save)$/.test(method)) this.read(of.uri);
    if (this.reads && method.endsWith("Files")) for (const uri of this.texts.keys()) this.read(uri);
  }

  /** Says what it finds in this text, or this, of the version it was told last or of another. */
  read(uri = [...this.texts.keys()][0] ?? "", found?: unknown, version?: number): void {
    const { text, version: last } = this.texts.get(uri) ?? { text: "", version: 0 };
    const params = { uri, version: version ?? last, diagnostics: found ?? numbersIn(text) };
    this.says({ jsonrpc: "2.0", method: "textDocument/publishDiagnostics", params });
  }

  #answersWith(answer: Answer, id: number | undefined): void {
    if (answer === null) return;
    if ("says" in answer) this.answers(id, answer.says);
    else this.says({ jsonrpc: "2.0", id, error: { code: -32603, message: answer.refuses } });
  }

  answers(id: number | undefined, result: unknown): void {
    this.says({ jsonrpc: "2.0", id, result });
  }

  says(message: object): void {
    this.event({ kind: "message", text: JSON.stringify(message) });
  }

  /** Something the shell says of the server, as it comes in: later than what the window does now. */
  event(event: EngineEvent): void {
    const on = this.#on;
    setTimeout(() => on(event), 0);
  }

  /** The texts it was told, each time. */
  get told(): string[] {
    return this.sent.flatMap(({ params }) => {
      const text = params?.textDocument?.text ?? params?.contentChanges?.[0].text;
      return text === undefined ? [] : [text];
    });
  }
}

/** A number that is bound to nothing, as the engine's language server says it. */
export const numbersIn = (text: string): object[] =>
  text.split("\n").flatMap((words, line) =>
    [...words.matchAll(/\d{2,}/g)].map((one, at) => ({
      range: {
        start: { line, character: one.index },
        end: { line, character: one.index + one[0].length },
      },
      severity: 1,
      code: "unclassified-number",
      source: "manuscript-guard",
      message: `'${one[0]}' is not bound to any source\nbind it to a result`,
      data: { key: keyOf(one[0], words, at), gate: "G2", route: null },
    })),
  );

const keyOf = (number: string, words: string, at: number) =>
  `G2|unclassified-number|${number}#${at + 1}|${words.length}`;

/** The same numbers, as a check of the paper says them. `path` is the whole path of the file. */
export const checkedIn = (text: string, path: string): object[] =>
  text.split("\n").flatMap((words, line) =>
    [...words.matchAll(/\d{2,}/g)].map((one, at) => ({
      ...{ gate: "G2", code: "unclassified-number", severity: "fail", path, line: line + 1 },
      col: [...words.slice(0, one.index)].length + 1,
      last_col: [...words.slice(0, one.index)].length + one[0].length,
      message: `'${one[0]}' is not bound to any source`,
      hint: "bind it to a result",
      key: keyOf(one[0], words, at),
      route: null,
    })),
  );
