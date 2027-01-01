// The text of one paper: its files as the engine lists them, those that are open, and what is kept of
// them outside the paper. It outlives the page, so that going to another and back loses nothing.

import { samePath } from "../commands/paths.ts";
import type { LiveChecks } from "../engine/live.ts";
import type { Accepted } from "../engine/proposed.ts";
import type { Failure, ReadText, TextFile, TextFiles, Texts } from "../engine/texts.ts";
import type { Finding } from "../findings/findings.ts";
import { saidOf } from "../shell/audit-files.ts";
import type { Aside, Copy, Version } from "./aside.ts";
import { type Edit, type Led, OpenText, type Took } from "./open-text.ts";
import type { SafetyCopies } from "./unsaved.ts";
import { UsableNow } from "./usable-now.ts";

export interface PaperState {
  files: TextFiles | null;
  /** Why the engine did not list them the last time. */
  failed: Failure | null;
  /** The one on the screen. */
  at: OpenText | null;
  /** The file that is being read, and the last that could not be, with why. */
  opening: string | null;
  unopened: { file: string; why: Failure } | null;
  open: readonly OpenText[];
  /** The versions that were not taken, and how many of any paper cannot be read. */
  versions: readonly Version[];
  unread: number;
  /** What the shell said where it could not give them, or take one away. */
  fault: string | null;
}

export interface PaperParts {
  texts: Texts;
  aside: Aside;
  safety: SafetyCopies;
  live: LiveChecks;
  edit: Edit;
  /** Tells the project in this folder that a file of it is about to be saved (`Project.saving`). */
  saving: (root: string) => () => void;
  /** Where it is told what was not saved before the app ended, once that is known. */
  before: BeforeThis;
}

/** What was typed and not saved before this start of the app. */
export interface BeforeThis {
  known: Promise<void>;
  isKnown: () => boolean;
  /** That of this paper which nobody has opened yet. */
  of: (project: string) => readonly Copy[];
  /** It is with the open text now, or is nobody's any more. */
  forget: (copy: Copy) => void;
}

/** A file could not be opened, and why, where that is known. */
export interface NotOpened {
  kind: "not-opened";
  why: Failure | null;
}

