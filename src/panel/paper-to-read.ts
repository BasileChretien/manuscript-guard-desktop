// The paper as a person reads it and selects words in it: its files as they are saved, with the numbers and
// the works they name as a reader sees them. Where it is read for the panel, the digest by which the engine
// knows the paper again goes with it.

import type { EngineClient, Outcome } from "../engine/client.ts";
import { type Failure, type LeftOut, type TextFile, Texts } from "../engine/texts.ts";
import type { Span } from "../findings/lines.ts";
import type { Turns } from "../project/turns.ts";
import { codesIn } from "../write/codes.ts";
import type { Edit, Edited } from "../write/open-text.ts";
import { readUsable, type Usable } from "../write/usable.ts";
import type { NotDone } from "./models.ts";
import { toldOf } from "./told.ts";

/** The engine gave its text, or not all of it. */
export type NotGiven = { kind: "not-given"; why: Failure };
export type NotRead = { kind: "not-run"; done: NotDone } | NotGiven;

/** What its text needs. */
export interface ForText {
  text: EngineClient["text"];
  edit: Edit;
}
interface Given extends ForText {
  run: Turns["run"];
}

/** The words of the paper that a point is about. */
export interface About {
  /** Where the person selected them: the file, the place, and what it says there. */
  file: string;
  from: number;
  source: string;
  /** The same as the paper prints it, for the engine to look for. */
  quote: string;
}

interface OneFile {
  of: TextFile;
  text: string;
}

interface Files {
  files: readonly OneFile[];
  leftOut: readonly LeftOut[];
}

async function filesIn(text: EngineClient["text"], folder: string): Promise<Files | NotGiven> {
  const texts = new Texts({ text });
  const listed = await texts.files(folder);
  if (listed.kind !== "given") return { kind: "not-given", why: listed };
  const files: OneFile[] = [];
  // The covering letter is no part of the paper.
  for (const of of listed.value.files.filter(({ part }) => part !== "letter")) {
    const one = await texts.read(folder, of.file);
    if (one.kind !== "given") return { kind: "not-given", why: one };
    files.push({ of, text: one.value.text });
  }
  return { files, leftOut: listed.value.leftOut };
}

export class PaperText {
  readonly leftOut: readonly LeftOut[];
  readonly #files: readonly OneFile[];
  readonly #edit: Edit;
  readonly #editors = new Map<string, Edited>();
  #usable: Usable | null = null;
  #isTold = false;
  #isEnded = false;

  protected constructor(edit: Edit, { files, leftOut }: Files) {
    this.#edit = edit;
    this.#files = files;
    this.leftOut = leftOut;
  }

  static async of({ text, edit }: ForText, folder: string): Promise<PaperText | NotGiven> {
    const files = await filesIn(text, folder);
    return "kind" in files ? files : new PaperText(edit, files);
  }

  get files(): readonly TextFile[] {
    return this.#files.map(({ of }) => of);
  }

  /** Whether every file of it says what it does in the other. */
  isAs(other: PaperText): boolean {
    const said = (one: PaperText) => one.#files.map(({ of: { file }, text }) => [file, text]);
    return JSON.stringify(said(this)) === JSON.stringify(said(other));
  }

