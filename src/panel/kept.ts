// What a person typed for the panel of a paper and did not save in it, kept on this computer
// (src-tauri/src/letters.rs) until the paper has it, so that closing the app costs none of it.

import { samePath } from "../commands/paths.ts";
import { isObject } from "../findings/findings.ts";
import { saidOf } from "../shell/audit-files.ts";
import { type SafetyCopies, type SafetyCopy, safetyCopies } from "../write/unsaved.ts";

/** What the shell keeps: one text for each paper. */
export interface PaperStore {
  held: (project: string) => Promise<string | null>;
  keep: (project: string, text: string) => Promise<void>;
  drop: (project: string) => Promise<void>;
}

/** What went wrong the last time: what was typed could not be kept, or be read again, or a copy of what
 * is saved or thrown away could not be removed. */
export interface NotKept {
  what: "keep" | "held" | "drop";
  said: string | null;
}

interface Paper {
  folder: string;
  copy: SafetyCopy;
  /** Whether what was kept of it is on the page, or something else took its place. */
  isRead: boolean;
  /** What is to be on this computer, or `null` where nothing is, as far as is known. */
  text: string | null;
  /** Why what was kept could not be read, where it could not. */
  unread: NotKept | null;
}

interface Given<One> {
  store: PaperStore;
  /** What stands for the name of a file where a copy of the paper's text has one. */
  file: string;
  /** One of what was kept, or `null` where it cannot be read. */
  readOne: (one: unknown) => One | null;
  /** Is called where something went wrong, or no longer does. */
  tell: () => void;
}

export class Kept<One> {
  readonly #given: Given<One>;
  readonly #safety: SafetyCopies;
  readonly #papers: Paper[] = [];

  constructor(given: Given<One>) {
    this.#given = given;
    const { store } = given;
    this.#safety = safetyCopies({
      keep: ({ project, text }) => store.keep(project, text),
      drop: (project) => store.drop(project),
    });
  }

  /** What was kept of this paper before the app was closed. It is given once: after that it is the page
   * that knows. */
  async read(folder: string): Promise<readonly One[]> {
    const paper = this.#of(folder);
    if (paper.isRead) return [];
    paper.isRead = true;
    try {
      const held = await this.#given.store.held(folder);
      const all = held === null ? [] : this.#readAll(held);
      if (all) {
        paper.text = held;
        this.#isUnread(paper, null);
        return all;
      }
      this.#isUnread(paper, { what: "held", said: null });
    } catch (error) {
      this.#isUnread(paper, { what: "held", said: saidOf(error) });
    }
    return [];
  }

  /** What is typed of this paper is now all of this. */
  keep(folder: string, all: readonly One[]): void {
    const paper = this.#of(folder);
    const text = all.length === 0 ? null : JSON.stringify({ all });
    if (text === paper.text) return;
    paper.text = text;
    if (text === null) paper.copy.settled();
    else paper.copy.typed("", text);
    // It takes the place of one that could not be read.
    if (paper.unread) this.#isUnread(paper, null);
    paper.isRead = true;
  }

  wrongIn(folder: string): NotKept | null {
    const { unread, copy } = this.#of(folder);
    if (unread) return unread;
    if (copy.fault === null) return null;
    return { what: copy.unsaved === null ? "drop" : "keep", said: copy.fault };
  }

  /** Does at once what is still to be done, as the app closes. */
  now(): Promise<void> {
    return this.#safety.now();
  }

  #readAll(held: string): One[] | null {
    try {
      const kept: unknown = JSON.parse(held);
      if (!isObject(kept) || !Array.isArray(kept.all)) return null;
      const all = kept.all.map(this.#given.readOne);
      return all.every((one) => one !== null) ? all : null;
    } catch {
      return null;
    }
  }

  #isUnread(paper: Paper, unread: NotKept | null): void {
    paper.unread = unread;
    paper.isRead = unread === null;
    this.#given.tell();
  }

  #of(folder: string): Paper {
    const known = this.#papers.find((one) => samePath(one.folder, folder));
    if (known) return known;
    const copy = this.#safety.of({ project: folder, file: this.#given.file });
    copy.subscribe(this.#given.tell);
    const paper: Paper = { folder, copy, isRead: false, text: null, unread: null };
    this.#papers.push(paper);
    return paper;
  }
}
