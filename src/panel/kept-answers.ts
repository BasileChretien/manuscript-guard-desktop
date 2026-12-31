// What the authors typed for the points of the panel's readers and did not save, kept on this computer
// (src-tauri/src/letters.rs) until the reader's record has it, so that closing the app costs none of it.

import { samePath } from "../commands/paths.ts";
import { isObject, isText } from "../findings/findings.ts";
import { saidOf } from "../shell/audit-files.ts";
import { type SafetyCopies, type SafetyCopy, safetyCopies } from "../write/unsaved.ts";
import type { Kind } from "./answers.ts";
import type { Answer, Mark } from "./told.ts";

/** What the shell keeps: one for each paper. */
export interface AnswerStore {
  held: (project: string) => Promise<string | null>;
  keep: (project: string, answers: string) => Promise<void>;
  drop: (project: string) => Promise<void>;
}

/** What is kept of one point. Who decides is not: it is asked each time. */
export interface KeptWords {
  mark: Mark;
  kind: Kind | null;
  done: string;
  leave: string;
  /** The answer that the point had when the person began. */
  from: Answer | null;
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

/** What stands for the name of a file where a copy of the paper's text has one. */
const FILE = "panel";

export class KeptAnswers {
  readonly #store: AnswerStore;
  readonly #safety: SafetyCopies;
  readonly #tell: () => void;
  readonly #papers: Paper[] = [];

  /** `tell` is called where something went wrong, or no longer does. */
  constructor(store: AnswerStore, tell: () => void) {
    this.#store = store;
    this.#tell = tell;
    this.#safety = safetyCopies({
      keep: ({ project, text }) => store.keep(project, text),
      drop: (project) => store.drop(project),
    });
  }

  /** What was kept of this paper before the app was closed. It is given once: after that it is the page
   * that knows. */
  async read(folder: string): Promise<readonly KeptWords[]> {
    const paper = this.#of(folder);
    if (paper.isRead) return [];
    paper.isRead = true;
    try {
      const held = await this.#store.held(folder);
      const words = held === null ? [] : readKept(held);
      if (words) {
        paper.text = held;
        this.#isUnread(paper, null);
        return words;
      }
      this.#isUnread(paper, { what: "held", said: null });
    } catch (error) {
      this.#isUnread(paper, { what: "held", said: saidOf(error) });
    }
    return [];
  }

  /** What is typed of this paper is now all of this. */
  keep(folder: string, all: readonly KeptWords[]): void {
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

  #isUnread(paper: Paper, unread: NotKept | null): void {
    paper.unread = unread;
    paper.isRead = unread === null;
    this.#tell();
  }

  #of(folder: string): Paper {
    const known = this.#papers.find((one) => samePath(one.folder, folder));
    if (known) return known;
    const copy = this.#safety.of({ project: folder, file: FILE });
    copy.subscribe(this.#tell);
    const paper: Paper = { folder, copy, isRead: false, text: null, unread: null };
    this.#papers.push(paper);
    return paper;
  }
}

function readKept(held: string): KeptWords[] | null {
  try {
    const kept: unknown = JSON.parse(held);
    if (!isObject(kept) || !Array.isArray(kept.all)) return null;
    const all = kept.all.map(readWords);
    return all.every((one) => one !== null) ? all : null;
  } catch {
    return null;
  }
}

function readWords(one: unknown): KeptWords | null {
  if (!isObject(one)) return null;
  const { kind, done, leave } = one;
  const mark = readMark(one.mark);
  const from = one.from === null ? null : readAnswer(one.from);
  if (!mark || from === undefined) return null;
  if (kind !== null && kind !== "done" && kind !== "leave") return null;
  if (typeof done !== "string" || typeof leave !== "string") return null;
  return { mark, kind, done, leave, from };
}

function readMark(one: unknown): Mark | null {
  if (!isObject(one) || typeof one.nth !== "number") return null;
  const { file, id, nth } = one;
  return isText(file) && isText(id) ? { file, id, nth } : null;
}

const isSaid = (one: unknown): one is string | null => one === null || typeof one === "string";

/** `undefined` where it is no answer. */
function readAnswer(one: unknown): Answer | undefined {
  if (!isObject(one)) return undefined;
  const { resolution, resolved_on, overridden, overridden_by } = one;
  if (!isSaid(resolution) || !isSaid(resolved_on)) return undefined;
  if (!isSaid(overridden) || !isSaid(overridden_by)) return undefined;
  return { resolution, resolved_on, overridden, overridden_by };
}
