// A paper whose files are in the test's hands, an engine that lists, reads and saves them as the real
// one does, an editor that is a plain string, and the app's own folder.

import { createHash } from "node:crypto";
import type { Answer, EngineClient } from "../../src/engine/client.ts";
import { LiveChecks } from "../../src/engine/live.ts";
import type { Span } from "../../src/findings/lines.ts";
import type { Aside, Copy, HeldCopies, Version } from "../../src/write/aside.ts";
import type { Given } from "../../src/write/editor.ts";
import type { Mark } from "../../src/write/found-in-text.ts";
import type { Edit, Edited } from "../../src/write/open-text.ts";
import type { Here } from "../../src/write/place.ts";
import type { Change } from "../../src/write/putting.ts";
import type { Typed } from "../../src/write/unsaved.ts";
import type { Usable } from "../../src/write/usable.ts";
import { StandInLive } from "./live.ts";

export const ROOT = "C:\\papers\\論文";
export const MAIN = "manuscript/main.md";
export const MORE = "manuscript/supplement.md";
export const THEN = Date.UTC(2026, 11, 27, 5);

export const digestOf = (text: string): string => createHash("sha256").update(text).digest("hex");

export const refused = (code: number, said: string, data: unknown = null): Answer => ({
  kind: "refused",
  code,
  said,
  data,
});

/** The requests of the engine about the paper's text, over files that are only here. */
export class StandInTexts implements Pick<EngineClient, "text"> {
  readonly files = new Map([
    [MAIN, "# Methods\n\nWe counted.\n"],
    [MORE, "# More\n"],
  ]);
  format = "markdown";
  leftOut: object[] = [];
  namedBy: string | null = null;
  /** Those that are no file of the text any more, there or not, as the letter to an earlier journal. */
  readonly unlisted = new Set<string>();
  /** The files that another program holds, so that none can be read. */
  readonly held = new Set<string>();
  /** What is asked, in order. */
  readonly asked: string[] = [];
  /** What the next request of a kind is answered instead, once. */
  readonly instead = new Map<string, Answer>();
  /** What a request of a kind waits for. */
  readonly holds = new Map<string, Promise<unknown>>();

  readonly text = async (method: string, params: object): Promise<Answer> => {
    this.asked.push(method.replace("text/", ""));
    await this.holds.get(method);
    const instead = this.instead.get(method);
    this.instead.delete(method);
    if (instead) return instead;
    const { file = "", text = "", digest } = params as Record<string, string | undefined>;
    if (method === "text/files") return { kind: "given", value: this.#list() };
    const now = this.files.get(file);
    if (this.unlisted.has(file) || (method === "text/read" && now === undefined)) {
      return refused(-32602, `'${file}' is not a file of the paper's text`);
    }
    if (method === "text/read" && now !== undefined) {
      if (this.held.has(file)) return refused(-32603, `${file} is held by another program`);
      return { kind: "given", value: { file, text: now, digest: digestOf(now) } };
    }
    if (now === undefined || digestOf(now) !== digest) {
      const data = { file, digest: now === undefined ? null : digestOf(now) };
      return refused(-32003, `${file} changed since it was read`, data);
    }
    if (method === "text/reworded") return { kind: "given", value: { file, report: {} } };
    this.files.set(file, text);
    return { kind: "given", value: { file, digest: digestOf(text) } };
  };

  #list() {
    const listed = [...this.files].filter(([file]) => !this.unlisted.has(file));
    const files = listed.map(([file, text]) => ({
      file,
      part: partOf(file),
      format: partOf(file) === "letter" ? "markdown" : this.format,
      digest: this.held.has(file) ? null : digestOf(text),
      named_by: file === MAIN ? this.namedBy : null,
    }));
    return { files, left_out: this.leftOut };
  }
}

const partOf = (file: string): string => {
  if (file.startsWith("covering-letters/")) return "letter";
  return file === MAIN ? "main" : "supplement";
};

/** An editor that is told what the person types. */
export class StandInEditor implements Edited {
  readonly given: Given;
  /** What is on the screen, and the end of it that is a word still being written. */
  #text: string;
  #word = "";
  host: HTMLElement | null = null;
  focused = 0;
  ended = false;
  /** The findings it shows, with the text they are of, and the one the person was led to. */
  marked: { text: string; marks: readonly Mark[] } = { text: "", marks: [] };
  led: Mark | null = null;
  /** What it shows in the place of codes. */
  usable: Usable | null = null;

  constructor(given: Given) {
    this.given = given;
    this.#text = given.text;
  }

  get text(): string {
    return this.#text + this.#word;
  }

  get accepted(): string {
    return this.#text;
  }

  type(text: string): void {
    this.#text = text;
    this.given.typed();
  }

  /** Writes a word with an input method, and ends it with none. */
  compose(word: string): void {
    this.#word = word;
    this.given.typed();
  }

