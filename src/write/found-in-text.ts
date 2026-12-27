// What was found in one text that is open: by the live checks, in the text as it is typed, and by the
// check of the paper, in the file as it was saved. Each stands where its words are now.

import { folderOf, inFolder, samePath } from "../commands/paths.ts";
import type { Followed, LiveChecks, Reading } from "../engine/live.ts";
import type { Format } from "../engine/texts.ts";
import type { Finding, Part, Severity } from "../findings/findings.ts";
import { Lines, type Span } from "../findings/lines.ts";
import { placesIn } from "./differences.ts";
import type { Of } from "./unsaved.ts";

/** Where one stands in the text. */
export interface Mark extends Span {
  severity: Severity;
}

/** A finding of this text, and each place of it here. One of the whole file has none. */
export interface Here {
  finding: Finding;
  places: readonly { part: Part; mark: Mark }[];
}

export interface FoundState {
  /** In the order of the text, and those with no place in it last. */
  findings: readonly Here[];
  marks: readonly Mark[];
  /** Whether what the check of the paper found is among them, in the text that is in the file now. */
  checked: boolean;
  /** The one the cursor is at. */
  at: Mark | null;
  /** What the person was led to last by the key for that. It is counted, to be said again where it is the
   * same. */
  led: { to: Led | null; times: number } | null;
}

/** One of those there were then, by its number among them, and what it says. */
export interface Led {
  number: number;
  of: number;
  says: string;
}

/** What is asked of the editor for them (`editor.ts`). */
export interface Marked {
  /** Shows these, which are of this text. */
  mark: (text: string, marks: readonly Mark[]) => void;
  /** Puts the cursor there. */
  go: (mark: Mark) => void;
  /** Puts it at the next one, or the one before, and says which that is. */
  next: (back: boolean) => Mark | null;
}

const NONE: FoundState = { findings: [], marks: [], checked: false, at: null, led: null };

export class FoundInText {
  readonly #of: Of;
  readonly #path: string;
  readonly #live: Followed;
  readonly #told = new Set<() => void>();
  #state = NONE;
  #editor: Marked | null = null;
  #led = 0;
  #text = "";
  /** The text the marks are of. */
  #marked = "";
  #inFile = "";
  /** What the live checks found last, and what they found in the text that is in the file. */
  #typed: Reading | null = null;
  #ofFile: Reading | null = null;
  /** What the check of the paper found here, and what the live checks found in the same text. */
  #checked: Reading | null = null;
  #passed: Reading | null = null;

  constructor(of: Of, format: Format, live: Pick<LiveChecks, "follow">) {
    this.#of = of;
    this.#path = inFolder(of.project, of.file);
    this.#live = live.follow({ ...of, format, heard: (one) => this.#hear(one) });
  }

  get state(): FoundState {
    return this.#state;
  }

  readonly subscribe = (told: () => void): (() => void) => {
    this.#told.add(told);
    return () => this.#told.delete(told);
  };

