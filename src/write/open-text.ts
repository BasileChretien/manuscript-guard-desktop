// One file of the paper's text that is open: what is typed, what was read of the file, whether the two
// are the same, and what to do where somebody else changed the file meanwhile. The app never joins two
// versions by itself, and saves over no version the person has not seen.

import type { LiveChecks } from "../engine/live.ts";
import type { Accepted } from "../engine/proposed.ts";
import type { Failure, Format, ReadText, Saved, Texts } from "../engine/texts.ts";
import type { Finding } from "../findings/findings.ts";
import type { Span } from "../findings/lines.ts";
import { saidOf } from "../shell/audit-files.ts";
import { aloneAt, isIn } from "./alone.ts";
import type { Aside, Whose } from "./aside.ts";
import { codesIn } from "./codes.ts";
import { CodesInText, type Using } from "./codes-in-text.ts";
import { holds, isTouched, placesIn, placesOf, wholeWords } from "./differences.ts";
import type { Given } from "./editor.ts";
import { FoundInText, type Marked } from "./found-in-text.ts";
import { readOffers } from "./offers.ts";
import type { Here, Place } from "./place.ts";
import { type Change, changeTo, placeFor, putting, type What } from "./putting.ts";
import type { Of, SafetyCopy } from "./unsaved.ts";
import type { Result, Usable, Work } from "./usable.ts";
import { type Listed, listed, type UsableNow } from "./usable-now.ts";
import { wordsIn } from "./words.ts";
import { latexIn } from "./words-latex.ts";

/** What is asked of the editor (`editor.ts`). */
export interface Edited extends Marked, Using {
  readonly text: string;
  readonly accepted: string;
  /** The text on the screen, with what is selected in it. */
  readonly here: Here;
  /** Writes this in it. */
  put: (change: Change) => void;
  /** Selects these words of the text on the screen, and takes the person there. */
  select: (words: Span) => void;
  replace: (text: string) => void;
  /** Puts it in this part of the page. Off it, it keeps all it had. */
  place: (host: HTMLElement) => void;
  leave: () => void;
  focus: () => void;
  end: () => void;
}
export type Edit = (given: Given) => Edited;

/** What a screen reader calls the text, and the list to choose from in it. */
export interface Labels {
  text: string;
  offers: string;
}

/** Where a code can stand on a line of its own, and the text that was found in. */
export interface Alone {
  place: Change;
  within: string;
}

/** What was typed before the app ended, and in no file since. */
export interface Found {
  text: string;
  /** When its copy was made, in milliseconds since 1970. */
  kept: number;
  /** The digest of the file it was typed on. */
  digest: string;
}

/** The file, where somebody else left it otherwise than this text was typed on. */
export type Other =
  /** What it says now. */
  | ({ kind: "changed" } & ReadText)
  /** The engine cannot read what it says now, and why. */
  | { kind: "unread"; why: Failure }
  /** The engine lists it no more. */
  | { kind: "gone" }
  /** It is the covering letter of an earlier submission, and the engine lists that of the next alone. It is
   * in its file as it was saved last. */
  | { kind: "earlier" };

export interface TextState {
  /** Whether something of it is in no file. */
  unsaved: boolean;
  saving: boolean;
  /** Why the last save did nothing. */
  trouble: Failure | Extract<Saved, { kind: "held" }> | null;
  /** Nothing is saved while this is so. */
  other: Other | null;
  /** What was found from before the app ended, until the person takes it back or drops it. That is what
   * they are asked where `other` is `null`. Where it is not, this text is on the screen, and they can
   * type on it. */
  found: Found | null;
  /** What somebody else changed that is shown already, as nothing was unsaved. */
  told: { before: string; now: string } | null;
  /** Why the version that is not taken could not be kept, so that none was taken. */
  unkept: string | null;
}

/** Whether the person is led to a place in the text: where it is not known which it is, or the text could
 * not be opened, they are not. */