  accept(): void {
    this.#text += this.#word;
    this.#word = "";
    this.given.typed();
  }

  replace(text: string): void {
    this.#text = text;
  }

  place(host: HTMLElement): void {
    this.host = host;
    host.textContent = this.text;
    host.dataset.from = "person";
  }

  use(usable: Usable | null): void {
    this.usable = usable;
  }

  /** The cursor comes to this name in the text, or leaves the one it was at. */
  comes(name: string | null): void {
    const { results, works } = this.usable ?? {};
    this.given.names(name === null ? null : (results?.get(name) ?? works?.get(name) ?? null));
  }

  leave(): void {
    this.host = null;
  }

  focus(): void {
    this.focused += 1;
  }

  /** What is selected in it, from one place to another: by itself nothing, at its end. */
  selected: readonly [number, number] | null = null;

  get here(): Here {
    const { text } = this;
    const [from, to] = this.selected ?? [text.length, text.length];
    return { text, from, to };
  }

  /** What was put in it, in order. */
  readonly puts: string[] = [];

  select({ from, to }: Span): void {
    this.selected = [from, to];
    this.focus();
  }

  put({ from, to, text, cursor }: Change): void {
    const { text: before } = this;
    this.puts.push(text);
    this.type(before.slice(0, from) + text + before.slice(to));
    this.selected = [cursor, cursor];
  }

  /** The words that are underlined. */
  get underlined(): string[] {
    const { text, marks } = this.marked;
    return marks.map(({ from, to }) => text.slice(from, to));
  }

  mark(text: string, marks: readonly Mark[]): void {
    this.marked = { text, marks };
  }

  go(mark: Mark): void {
    this.led = mark;
    this.focus();
    this.given.at(mark);
  }

  next(back: boolean): Mark | null {
    const { marks } = this.marked;
    const at = this.led ? marks.indexOf(this.led) + (back ? -1 : 1) : 0;
    const mark = marks.at(at % marks.length) ?? null;
    if (mark) this.go(mark);
    return mark;
  }

  end(): void {
    this.ended = true;
  }
}

/** Makes such editors, and has them all. */
export function editors(): { edit: Edit; made: StandInEditor[] } {
  const made: StandInEditor[] = [];
  const edit = (given: Given) => {
    const one = new StandInEditor(given);
    made.push(one);
    return one;
  };
  return { edit, made };
}

/** Live checks that find every number of two figures or more, and the server behind them. */
export function numberChecks(): { live: LiveChecks; server: StandInLive } {
  const server = new StandInLive();
  return { live: new LiveChecks(server), server };
}

/** Live checks that read nothing, for a test that is not about them. */
export const noChecks = (): LiveChecks => {
  const shell = new StandInLive();
  shell.greets = false;
  return new LiveChecks(shell);
};

/** The safety copies and the versions not taken, as the shell keeps them. */
export class StandInFolder {
  copies: Copy[] = [];
  versions: Version[] = [];
  unread = 0;
  /** How many copies another program has, so that they are not among those given. */
  busy = 0;
  /** Why nothing can be kept or given, where that is so. */
  failure: unknown;
  /** What the copies of before are given after. */
  waits: Promise<unknown> | undefined;

  readonly unsaved: HeldCopies = {
    held: async () => {
      await this.waits;
      this.#fails();
      return { copies: this.copies, unread: this.unread, busy: this.busy };
    },
    keep: async (typed) => {
      this.#fails();
      this.copies = [...this.#without(typed), { ...typed, kept: Date.now() }];
    },
    drop: async (project, file) => {
      this.#fails();
      this.copies = this.#without({ project, file });
    },
  };

  readonly aside: Aside = {
    held: async () => {
      this.#fails();
      return { versions: this.versions, unread: 0 };
    },
    keep: async (typed, whose) => {
      this.#fails();
      const kept = THEN + this.versions.length;
      this.versions = [{ ...typed, whose, kept }, ...this.versions];
    },
    drop: async ({ kept }) => {
      this.#fails();
      this.versions = this.versions.filter((one) => one.kept !== kept);
    },
  };

  /** The texts that are kept, and those of the versions not taken with whose they are. */
  get texts() {
    return {
      copies: this.copies.map(({ text }) => text),
      versions: this.versions.map(({ whose, text }) => [whose, text]),
    };
  }

  #without({ project, file }: Pick<Typed, "project" | "file">): Copy[] {
    return this.copies.filter((one) => one.project !== project || one.file !== file);
  }

  #fails(): void {
    if (this.failure !== undefined) throw this.failure;
  }
}

/** A text that was typed on `on` and not saved, when the app ended. */
export const left = (text: string, on: string, file = MAIN): Copy => ({
  project: ROOT,
  file,
  digest: digestOf(on),
  text,
  kept: THEN,
});