  /** Where they are shown, from now on. */
  shows(editor: Marked): void {
    this.#editor = editor;
    editor.mark(this.#marked, this.#state.marks);
  }

  /** What the text says now, and what its file says. */
  now(text: string, inFile: string): void {
    // What was said of where the person is, is over once they go on.
    if (text !== this.#text && this.#state.led) this.#become({ led: null });
    this.#text = text;
    this.#inFile = inFile;
    if (this.#typed?.text === inFile) this.#ofFile = this.#typed;
    // It was saved, and what the check says of the text it is now is not known.
    if (this.#isChecked !== this.#state.checked) this.#become({ checked: this.#isChecked });
    this.#live.now(text, inFile);
  }

  saved(): void {
    this.#live.saved();
  }

  /** The check of the paper found these, when the file said this. */
  checked(findings: readonly Finding[], inFile: string): void {
    const here = findings.filter((one) => [one, ...one.parts].some(this.#isHere));
    this.#checked = { text: inFile, findings: here };
    this.#passed = this.#ofFile?.text === inFile ? this.#ofFile : null;
    this.#join();
  }

  get #isChecked(): boolean {
    return this.#checked !== null && this.#checked.text === this.#inFile;
  }

  /** The cursor is there now. */
  at(mark: Mark | null): void {
    this.#become({ at: mark });
  }

  go(mark: Mark): void {
    this.#editor?.go(mark);
  }

  /** Leads the person to the next one, or the one before. */
  lead(back: boolean): void {
    const mark = this.#editor?.next(back) ?? null;
    this.#led += 1;
    this.#become({ led: { to: mark && this.#said(mark), times: this.#led } });
  }

  #said(mark: Mark): Led | null {
    const { findings, marks } = this.#state;
    const here = findings.find(({ places }) => places.some((place) => place.mark === mark));
    const number = marks.indexOf(mark) + 1;
    return here ? { number, of: marks.length, says: here.finding.message } : null;
  }

  end(): void {
    this.#live.end();
    this.#editor = null;
  }

  #hear(reading: Reading | null): void {
    if (reading === null) {
      this.#ofFile = null;
      this.#passed = null;
    }
    const isOfFile = reading?.text === this.#inFile;
    if (isOfFile) this.#ofFile = reading;
    // The file's text may be read again only for what is said of it. What is typed is read right after.
    if (!isOfFile || this.#text === this.#inFile || !this.#typed) this.#typed = reading;
    if (reading?.text === this.#checked?.text) this.#passed = reading;
    this.#join();
  }

  /** The check says again what the live checks find. Of the two, theirs are of the text as it is typed. */
  #join(): void {
    const said = this.#passed ?? this.#typed;
    const checked = this.#checked && {
      text: this.#checked.text,
      findings: without(this.#checked.findings, said?.findings ?? []),
    };
    const findings = [checked, this.#typed]
      .flatMap((one) => (one ? this.#placed(one) : []))
      .sort((one, other) => startOf(one) - startOf(other));
    const marks = findings
      .flatMap(({ places }) => places.map(({ mark }) => mark))
      .sort((one, other) => one.from - other.from || one.to - other.to);
    this.#become({ findings, marks, checked: this.#isChecked, at: null });
    this.#marked = this.#text;
    this.#editor?.mark(this.#text, marks);
  }

  /** Where each of these is, in the text as it is now. */
  #placed({ text, findings }: Reading): Here[] {
    const lines = new Lines(text);
    const spots = findings.map((finding) => {
      const parts = finding.parts.filter(this.#isHere);
      const those = parts.length > 0 ? parts : [finding].filter(this.#isHere);
      return those.flatMap((part) => {
        const span = part.place?.kind === "line" ? lines.span(part.place) : null;
        return span ? [{ part, span }] : [];
      });
    });
    const now = placesIn(
      text,
      this.#text,
      spots.flat().map(({ span }) => span),
    );
    return findings.map((finding, at) => {
      const places = (spots[at] ?? []).flatMap(({ part }) => {
        const span = now.shift();
        return span ? [{ part, mark: { ...span, severity: finding.severity } }] : [];
      });
      return { finding, places };
    });
  }

  readonly #isHere = ({ path }: Part): boolean => {
    if (path === null) return false;
    const whole = folderOf(path) === null ? inFolder(this.#of.project, path) : path;
    return samePath(whole, this.#path);
  };

  #become(change: Partial<FoundState>): void {
    this.#state = { ...this.#state, ...change };
    for (const told of this.#told) told();
  }
}

const startOf = ({ places }: Here): number =>
  Math.min(...places.map(({ mark }) => mark.from), Number.MAX_SAFE_INTEGER);

/** Those of `these` that are not among `those`, one for one. */
function without(these: readonly Finding[], those: readonly Finding[]): Finding[] {
  const by = ({ gate, code, key }: Finding) => `${gate} ${code} ${key}`;
  const left = Map.groupBy(those, by);
  return these.filter((one) => left.get(by(one))?.pop() === undefined);
}
