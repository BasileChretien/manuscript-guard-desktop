// The live checks: the engine's language server, which reads the paper's text as it is typed. It speaks
// the protocol editors know, over the shell. Whatever becomes of it, the text can be typed and saved.
//
// It is told to leave the check of the whole paper to the app, so that one save has one check.
//
// Whoever imports this also imports `vscode-jsonrpc/browser` or `vscode-jsonrpc/node`, as for the client.

import {
  createMessageConnection,
  ErrorCodes,
  type MessageConnection,
  NullLogger,
  ResponseError,
} from "vscode-jsonrpc";
import { fileUri, inFolder, samePath } from "../commands/paths.ts";
import { type Finding, readDiagnostic } from "../findings/findings.ts";
import { Lines } from "../findings/lines.ts";
import { asFault } from "./fault.ts";
import { END_AWAITED, Heard, type Reason, type Stop } from "./heard.ts";
import { type Shell, ShellReader, ShellWriter } from "./shell.ts";
import type { Format } from "./texts.ts";

/** What the window asks of the shell for the language server. What is sent is for the one started last. */
export type LiveShell = Pick<Shell, "start" | "send" | "stop">;

export type LiveState =
  | { kind: "off" }
  | { kind: "starting" }
  | { kind: "on" }
  | { kind: "stopped"; reason: Reason; log: readonly string[] };

/** What was found in a text, and the text it was found in. */
export interface Reading {
  text: string;
  findings: readonly Finding[];
}

/** The engine's answer, or its refusal. */
export type Usables = { said: unknown } | { refused: string };

/** A file of a project: its folder, and the file as the engine names it. */
interface Of {
  project: string;
  file: string;
}

/** A text to be read. */
export interface Read extends Of {
  format: Format;
  /** Is told each reading, and `null` once there is none to go by. */
  heard: (reading: Reading | null) => void;
}

/** One text, as whoever has it open tells of it. */
export interface Followed {
  /** What it says now, and what its file says. */
  now: (text: string, file: string) => void;
  /** It was saved. */
  saved: () => void;
  /** It is no longer open. */
  end: () => void;
}

/** For how long, in milliseconds, what is typed is held back until the text that is in the file was read.
 * What was found in that is what tells the live checks' findings from the rest of a check's, so it is read
 * first wherever it was not yet. */
export const READ_WITHIN = 2000;

/** What the server is begun with. It is asked nothing the app does not do, such as to watch files. */
const BEGIN = {
  processId: null,
  rootUri: null,
  capabilities: {},
  initializationOptions: { wholeCheck: false },
};

interface Text extends Read {
  path: string;
  uri: string;
  text: string;
  inFile: string;
}

/** What one server was told of a text, and is being told. */
interface Told {
  version: number;
  /** `null` before it was opened there. */
  text: string | null;
  telling: boolean;
  /** Comes once it was told all there was to tell. */
  done: Promise<void>;
  /** Whether it is to hear that the text was saved. */
  saved: boolean;
  /** Whether what it read is to be read again, as the project has changed. */
  again: boolean;
  /** The text it read last, and that of the file where it has read it. */
  readLast: string | null;
  readOfFile: string | null;
  /** Ends the wait for a reading. */
  read: () => void;
}

/** One server, from its first answer on. */
interface Link {
  connection: MessageConnection;
  told: Map<Text, Told>;
  failed: () => void;
}

export class LiveChecks {
  readonly #shell: LiveShell;
  readonly #hears = new Set<() => void>();
  readonly #texts = new Set<Text>();
  #state: LiveState = { kind: "off" };
  /** The project whose texts are read. */
  #project: string | null = null;
  /** Which start the events belong to. One that ended has none. */
  #run = 0;
  #link: Link | null = null;
  #end: () => void = () => {};
  /** The shell is asked to start and to stop one after the other: it may take two calls made together in
   * either order. */
  #turn: Promise<void> = Promise.resolve();

  constructor(shell: LiveShell) {
    this.#shell = shell;
  }

  get state(): LiveState {
    return this.#state;
  }

  readonly subscribe = (told: () => void): (() => void) => {
    this.#hears.add(told);
    return () => this.#hears.delete(told);
  };