  /** How what the text names is shown: as a reader sees it, or as it is written, since it is still looked
   * up, or could not be had. */
  get names(): "shown" | "coming" | "written" {
    if (!this.#isTold) return "coming";
    return this.#usable === null ? "written" : "shown";
  }

  /** Shows what the text names as this from now on. */
  use(usable: Usable | null): void {
    this.#usable = usable;
    this.#isTold = true;
    for (const editor of this.#editors.values()) editor.use(usable);
  }

  /** The file on the page, which can be read and selected in, and not changed. */
  sheet(file: string, label: string): Edited | null {
    const known = this.#editors.get(file);
    const one = this.#files.find(({ of }) => of.file === file);
    if (known || !one || this.#isEnded) return known ?? null;
    const nothing = () => {};
    const editor = this.#edit({
      ...{ text: one.text, format: one.of.format, label, isRead: true },
      ...{ typed: nothing, save: nothing, at: nothing, names: nothing },
      ...{ offers: async () => null, offersLabel: "" },
    });
    editor.use(this.#usable);
    this.#editors.set(file, editor);
    return editor;
  }

  /** What is selected in this file, less what is empty around it, or `null` where nothing is. */
  selected(file: string): About | null {
    const here = this.#editors.get(file)?.here;
    if (!here) return null;
    const all = here.text.slice(here.from, here.to);
    const source = all.trim();
    if (source === "") return null;
    const from = here.from + all.indexOf(source);
    return { file, from, source, quote: printed(source, this.#usable) };
  }

  /** Where these words are now, or `null` where they are in this paper no more. */
  placeOf({ file, from, source }: About): Span | null {
    const text = this.#files.find(({ of }) => of.file === file)?.text;
    if (text === undefined) return null;
    const at = text.startsWith(source, from) ? from : text.indexOf(source);
    return at < 0 ? null : { from: at, to: at + source.length };
  }

  /** Takes it off the page for good. */
  end(): void {
    this.#isEnded = true;
    for (const editor of this.#editors.values()) editor.end();
    this.#editors.clear();
  }
}

/** The same for the panel. */
export class PaperToRead extends PaperText {
  readonly digest: string;

  private constructor(edit: Edit, digest: string, files: Files) {
    super(edit, files);
    this.digest = digest;
  }

  /** Reads it all. The digest comes first: where the paper changes while it is read, it is then that of
   * another paper than the one shown, and the engine files nothing on it. */
  static async read({ run, text, edit }: Given, folder: string): Promise<PaperToRead | NotRead> {
    let said = "";
    const job = { command: "review", values: { json: true }, folder };
    const outcome = await run(job, (event) => {
      if (event.kind === "output" && event.stream === "stderr") said += event.text;
    }).ended;
    const digest = toldOf(outcome)?.manuscript_sha256;
    if (digest === undefined) return { kind: "not-run", done: { outcome, said } };
    const files = await filesIn(text, folder);
    return "kind" in files ? files : new PaperToRead(edit, digest, files);
  }
}

/** The results that are printed as what is shown for them, in the middle of a sentence. */
const IN_A_SENTENCE = ["value", "pointer", "number"];

/** The words as the paper prints them, which is where the engine looks for them, or as they are written,
 * where it looks too: never some of the one and some of the other, which are found in neither. A citation
 * is printed later, so the engine looks for it as it is written. */
export function printed(source: string, usable: Usable | null): string {
  if (usable === null) return source;
  const codes = codesIn(source, usable).filter(({ of }) => of.kind !== "work");
  if (!codes.every(({ of }) => IN_A_SENTENCE.includes(of.kind))) return source;
  let done = 0;
  let words = "";
  for (const { from, to, shows } of codes) {
    words += source.slice(done, from) + shows;
    done = to;
  }
  words += source.slice(done);
  return words.includes("{{") ? source : words;
}

/** What the text of this paper names, asked for by the app itself, or `null` where it cannot be had. */
export async function usableIn(engine: Pick<Turns, "own">, folder: string): Promise<Usable | null> {
  const ask = async (what: string): Promise<unknown> => {
    let outcome: Outcome;
    do {
      const job = { command: "read", values: { what, json: true }, folder };
      outcome = await engine.own(
        job,
        () => {},
        () => {},
      ).ended;
      // It gave way to a command of the person's.
    } while (outcome.kind === "stopped");
    return outcome.kind === "done" && outcome.exit === 0 ? outcome.json : null;
  };
  const results = await ask("results");
  const works = await ask("references");
  return readUsable({ ...fields(results), works: fields(works).references });
}

const fields = (one: unknown): Partial<Record<string, unknown>> =>
  typeof one === "object" && one !== null ? one : {};
