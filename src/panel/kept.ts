// What a person typed for the panel of a paper and did not save in it, kept on this computer
// (../respond/kept-text.ts) until the paper has it, so that closing the app costs none of it. And what the
// page says of that: that it could not be kept or read, and what is to go from there and could not yet.

import { samePath } from "../commands/paths.ts";
import { isObject } from "../findings/findings.ts";
import { KeptTexts, type OnDisk, type ProjectStore } from "../respond/kept-text.ts";
import { saidOf } from "../shell/audit-files.ts";

/** What is on this computer of it, and is not as it is to be. */
export interface Here extends OnDisk {
  /** Some is kept and could not be read, and nothing typed since has taken its place. `said` is `null`
   * where it is not for Windows' sake. */
  unread: { said: string | null } | null;
  /** Whether anything is to be kept. */
  isThere: boolean;
}

interface Paper {
  folder: string;
  /** Whether what was kept of it is on the page, or something else took its place. */
  isRead: boolean;
  /** What is to be on this computer: `null` where nothing is, and `undefined` as long as that is not known. */
  text: string | null | undefined;
  unread: Here["unread"];
}

interface Given<One> {
  store: ProjectStore;
  /** One of what was kept, or `null` where it cannot be read. */
  readOne: (one: unknown) => One | null;
  /** The words of one, each with a name that it has as long as it is there. Those that are there no more
   * were saved or thrown away. */
  wordsOf: (one: One) => readonly (readonly [name: string, words: string])[];
  /** Is called where something went wrong, or no longer does. */
  tell: () => void;
}

export class Kept<One> {
  readonly #given: Given<One>;
  readonly #texts: KeptTexts;
  readonly #papers: Paper[] = [];

  constructor(given: Given<One>) {
    this.#given = given;
    this.#texts = new KeptTexts(given.store, given.tell, (before, now) => {
      const left = this.#namesIn(now);
      return [...this.#namesIn(before)].some((name) => !left.has(name));
    });
  }

  /** What was kept of this paper before the app was closed. It is given once: after that it is the page
   * that knows, and that says with `keep` what there is beside it. */
  async read(folder: string): Promise<readonly One[]> {
    const paper = this.#of(folder);
    if (paper.isRead) return [];
    paper.isRead = true;
    // What is typed before that is there has taken its place already, and nothing else is unread then.
    const couldNot = (said: string | null) => {
      if (paper.text === undefined) this.#isUnread(paper, { said });
    };
    try {
      const held = await this.#texts.of(folder).read();
      const all = held === null ? [] : this.#readAll(held);
      if (all) {
        // Something can have been typed meanwhile.
        if (paper.text === undefined) paper.text = held;
        this.#isUnread(paper, null);
        return all;
      }
      couldNot(null);
    } catch (error) {
      couldNot(saidOf(error));
    }
    return [];
  }

  /** What is typed of this paper is now all of this. */
  keep(folder: string, all: readonly One[]): void {
    const paper = this.#of(folder);
    const text = all.length === 0 ? null : JSON.stringify({ all });
    if (text === (paper.text ?? null)) return;
    this.#becomes(paper, text);
  }

  /** The person wants none of what could not be read. */
  discard(folder: string): void {
    const paper = this.#of(folder);
    if (paper.unread) this.#becomes(paper, null);
  }

  /** What there is of this paper, and of the others what could not go yet. */
  seenFrom(folder: string): Here {
    const { text, unread } = this.#of(folder);
    return { ...this.#texts.seenFrom(folder), unread, isThere: typeof text === "string" };
  }

  /** Does at once what is still to be done, as the app closes. */
  now(): Promise<void> {
    return this.#texts.now();
  }

  /** It takes the place of what could not be read, too. */
  #becomes(paper: Paper, text: string | null): void {
    paper.text = text;
    const its = this.#texts.of(paper.folder);
    if (text === null) its.drop();
    else its.keep(text);
    if (paper.unread) this.#isUnread(paper, null);
    paper.isRead = true;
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

  #namesIn(held: string): Set<string> {
    const words = (this.#readAll(held) ?? []).flatMap(this.#given.wordsOf);
    return new Set(words.filter(([, its]) => its.trim() !== "").map(([name]) => name));
  }

  #isUnread(paper: Paper, unread: Here["unread"]): void {
    paper.unread = unread;
    paper.isRead = unread === null;
    this.#given.tell();
  }

  #of(folder: string): Paper {
    const known = this.#papers.find((one) => samePath(one.folder, folder));
    if (known) return known;
    const paper: Paper = { folder, isRead: false, text: undefined, unread: null };
    this.#papers.push(paper);
    return paper;
  }
}