  /** Has the texts of this project read, and of no other. One that has stopped waits for `start`. */
  begin(project: string): void {
    if (this.#project !== null && samePath(this.#project, project)) return;
    this.#project = project;
    this.start();
  }

  /** The project was left. */
  leave(): void {
    if (this.#project === null) return;
    this.#project = null;
    this.#stop({ kind: "off" });
  }

  /** The project whose texts are read now. */
  get project(): string | null {
    return this.#project;
  }

  /** Starts the server, or starts it again. */
  readonly start = (): void => {
    this.#stop({ kind: "starting" });
    const run = this.#run;
    const send = (message: string) => this.#shell.send(message);
    const reader = new ShellReader();
    const writer = new ShellWriter({ send, sendWithKeys: send });
    const connection = createMessageConnection(reader, writer, NullLogger);
    this.#end = () => connection.dispose();
    const stop: Stop = (_why, reason) => {
      if (run === this.#run) this.#stop({ kind: "stopped", reason, log: heard.log });
    };
    const heard = new Heard(reader, stop);
    // The shell says how it ended, with its last lines, a moment after it takes no message.
    const failed = () => {
      const fault = writer.fault ?? { code: "gone", quoted: null };
      setTimeout(() => stop("ended", { fault }), END_AWAITED);
    };
    const link: Link = { connection, told: new Map(), failed };
    connection.onNotification("textDocument/publishDiagnostics", (said) => {
      if (run === this.#run && !this.#hear(link, said)) stop("answer", { part: "diagnostics" });
    });
    connection.listen();
    this.#next(async () => {
      if (run !== this.#run) return;
      try {
        await this.#shell.start(heard.on);
      } catch (error) {
        return stop("start", { fault: asFault(error) });
      }
      // Not waited for: what stops it must not wait for its answer.
      void this.#greet(link, run, writer, stop);
    });
  };

  async #greet(link: Link, run: number, writer: ShellWriter, stop: Stop): Promise<void> {
    try {
      await link.connection.sendRequest("initialize", BEGIN);
      await link.connection.sendNotification("initialized", {});
    } catch (error) {
      if (writer.fault) link.failed();
      else stop("answer", { said: error instanceof Error ? error.message : String(error) });
      return;
    }
    if (run !== this.#run) return;
    this.#link = link;
    this.#become({ kind: "on" });
    for (const text of this.#texts) this.#tell(text);
  }

  /** Follows a text for as long as it is open. */
  follow(read: Read): Followed {
    const path = inFolder(read.project, read.file);
    const text: Text = { ...read, path, uri: fileUri(path), text: "", inFile: "" };
    return {
      now: (now, inFile) => {
        text.text = now;
        text.inFile = inFile;
        const told = this.#link?.told.get(text);
        if (told?.readLast === inFile) told.readOfFile = inFile;
        this.#texts.add(text);
        this.#tell(text);
      },
      saved: () => {
        const told = this.#link?.told.get(text);
        if (told) told.saved = true;
        this.#tell(text);
      },
      end: () => {
        this.#texts.delete(text);
        const told = this.#link?.told.get(text);
        if (!told) return;
        this.#link?.told.delete(text);
        told.read();
        if (told.text !== null) void this.#say("didClose", { textDocument: { uri: text.uri } });
      },
    };
  }

  /** Something in the project's folder changed. The server takes from it what the text is held to, and
   * reads that again for this. It is told of `paper.yaml` for any of them: the shell does not say which. */
  changed(): void {
    if (this.#project === null) return;
    const uri = fileUri(inFolder(this.#project, "paper.yaml"));
    void this.#notify("workspace/didChangeWatchedFiles", { changes: [{ uri, type: 2 }] });
    for (const [text, told] of this.#link?.told ?? []) {
      told.readLast = null;
      told.readOfFile = null;
      // It reads again by itself the text it has, which is then not that of the file.
      told.again = text.text !== text.inFile;
      this.#tell(text);
    }
  }

  /** What the engine says that a file of the text can use, read now from the files as they are saved: its
   * answer as it is, or why it gives none. `null` where nothing answers. */
  async usable(project: string, file: string): Promise<Usables | null> {
    if (this.#project === null || !samePath(project, this.#project)) return null;
    const textDocument = { uri: fileUri(inFolder(project, file)) };
    return this.#ask("manuscript-guard/usable", { textDocument });
  }

  /** What the engine offers at this place of a text that is open, for the person to choose from: its answer
   * as it is. `null` where nothing answers, and where the text says something else by now. */
  async offered({ project, file }: Of, text: string, offset: number): Promise<unknown> {
    const link = this.#link;
    const path = inFolder(project, file);
    const open = [...this.#texts].find((one) => samePath(one.path, path));
    const told = open && link?.told.get(open);
    if (!open || !told) return null;
    // It answers of the text it was told last.
    if (told.text !== text) await told.done;
    if (told.text !== text || this.#link !== link) return null;
    const position = new Lines(text).place(offset);
    const textDocument = { uri: open.uri };
    const got = await this.#ask("textDocument/completion", { textDocument, position });
    return got && "said" in got ? got.said : null;
  }

  async #ask(method: string, params: object): Promise<Usables | null> {
    const link = this.#link;
    if (!link) return null;
    try {
      return { said: await link.connection.sendRequest(method, params) };
    } catch (error) {
      if (this.#link !== link) return null;
      const isUnsent =
        error instanceof ResponseError && error.code === ErrorCodes.MessageWriteError;
      if (error instanceof ResponseError && !isUnsent) return { refused: error.message };
      link.failed();
      return null;
    }
  }

  /** Tells the server what the text says now, one after the other: of what was typed meanwhile, only the
   * last. The text of its file goes first, where it has not read that. */
  #tell(text: Text): void {
    const link = this.#link;
    if (!link || this.#project === null || !samePath(text.project, this.#project)) return;
    const told = link.told.get(text) ?? AT_FIRST();
    link.told.set(text, told);
    if (!told.telling) told.done = this.#tellAll(link, text, told);
  }

  async #tellAll(link: Link, text: Text, told: Told): Promise<void> {
    told.telling = true;
    const goesOn = () => this.#link === link && this.#texts.has(text);
    /** The text of the file that was waited for already, read or not. */
    let waited: string | null = null;
    const isBehind = () => told.readOfFile !== text.inFile && waited !== text.inFile;
    while (goesOn() && (told.text !== text.text || told.saved || told.again || isBehind())) {
      const { saved } = told;
      const { inFile } = text;
      if (told.again) waited = null;
      told.saved = false;
      told.again = false;
      const isRead = told.readOfFile === inFile || waited === inFile;
      const says = saved || !isRead ? inFile : text.text;
      // Waited for from before it is told, or its answer could come first.
      const read = isRead ? null : this.#reading(told);
      if (told.text !== says) await this.#write(text, told, says);
      if (saved) await this.#say("didSave", { textDocument: { uri: text.uri } });
      await read;
      waited = inFile;
    }
    told.telling = false;
  }

  async #write({ uri, format }: Text, told: Told, says: string): Promise<void> {
    const isOpen = told.text !== null;
    told.text = says;
    told.version += 1;
    const { version } = told;
    if (isOpen) {
      const contentChanges = [{ text: says }];
      return this.#say("didChange", { textDocument: { uri, version }, contentChanges });
    }
    const textDocument = { uri, version, languageId: format, text: says };
    return this.#say("didOpen", { textDocument });
  }

  /** Comes back once the text was read, or soon. */
  #reading(told: Told): Promise<void> {
    return new Promise((done) => {
      const late = setTimeout(done, READ_WITHIN);
      told.read = () => {
        clearTimeout(late);
        done();
      };
    });
  }

  readonly #say = (what: string, params: object): Promise<void> =>
    this.#notify(`textDocument/${what}`, params);

  async #notify(method: string, params: object): Promise<void> {
    const link = this.#link;
    try {
      await link?.connection.sendNotification(method, params);
    } catch {
      link?.failed();
    }
  }

  /** What the server found in a text. It says false where that cannot be read: a finding left out would
   * be one the person is never told of. */
  #hear(link: Link, said: unknown): boolean {
    const { uri, version, diagnostics } = (said ?? {}) as Record<string, unknown>;
    if (!Array.isArray(diagnostics)) return false;
    const [text, told] = [...link.told].find(([one]) => one.uri === uri) ?? [];
    // Of a text that was changed since, it says more in a moment.
    if (!text || !told || told.text === null || version !== told.version) return true;
    const lines = new Lines(told.text);
    const findings = diagnostics.map((one) => readDiagnostic(one, text.path, lines));
    if (!findings.every((one) => one !== null)) return false;
    told.readLast = told.text;
    if (told.text === text.inFile) told.readOfFile = told.text;
    text.heard({ text: told.text, findings });
    told.read();
    return true;
  }

  /** Ends the server there is, where there is one, and has the texts know that nothing reads them. */
  #stop(state: LiveState): void {
    const wasOn = this.#link !== null;
    const isStarted = this.#state.kind === "on" || this.#state.kind === "starting";
    this.#run += 1;
    this.#end();
    for (const told of this.#link?.told.values() ?? []) told.read();
    this.#link = null;
    if (isStarted) this.#next(() => this.#shell.stop());
    this.#become(state);
    if (wasOn) for (const text of this.#texts) text.heard(null);
  }

  /** Does `what` once all that was asked of the shell before is done. */
  #next(what: () => Promise<void>): void {
    this.#turn = this.#turn.then(what, what);
  }

  #become(state: LiveState): void {
    this.#state = state;
    for (const told of this.#hears) told();
  }
}

const AT_FIRST = (): Told => ({
  version: 0,
  text: null,
  telling: false,
  done: Promise.resolve(),
  saved: false,
  again: false,
  readLast: null,
  readOfFile: null,
  read: () => {},
});
