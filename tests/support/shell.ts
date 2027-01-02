// A shell of the tests' own, with an engine that answers what the test gives it.

import assert from "node:assert/strict";
import { AiUses } from "../../src/ai-use/ai-use.ts";
import { TheirFolder } from "../../src/audit/their-folder.ts";
import { Builds } from "../../src/build/build.ts";
import { CoAuthors } from "../../src/co-authors/co-authors.ts";
import { Desk } from "../../src/commands/desk.ts";
import type { Command } from "../../src/engine/capabilities.ts";
import type { Call } from "../../src/engine/client.ts";
import type { EngineEvent, Shell } from "../../src/engine/shell.ts";
import type { Watcher } from "../../src/project/project.ts";
import { type Kept, Recent } from "../../src/project/recent.ts";
import { Rounds } from "../../src/respond/rounds.ts";
import { ChecklistsOfPapers } from "../../src/send/checklist.ts";
import { CoveringLetters } from "../../src/send/covering.ts";
import { FiguresOfPapers } from "../../src/send/figures.ts";
import type { AuditFiles } from "../../src/shell/audit-files.ts";
import { Writing } from "../../src/write/writing.ts";
import { noLetters, StandInStore } from "./letters.ts";
import { editors, noChecks, StandInFolder, StandInTexts } from "./writing.ts";

/** A command that takes a paper, a stage and a flag. */
export function command(name: string, help: string): Command {
  return {
    name,
    group: "Checking & Audit",
    daily: true,
    help,
    description: `What ${name} does, at length.`,
    arguments: {
      type: "object",
      properties: {
        paper: { type: "string", "x-kind": "path", "x-argv": { position: 0 } },
        stage: { type: "string", enum: ["design", "draft"], "x-argv": { option: "--stage" } },
        json: { type: "boolean", default: false, "x-argv": { option: "--json", sets: true } },
      },
      additionalProperties: false,
      required: ["paper"],
    },
    output: { json: true, schemas: [] },
    features: ["checks"],
  };
}

export const DOCUMENT = {
  version: 1,
  engine: "9.9.9",
  commands: [
    command("check", "run every gate"),
    command("audit", "read a paper"),
    command("review", "ask a panel"),
    command("confidential", "keep somebody else's paper"),
  ],
  gates: [{ id: "G1" }],
  features: [{ id: "checks", stage: "check", commands: ["check", "audit"] }],
  work_stages: [{ id: "check", title: "Check", says: "Check the paper." }],
  codes: [{ code: "no-review" }],
  code_prefixes: [],
};

/** Each start of the engine, in order: what the test makes it say, and what it was sent. */
export interface Start {
  say: (event: EngineEvent) => void;
  sent: string[];
}

export class StandInShell implements Shell {
  readonly starts: Start[] = [];
  /** What was asked of it, in order. */
  readonly asked: ("start" | "stop")[] = [];
  /** The answer to `capabilities`; left undefined, none comes. */
  document: unknown = DOCUMENT;
  /** The answer to `line`, the command alone unless a test says more; left undefined, none comes. */
  line: (call: Call) => object | undefined = ({ command }) => ({ result: { line: [command] } });
  /** The paper's text, which it lists, reads and saves. */
  readonly texts = new StandInTexts();
  /** Why the engine cannot be started, where it cannot. */
  failure: unknown;
  /** Why no message can be sent, where none can. */
  unsent: unknown;
  /** What `stop` waits for. */
  stopping: Promise<void> = Promise.resolve();

  start(on: (event: EngineEvent) => void): Promise<void> {
    this.asked.push("start");
    this.starts.push({ say: on, sent: [] });
    return this.failure === undefined ? Promise.resolve() : Promise.reject(this.failure);
  }

  /** What it was sent for the keys to be added to. */
  readonly keyed: string[] = [];
  /** Why a run that needs a key cannot be sent, where it cannot. */
  keyless: unknown;

  sendWithKeys(message: string): Promise<void> {
    this.keyed.push(message);
    return this.keyless === undefined ? this.send(message) : Promise.reject(this.keyless);
  }