export class Paper {
  readonly root: string;
  /** What its text can use. */
  readonly usable: UsableNow;
  readonly #parts: PaperParts;
  readonly #told = new Set<() => void>();
  #turn: Promise<unknown> = Promise.resolve();
  /** The look that waits for its turn. One that comes meanwhile would find the same. */
  #next: Promise<void> | null = null;
  /** Whether the person comes to the page for text from before the app ended, and not for the first. */
  #forBefore = false;
  /** What the check of the paper found, in the files as they are now. `null` while that is not known. */
  #found: readonly Finding[] | null = null;
  #state: PaperState = {
    files: null,
    failed: null,
    at: null,
    opening: null,
    unopened: null,
    open: [],
    versions: [],
    unread: 0,
    fault: null,
  };

  constructor(root: string, parts: PaperParts) {
    this.root = root;
    this.#parts = parts;
    this.usable = new UsableNow(parts.live, root);
  }

  get state(): PaperState {
    return this.#state;
  }

  readonly subscribe = (told: () => void): (() => void) => {
    this.#told.add(told);
    return () => this.#told.delete(told);
  };

  /** Comes to the page: with nothing open yet, the first file is. */
  async enter(): Promise<void> {
    const forBefore = this.#forBefore;
    this.#forBefore = false;
    await Promise.all([this.look(), this.lookAside()]);
    const its = forBefore && this.before.find((one) => this.#listed(one.file));
    if (its) return this.open(its.file);
    const [first] = this.#state.files?.files ?? [];
    if (first && this.#state.at === null && this.#state.opening === null)
      await this.open(first.file);
  }

  /** The person goes to text that is not saved. The one on the screen stays, where it is such a text. */
  toUnsaved(): void {
    const { at, open } = this.#state;
    if (at?.state.unsaved) return;
    const its = open.find((one) => one.state.unsaved);
    if (its) this.#become({ at: its, opening: null, unopened: null });
    else this.#forBefore = true;
  }

  /** Has the engine list the files again, and holds each open one to what it says. */
  look(): Promise<void> {
    this.#next ??= this.#inTurn(async () => {
      this.#next = null;
      const got = await this.#parts.texts.files(this.root);
      if (got.kind !== "given") return this.#become({ failed: got });
      this.#become({ files: got.value, failed: null });
      for (const text of this.#state.open) {
        const now = this.#listed(text.of.file);
        if (now) await text.meets(now.digest);
        else await text.unlisted();
        // The check may have ended first, of what is known of the file only now.
        if (this.#found) text.checked(this.#found);
      }
    });
    return this.#next;
  }

  /** Whether the engine has listed the files and this is none of them, nor one that is still open. */
  lacks(file: string): boolean {
    const { files, failed, open } = this.#state;
    if (files === null || failed !== null) return false;
    return !this.#listed(file) && !open.some((one) => one.of.file === file);
  }

  /** Shows a file. Of two asked for one after the other, the last. */
  async open(file: string): Promise<void> {
    const open = this.#state.open.find((one) => one.of.file === file);
    if (open) return this.#become({ at: open, opening: null, unopened: null });
    if (this.#state.opening === file) return;
    const its = this.#listed(file);
    if (!its) return;
    const { format } = its;
    this.#become({ opening: file, unopened: null });
    // Before anything is typed on it: the two have one place in the app's folder.
    await this.#parts.before.known;
    const got = await this.#parts.texts.read(this.root, file);
    const isLast = this.#state.opening === file;
    if (got.kind !== "given") {
      if (isLast) this.#become({ opening: null, unopened: { file, why: got } });
      return;
    }
    if (!isLast) return;
    const of = { project: this.root, file };
    const copy = this.#parts.safety.of(of);
    const found = this.before.find((one) => isFile(one, file));
    if (found) this.#parts.before.forget(found);
    // It was saved, and the app ended before the copy went.
    if (found?.text === got.value.text) copy.settled();
    const { texts, edit, live } = this.#parts;
    const { usable } = this;
    const saving = () => {
      const isDone = this.#parts.saving(this.root);
      return () => {
        isDone();
        // The number of a table is that of its place in the text.
        void usable.ask();
      };
    };
    const own = { copy, saving, usable, aside: { keep: this.#keep }, inTurn: this.#inTurn };
    const parts = { texts, live, edit, isLetter: its.part === "letter", ...own };
    const isIn = found === undefined || found.text === got.value.text;
    const text = new OpenText(of, format, got.value, parts, isIn ? null : found);
    text.subscribe(this.#tell);
    if (this.#found) text.checked(this.#found);
    if (format === "markdown") usable.opened(file);
    this.#become({ open: [...this.#state.open, text], at: text, opening: null });
  }

  /** Has a change written in this file that the person accepted, as `OpenText.take` says. The file is
   * opened for it where it is not, and is then the one the page shows. */
  async take(
    file: string,
    write: (typed: ReadText) => Promise<Accepted>,
  ): Promise<Took | NotOpened> {
    // To open a text is to wait for this, and the person may have to say so on the page.
    if (!this.#parts.before.isKnown()) return { kind: "unsettled" };
    const text = await this.#opened(file);
    if (text) return text.take(write);
    const { unopened, failed } = this.#state;
    return { kind: "not-opened", why: unopened?.file === file ? unopened.why : failed };
  }

  /** Has the page show these words of a file when the person comes to it, or what they would take the place
   * of. */
  lead(file: string, words: string, passage?: string): Promise<Led> {
    return this.#leads(file, (text) => text.lead(words, passage));
  }

  /** Has it show the change that they accepted last in this file, in which the passage has these words. */
  leadToMade(file: string, words: string): Promise<Led> {
    return this.#leads(file, (text) => text.leadToMade(words));
  }

  async #leads(file: string, lead: (text: OpenText) => Led): Promise<Led> {
    const text = this.#parts.before.isKnown() ? await this.#opened(file) : undefined;
    return text ? lead(text) : "not-opened";
  }

  async #opened(file: string): Promise<OpenText | undefined> {
    if (!this.#listed(file)) await this.look();
    await this.open(file);
    return this.#state.open.find((one) => one.of.file === file);
  }

  /** The check of the paper found this, in the files as they are now, or they have changed since. */
  checked(findings: readonly Finding[] | null): void {
    if (findings === this.#found) return;
    this.#found = findings;
    // What was found before stays with the words it is about until more is known.
    if (findings) for (const text of this.#state.open) text.checked(findings);
  }

  /** Closes a text that the engine lists no more. What it says is kept among the versions not taken: of a
   * letter that is no longer the next one, the engine does not say whether its file is still there. */
  async close(text: OpenText): Promise<void> {
    if (!(await text.putAside())) return;
    text.end();
    const open = this.#state.open.filter((one) => one !== text);
    this.#become({ open, at: this.#state.at === text ? null : this.#state.at });
  }

  /** What was typed before the app ended, in files nobody has opened since. */
  get before(): readonly Copy[] {
    return this.#parts.before.of(this.root);
  }

  /** The open texts whose file the engine lists no more. */
  get gone(): readonly OpenText[] {
    const isGone = ({ state: { other } }: OpenText) =>
      other?.kind === "gone" || other?.kind === "earlier";
    return this.#state.open.filter(isGone);
  }

  /** The first of the open texts that has this code, by its file. */
  holding(code: string): string | null {
    return this.#state.open.find((one) => one.has(code))?.of.file ?? null;
  }

  /** The files with text that is in none of them. */
  get unsaved(): string[] {
    const open = this.#state.open.filter((one) => one.state.unsaved);
    return [...open.map((one) => one.of.file), ...this.before.map((one) => one.file)];
  }

  /** Saves all there is to save, and says whether nothing is left. */
  async save(): Promise<boolean> {
    for (const one of this.#state.open) if (one.state.unsaved) await one.save();
    return this.unsaved.length === 0;
  }

  /** Is over once no save runs. */
  async saved(): Promise<void> {
    if (this.#state.open.some((one) => one.state.saving)) await this.#inTurn(async () => {});
  }

  async lookAside(): Promise<void> {
    await this.#asks(async () => {
      const { versions, unread } = await this.#parts.aside.held();
      const own = versions.filter((one) => samePath(one.project, this.root));
      this.#become({ versions: own, unread, fault: null });
    });
  }

  /** Keeps a version that was not taken, which is then among those the page shows. */
  readonly #keep: Aside["keep"] = async (typed, whose) => {
    await this.#parts.aside.keep(typed, whose);
    await this.lookAside();
  };

  async drop(version: Version): Promise<void> {
    if (await this.#asks(() => this.#parts.aside.drop(version))) await this.lookAside();
  }

  /** Drops what was typed before the app ended in a file that is no longer there to be opened. Where a
   * newer copy of it turns up, that one is shown in its place, and stays. */
  async dropBefore({ file, text }: Copy): Promise<void> {
    await this.#parts.before.known;
    const now = this.before.find((one) => isFile(one, file));
    if (now?.text !== text) return;
    this.#parts.safety.of({ project: this.root, file }).settled();
    this.#parts.before.forget(now);
  }

  /** Whether it was done. Why not is said until the versions are had again. */
  async #asks(what: () => Promise<void>): Promise<boolean> {
    try {
      await what();
      return true;
    } catch (error) {
      this.#become({ fault: saidOf(error) });
      return false;
    }
  }

  #listed(file: string): TextFile | undefined {
    return this.#state.files?.files.find((one) => one.file === file);
  }

  readonly #inTurn = <Result>(what: () => Promise<Result>): Promise<Result> => {
    const done = this.#turn.then(what, what);
    this.#turn = done;
    return done;
  };

  readonly #tell = (): void => {
    for (const told of this.#told) told();
  };

  #become(change: Partial<PaperState>): void {
    this.#state = { ...this.#state, ...change };
    this.#tell();
  }
}

const isFile = (copy: Copy, file: string): boolean =>
  copy.file.toLowerCase() === file.toLowerCase();