export type Led = "led" | "not-known" | "not-opened";

/** What became of a change that the person accepted. */
export type Took =
  | Accepted
  /** The person has to choose between two versions of the text first, and nothing was asked. */
  | { kind: "unsettled" };

/** The two versions the person chooses from. */
export interface Two {
  mine: string;
  theirs: string;
  /** Whether the file is the one that mine was typed on, and so has nothing of somebody else's. */
  same: boolean;
}

export interface Parts {
  texts: Pick<Texts, "read" | "save" | "unlisted">;
  /** Whether it is the covering letter. */
  isLetter: boolean;
  copy: SafetyCopy;
  aside: Pick<Aside, "keep">;
  live: Pick<LiveChecks, "follow" | "offered" | "usable">;
  /** What the text can use. */
  usable: Pick<UsableNow, "state" | "subscribe">;
  /** Is told that a save begins, and gives what is called once it is done. */
  saving: () => () => void;
  edit: Edit;
  /** Does what asks the engine for this paper's text one after the other: what a look finds is held to
   * what was saved before it. */
  inTurn: <Result>(what: () => Promise<Result>) => Promise<Result>;
}

const AT_FIRST: TextState = {
  unsaved: false,
  saving: false,
  trouble: null,
  other: null,
  found: null,
  told: null,
  unkept: null,
};

export class OpenText {
  readonly of: Of;
  readonly format: Format;
  /** What was found in it. */
  readonly findings: FoundInText;
  /** The results and the works it names. */
  readonly codes: CodesInText;
  readonly #parts: Parts;
  readonly #told = new Set<() => void>();
  #state = AT_FIRST;
  /** The file as it was read or saved last. */
  #file: ReadText;
  /** The text, until there is an editor for it. */
  #text: string;
  #editor: Edited | null = null;
  /** The changes that were written before there was an editor, which can be undone in it, and the text the
   * first was made in. */
  #written: { on: string; changes: readonly Change[] } | null = null;
  /** The words the person is to be led to. */
  #led: Span | null = null;
  /** Where the last change that they accepted was written, and the text it was then in. */
  #made: { at: Span; text: string } | null = null;
  #saves = 0;
  /** Whether the person typed on what was found, as they can while its file is away. */
  #isTypedOn = false;
  /** Whether the file was gone when it was last looked at, or cannot be read since. */
  #wasGone = false;

  constructor(of: Of, format: Format, file: ReadText, parts: Parts, found: Found | null = null) {
    this.of = of;
    this.format = format;
    this.#file = file;
    this.#text = file.text;
    this.#parts = parts;
    if (found) this.#state = { ...AT_FIRST, unsaved: true, found };
    this.findings = new FoundInText(of, format, parts.live);
    this.findings.now(file.text, file.text);
    this.codes = new CodesInText(parts.usable);
  }

  get state(): TextState {
    return this.#state;
  }

  readonly subscribe = (told: () => void): (() => void) => {
    this.#told.add(told);
    return () => this.#told.delete(told);
  };

  /** Why there is no copy of what is unsaved, where one could not be made. */
  get copy(): Pick<SafetyCopy, "fault" | "subscribe"> {
    return this.#parts.copy;
  }

  /** All that is typed, with a word that is still being written. */
  get text(): string {
    return this.#editor?.text ?? this.#text;
  }