  send(message: string): Promise<void> {
    const engine = this.latest;
    engine.sent.push(message);
    if (this.unsent !== undefined) return Promise.reject(this.unsent);
    const { id, method, params } = JSON.parse(message);
    if (method.startsWith("text/")) void this.#ofText(engine, id, method, params);
    const answer =
      method === "capabilities" && this.document !== undefined
        ? { result: this.document }
        : method === "line" && this.line(params);
    if (answer) {
      const text = JSON.stringify({ jsonrpc: "2.0", id, ...answer });
      queueMicrotask(() => engine.say({ kind: "message", text }));
    }
    return Promise.resolve();
  }

  async #ofText(engine: Start, id: number, method: string, params: object): Promise<void> {
    const answer = await this.texts.text(method, params);
    if (answer.kind === "lost") return;
    const { code, said, data } =
      answer.kind === "refused" ? answer : { code: 0, said: "", data: 0 };
    const says =
      answer.kind === "given" ? { result: answer.value } : { error: { code, message: said, data } };
    engine.say({ kind: "message", text: JSON.stringify({ jsonrpc: "2.0", id, ...says }) });
  }

  stop(): Promise<void> {
    this.asked.push("stop");
    return this.stopping;
  }

  get latest(): Start {
    const last = this.starts.at(-1);
    if (!last) throw new Error("the engine was not started");
    return last;
  }
}

/** The files of an audit, in a folder that is not there, and none saved. */
export const FILES: AuditFiles = {
  make: async () => ({
    report: "C:/temp/audit.pdf",
    commented: "C:/temp/audit.docx",
    cited: "C:/temp/audit.html",
    draft: "C:/temp/draft.md",
  }),
  save: async () => false,
  note: async () => {},
  drop: async () => {},
};

/** A folder in which nothing changes. */
export const WATCHER: Watcher = { watch: async () => {}, leave: async () => {} };

/** No project was opened before, and what is opened now is forgotten. */
export const KEPT: Kept = { read: async () => [], write: async () => {} };

/** Of a test in which nobody opens a paper that somebody else wrote. */
export const THEIR_FOLDER = new TheirFolder(
  { run: () => assert.fail("no test here opens somebody else's paper") },
  { marked: async () => null, copied: async () => false, ours: async () => [] },
  new Recent(KEPT),
);

/** Of a test in which no paper is built. */
export const BUILDS = new Builds(
  new Desk({ run: () => assert.fail("no test here builds a paper") }),
  { open: async () => {}, show: async () => {} },
  { built: () => {} },
);

/** Of a test in which nobody looks at how AI was used. */
export const AI_USES = new AiUses({
  run: () => assert.fail("no test here declares how AI was used"),
  own: () => assert.fail("no test here looks at how AI was used"),
});
/** Of a test in which no covering letter is begun. */
export const COVERING = new CoveringLetters({
  run: () => assert.fail("no test here begins a covering letter"),
  own: () => assert.fail("no test here looks at a covering letter"),
});
/** Of a test in which nobody looks at the co-authors. */
export const CO_AUTHORS = new CoAuthors({
  run: () => assert.fail("no test here asks a co-author"),
  own: () => assert.fail("no test here looks at where a co-author stands"),
});
/** Of a test in which nobody looks at a figure. */
export const FIGURES = new FiguresOfPapers(
  {
    run: () => assert.fail("no test here asks about a figure"),
    own: () => assert.fail("no test here looks at where the figures stand"),
  },
  {
    text: async () => assert.fail("no test here files what was seen in a figure"),
    picture: async () => assert.fail("no test here shows a picture"),
    store: new StandInStore(),
  },
);
/** Of a test in which nobody looks at a reporting checklist. */
export const CHECKLISTS = new ChecklistsOfPapers(
  {
    run: () => assert.fail("no test here answers an item of a guideline"),
    own: () => assert.fail("no test here looks at where a checklist stands"),
  },
  {
    text: async () => assert.fail("no test here reads the paper for its checklist"),
    edit: () => assert.fail("no test here shows the paper beside its checklist"),
  },
);
/** Of a test in which no reviewer is answered. */
export const ROUNDS = new Rounds(
  {
    own: () => assert.fail("no test here reads a round"),
    run: () => assert.fail("no test here opens a round"),
  },
  noLetters(),
);

/** Of a test in which nothing is written. */
export const noWriting = (): Writing => {
  const { unsaved, aside } = new StandInFolder();
  return new Writing(new StandInTexts(), unsaved, aside, noChecks(), editors().edit);
};