  get #accepted(): string {
    return this.#editor?.accepted ?? this.#text;
  }

  /** The two versions, where there are two. */
  get two(): Two | null {
    const { found, other } = this.#state;
    if (other?.kind === "changed") {
      return { mine: this.#accepted, theirs: other.text, same: false };
    }
    if (other || !found) return null;
    const same = found.digest === this.#file.digest;
    return { mine: found.text, theirs: this.#file.text, same };
  }

  /** Shows the text there, for the person to type in. */
  show(host: HTMLElement, labels: Labels): void {
    this.#editor ??= this.#edited(labels);
    this.#editor.place(host);
    if (!this.#led) return;
    this.#editor.select(this.#led);
    this.#led = null;
  }

  /** Leads the person to these words when it is shown next, where they are in it once. Of a change that may
   * not have been written, `passage` is what the words take the place of. The one can be a part of the
   * other, and stand elsewhere for another reason: they are led to it where only one place can be meant,
   * since they answer by what they see. */
  lead(words: string, passage = ""): Led {
    const { text } = this;
    const [long, short] = words.length < passage.length ? [passage, words] : [words, passage];
    const whole = placesOf(text, long);
    const parts = placesOf(text, short).filter((one) => !whole.some((all) => holds(all, one)));
    const [place, ...others] = [...whole, ...parts];
    return this.#leads(place && others.length === 0 ? place : null);
  }

  /** Leads them to the change that they accepted last, as long as it stands: to the words it is a part of,
   * as they read with it, or to where words were taken out. */
  leadToMade(words: string): Led {
    const { text } = this;
    if (!this.#made) return this.lead(words);
    const { at, text: then } = this.#made;
    const [now = at] = placesIn(then, text, [at]);
    const isThere =
      at.from === at.to
        ? !isTouched(then, text, at)
        : text.slice(now.from, now.to) === then.slice(at.from, at.to);
    if (!isThere) return this.#leads(null);
    return this.#leads(placesOf(text, words).find((one) => holds(one, now)) ?? now);
  }

  #leads(to: Span | null): Led {
    this.#led = to;
    return to ? "led" : "not-known";
  }

  /** Whether they are to be led to some, and so to the text itself. */
  get isLed(): boolean {
    return this.#led !== null;
  }

  #edited({ text: label, offers: offersLabel }: Labels): Edited {
    const { live } = this.#parts;
    const { on, changes } = this.#written ?? { on: this.#text, changes: [] };
    let isMade = false;
    const editor = this.#parts.edit({
      text: on,
      format: this.format,
      label,
      typed: () => {
        if (isMade) this.#typed();
      },
      save: () => void this.save(),
      at: (mark) => this.findings.at(mark),
      names: this.codes.comes,
      offers: async (text, at) => readOffers(await live.offered(this.of, text, at), text),
      offersLabel,
    });
    for (const one of changes) editor.put(one);
    isMade = true;
    this.#written = null;
    this.codes.shows(editor);
    this.findings.shows(editor);
    return editor;
  }

  hide(): void {
    this.#editor?.leave();
  }

  focus(): void {
    this.#editor?.focus();
  }

  /** The text as it is on the screen, with what is selected in it. */
  get here(): Here {
    return this.#editor?.here ?? { text: this.#text, from: 0, to: 0 };
  }

  /** What there is to put in it, as the engine lists it for this file. */
  async toPut(): Promise<Listed> {
    return listed(await this.#parts.live.usable(this.of.project, this.of.file));
  }

  /** What one of these takes the place of, where the person is. */
  placeFor(what: What, usable: Usable): Place {
    return placeFor(this.here, what, this.format, usable);
  }

  /** Puts this one there. It is read again from the text, which may be another since it was asked. */
  put(of: Result | Work, usable: Usable): void {
    const place = this.placeFor(of.kind === "work" ? "work" : "result", usable);
    this.#editor?.put(putting(place, of));
  }

  /** What puts this code on a line of its own where the person is, or `null` where it cannot stand. */
  aloneAt(code: string): Alone | null {
    const { here } = this;
    const place = aloneAt(here, code, this.format);
    return place && { place, within: here.text };
  }

  /** Puts it at this place, which the person was shown. Says `false` where the text is another by now, and
   * nothing is put. */
  putAlone({ place, within }: Alone): boolean {
    if (within !== this.here.text) return false;
    this.#editor?.put(place);
    return true;
  }

  /** Whether it has this code, saved or not. */
  has(code: string): boolean {
    return isIn(this.text, code, this.format);
  }

  /** Leads the person to these words, as they are read on a page, and says which of the places that have
   * them this is. Asked again, it leads to the next. `null` where the text has them nowhere. */
  leadTo(words: string): { number: number; of: number } | null {
    const { text, from, to } = this.here;
    const { usable } = this.#parts.usable.state;
    // An answer writes them as they are printed, whatever the paper is written in.
    const inWords = (one: string) => (usable ? codesIn(one, usable) : []);
    const inText = this.format === "latex" ? (one: string) => latexIn(one, usable) : inWords;
    const places = wordsIn(text, words, inText, inWords);
    const at = places.findIndex((one) => one.from === from && one.to === to);
    const next = (at + 1) % places.length;
    const place = places[next];
    if (!place || !this.#editor) return null;
    this.#editor.select(place);
    return { number: next + 1, of: places.length };
  }

  end(): void {
    this.findings.end();
    this.codes.end();
    this.#editor?.end();
    this.#editor = null;
  }

  /** Saves it, and says whether all of it is in the file now. */
  async save(): Promise<boolean> {
    await this.#saving(() => this.#save());
    return !this.#state.unsaved;
  }

  async #saving<Result>(save: () => Promise<Result>): Promise<Result> {
    this.#saves += 1;
    this.#become({ saving: true });
    const done = await this.#parts.inTurn(save);
    this.#saves -= 1;
    this.#become({ saving: this.#saves > 0 });
    return done;
  }

  /** Has a change written in it that the person accepted. `write` has the engine make the change in this
   * text, which is what is on the screen, and save it. */
  take(write: (typed: ReadText) => Promise<Accepted>): Promise<Took> {
    return this.#saving(() => this.#take(write));
  }

  async #take(write: (typed: ReadText) => Promise<Accepted>, again = true): Promise<Took> {
    const { found, other } = this.#state;
    if (found || other) return { kind: "unsettled" };
    const text = this.#accepted;
    const typed = { text: text.toWellFormed(), digest: this.#file.digest };
    const isDone = this.#parts.saving();
    const got = await write(typed);
    if (got.kind === "taken") {
      isDone();
      this.#writes(text, { text: got.text, digest: got.digest });
      this.findings.saved();
      return got;
    }
    if (got.kind !== "changed") return got;
    if (got.digest === null) this.lose();
    else await this.#read();
    // It says the same as before, with another line end for one, and the yes was given to that.
    const isSame = this.#state.other === null && this.#accepted.toWellFormed() === typed.text;
    return again && isSame ? this.#take(write, false) : got;
  }

  /** The file has this text now, which is `was` with the change in it. On the screen the change goes where
   * its words are now: the person can have typed meanwhile. */
  #writes(was: string, file: ReadText): void {
    const change = changeTo(was, file.text);
    const now = this.#accepted;
    const [{ from, to } = change] = placesIn(was, now, [change]);
    // By whole words: one that the person typed can have the letters that change, or those beside them.
    if (isTouched(was, now, wholeWords(was, change))) {
      // They typed over these words, and which it is to be is theirs to say. Until then the change is not in
      // this text, and the one before it is not the last.
      this.#made = null;
      this.#settle({ trouble: null, other: { kind: "changed", ...file } });
      return;
    }
    this.#file = file;
    const placed = { from, to, text: change.text, cursor: from + change.text.length };
    const made = now.slice(0, from) + change.text + now.slice(to);
    this.#made = { at: { from, to: placed.cursor }, text: made };
    if (!this.#editor) {
      const { on, changes } = this.#written ?? { on: was, changes: [] };
      this.#written = { on, changes: [...changes, placed] };
      this.#text = made;
    } else if (this.text === now) this.#editor.put(placed);
    // Not into a word that is being written with an input method: it waits for its end.
    else this.#editor.replace(made);
    this.#settle({ trouble: null });
  }

  async #save(again = true): Promise<void> {
    const { found, other, unsaved } = this.#state;
    if (found || other) return;
    if (!unsaved) return this.#become({ trouble: null });
    const { of } = this;
    // A word that is still being written is not in it, and stays unsaved.
    const text = this.#accepted;
    const { digest } = this.#file;
    // The engine takes no text with half a character in it, and the rest is not to wait for that.
    const typed = { text: text.toWellFormed(), digest };
    // Said before what is typed meanwhile, so that what the file is to say is read by itself.
    this.findings.now(this.text, text);
    const isDone = this.#parts.saving();
    const saved = await this.#parts.texts.save(of.project, of.file, typed);
    if (saved.kind === "saved") {
      isDone();
      this.#file = { text, digest: saved.digest };
      this.#settle({ trouble: null });
      return this.findings.saved();
    }
    this.findings.now(this.text, this.#file.text);
    if (saved.kind !== "changed") return this.#become({ trouble: saved });
    if (saved.digest === null) return this.lose();
    await this.#read();
    // It says the same as before, with another line end for one.
    if (again && this.#state.other === null) await this.#save(false);
  }

  /** The engine lists this file with this digest now, `null` where it cannot be read at this moment.
   * This is for whoever has the turn. */
  async meets(digest: string | null): Promise<void> {
    const { other } = this.#state;
    if (digest === null) {
      // It is back, and why it cannot be read is what there is to say of it.
      if (other?.kind === "gone" || other?.kind === "earlier") await this.#read();
      return;
    }
    if (other?.kind === "changed" && other.digest === digest) return;
    if (digest !== this.#file.digest) return this.#read();
    // It is again what was read of it last.
    if (other) this.#comes(this.#file);
  }

  /** The engine lists this file no more. It lists the covering letter of the next submission alone, and that
   * is no word of the file of another. This is for whoever has the turn. */
  async unlisted(): Promise<void> {
    if (!this.#parts.isLetter) return this.lose();
    const { project, file } = this.of;
    const became = await this.#parts.texts.unlisted(project, file, this.#file.digest);
    if (became === null) return;
    if (became === "gone") return this.lose();
    const { other } = this.#state;
    if (became === "no-part") {
      if (other?.kind !== "earlier") this.#goes({ kind: "earlier" });
      // What is said of it already stands.
    } else if (other === null) this.#goes({ kind: "unread", why: became });
  }

  /** This file is there no more. What is on the screen is then in no file. */
  lose(): void {
    if (this.#state.other?.kind !== "gone") this.#goes({ kind: "gone" });
  }

  /** There is nothing to be read of the file now, or nothing to be saved in it, for a moment or for good. */
  #goes(other: Other): void {
    const { found } = this.#state;
    if (found) {
      // The person was asked about it, and has it on the screen now.
      if (this.#state.other === null) this.#put(found.text);
      // Its copy is there already, and says which file it was typed on.
      this.#become({ trouble: null, other });
    } else this.#settle({ trouble: null, other });
  }

  async #read(): Promise<void> {
    const got = await this.#parts.texts.read(this.of.project, this.of.file);
    if (got.kind === "given") this.#comes(got.value);
    else this.#goes({ kind: "unread", why: got });
  }

  /** This is what the file says now. */
  #comes(now: ReadText): void {
    const { found, told } = this.#state;
    const { text: before } = this.#file;
    const typed = this.#accepted;
    // Of the file that what was found was typed on, there is only the digest.
    const isBefore = found ? now.digest === found.digest : now.text === before;
    if (found && !this.#isTypedOn) this.#holds(found.text, now);
    else if (isBefore || now.text === typed) {
      this.#file = now;
      this.#settle({ trouble: null, other: null, found: null });
    } else if (!found && typed === before) {
      this.#file = now;
      this.#put(now.text);
      // What the person has not looked at yet is still said, from before the first change.
      const first = told?.now === before ? told.before : before;
      this.#settle({ trouble: null, other: null, told: { before: first, now: now.text } });
    } else this.#become({ trouble: null, other: { kind: "changed", ...now } });
  }

  /** What was found, and nobody typed on, is held to what the file says now. */
  #holds(text: string, now: ReadText): void {
    this.#file = now;
    if (text === now.text) {
      this.#put(text);
      this.#settle({ trouble: null, other: null, found: null });
    } else this.#become({ trouble: null, other: null });
  }

  /** The check of the paper found these, in the files as they are now. */
  checked(findings: readonly Finding[]): void {
    const { other } = this.#state;
    // Of what the file says, the app has nothing to hold them to.
    if (other?.kind === "gone" || other?.kind === "unread") return;
    this.findings.checked(findings, other?.kind === "changed" ? other.text : this.#file.text);
  }

  /** The person has seen what somebody else changed. */
  seen(): void {
    this.#become({ told: null });
  }

  /** Of the two versions, this is what the text is to be. It is not saved by that. Each version that
   * would be lost is kept first, and where that cannot be, nothing is chosen. */
  async choose(text: string): Promise<boolean> {
    const { two } = this;
    if (!two) return false;
    const { other } = this.#state;
    const file =
      other?.kind === "changed" ? { text: other.text, digest: other.digest } : this.#file;
    const mine = { text: two.mine, digest: this.#typedOn };
    const lost: [ReadText, Whose][] = [];
    if (text !== two.mine) lost.push([mine, "mine"]);
    if (text !== two.theirs && !two.same) lost.push([file, "file"]);
    if (!(await this.#aside(lost))) return false;
    // The file changed again meanwhile, and the person has not seen that.
    if (this.two?.theirs !== two.theirs) return false;
    this.#file = file;
    this.#put(text);
    this.#settle({ found: null, other: null, trouble: null });
    return true;
  }

  /** Keeps what is on the screen among the versions not taken, before the text is closed. */
  async putAside(): Promise<boolean> {
    if (!(await this.#aside([[{ text: this.text, digest: this.#typedOn }, "mine"]]))) return false;
    this.#parts.copy.settled();
    return true;
  }

  async #aside(versions: readonly [ReadText, Whose][]): Promise<boolean> {
    try {
      for (const [{ text, digest }, whose] of versions) {
        await this.#parts.aside.keep({ ...this.of, digest, text: text.toWellFormed() }, whose);
      }
      this.#become({ unkept: null });
      return true;
    } catch (error) {
      this.#become({ unkept: saidOf(error) });
      return false;
    }
  }

  /** The digest of the file that what is on the screen was typed on. */
  get #typedOn(): string {
    return this.#state.found?.digest ?? this.#file.digest;
  }

  #typed(): void {
    this.#isTypedOn = true;
    this.#settle({});
  }

  #put(text: string): void {
    this.#text = text;
    this.#written = null;
    this.#editor?.replace(text);
    this.findings.now(this.text, this.#file.text);
  }

  /** Makes a copy of what is in no file, or has the copy go. */
  #settle(change: Partial<TextState>): void {
    this.findings.now(this.text, this.#file.text);
    const { found, other } = { ...this.#state, ...change };
    // What is from before the app ended is in no file, whatever the one read last says. Nor is a text
    // whose file was gone, before that can be read again.
    const isAway = other !== null && other.kind !== "changed";
    this.#wasGone = other?.kind === "gone" || (isAway && this.#wasGone);
    const unsaved = found !== null || this.#wasGone || this.text !== this.#file.text;
    if (unsaved) this.#parts.copy.typed(found?.digest ?? this.#file.digest, this.text);
    else this.#parts.copy.settled();
    this.#become({ ...change, unsaved });
  }

  #become(change: Partial<TextState>): void {
    const names = Object.keys(change) as (keyof TextState)[];
    if (names.every((name) => change[name] === this.#state[name])) return;
    this.#state = { ...this.#state, ...change };
    for (const told of this.#told) told();
  }
}
