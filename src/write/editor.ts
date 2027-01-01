// The editor of a paper's text: CodeMirror, which edits the file's own text and not a form of its own.
// Only this file, `marks.ts`, `values.ts`, `offering.ts` and `differences.ts` name it, so that another
// editor could take its place.

import {
  deleteCharBackwardStrict,
  history,
  historyKeymap,
  insertNewline,
  standardKeymap,
} from "@codemirror/commands";
import {
  defineLanguageFacet,
  HighlightStyle,
  Language,
  StreamLanguage,
  syntaxHighlighting,
} from "@codemirror/language";
import { stex } from "@codemirror/legacy-modes/mode/stex";
import {
  ChangeSet,
  EditorSelection,
  EditorState,
  type StateEffect,
  type Text,
  Transaction,
} from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { parser } from "@lezer/markdown";
import type { Format } from "../engine/texts.ts";
import type { Span } from "../findings/lines.ts";
import { differences, placesIn } from "./differences.ts";
import type { Mark } from "./found-in-text.ts";
import { leading, MARKS, markAt, nextMark, showing } from "./marks.ts";
import { type AskOffers, offering } from "./offering.ts";
import type { Here } from "./place.ts";
import type { Change } from "./putting.ts";
import type { Result, Usable, Work } from "./usable.ts";
import { codeAt, reading, using, VALUES } from "./values.ts";

export interface Given {
  /** Its lines end with `\n`, as the engine gives them. Another line end is kept, but what is typed
   * brings `\n`. */
  text: string;
  format: Format;
  /** What a screen reader calls the text. */
  label: string;
  /** The person changed the text. */
  typed: () => void;
  /** The person pressed the keys that save. */
  save: () => void;
  /** The cursor came to the words of a finding, or left them. */
  at: (mark: Mark | null) => void;
  /** The cursor came to where the text names a result or a work, or left it. */
  names: (of: Result | Work | null) => void;
  /** Says what there is to choose where the person types a name, and what that list is called. */
  offers: AskOffers;
  offersLabel: string;
  /** Whether the text is only read: it can be gone through and selected in with the keys, and nothing in
   * it changes. */
  isRead?: boolean;
}

/** Not every command of CodeMirror's looks whether the text can be changed: Enter's does not. */
const READ = [EditorState.readOnly.of(true), EditorState.changeFilter.of(() => false)];

const LANGUAGES = {
  // The parser alone: CodeMirror's own package for Markdown brings those of HTML, CSS and JavaScript,
  // and continues a list by itself.
  markdown: new Language(defineLanguageFacet(), parser, [], "markdown"),
  latex: StreamLanguage.define(stex),
} satisfies Record<Format, Language>;

const COLOURS = HighlightStyle.define([
  { tag: [tags.heading, tags.strong], fontWeight: "700" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: [tags.tagName, tags.keyword, tags.link, tags.url], color: "var(--teal)" },
  { tag: [tags.comment, tags.processingInstruction, tags.contentSeparator], color: "var(--muted)" },
]);

const LOOK = EditorView.theme({
  "&": {
    height: "100%",
    border: "1px solid var(--muted)",
    borderRadius: "10px",
    background: "var(--card)",
    color: "var(--ink)",
  },
  "&.cm-focused": { outline: "3px solid var(--teal)", outlineOffset: "1px" },
  ".cm-scroller": { overflow: "auto", fontFamily: "var(--sans)", lineHeight: "1.7" },
  ".cm-content": { padding: "1rem 0", caretColor: "var(--ink)" },
  ".cm-line": { padding: "0 1.25rem" },
});

export class Editor {
  readonly #box = document.createElement("div");
  readonly #view: EditorView;
  /** While a word is being written with an input method: the text before it, and what was written. */
  #word: { before: Text; written: ChangeSet } | null = null;
  /** What somebody else changed meanwhile, in the text before the word. */
  #waiting: ChangeSet | null = null;
  /** The findings that are not shown yet, for the same reason, and the text they are of. */
  #found: { text: string; marks: readonly Mark[] } | null = null;
  /** What the codes of the text stand for, where that is not shown yet, for the same reason. */
  #usable: { now: Usable | null } | null = null;
  #at: Mark | null = null;
  #named: Result | Work | null = null;
  readonly #tellAt: Given["at"];
  readonly #tellNamed: Given["names"];

  /** Where the text is scrolled to while it is off the page, which forgets it. */
  #held: StateEffect<unknown> | null = null;

  constructor(given: Given) {
    const { text, format, label, typed, save, at, names, offers, offersLabel } = given;
    const { isRead = false } = given;
    this.#tellAt = at;
    this.#tellNamed = names;
    this.#box.style.height = "100%";
    // The window's content policy refuses the styles CodeMirror adds to a page. In a shadow root it
    // adds them in another way, which the policy allows.
    const root = this.#box.attachShadow({ mode: "open" });
    const saves = () => {
      save();
      return true;
    };
    this.#view = new EditorView({
      parent: root,
      root,
      state: EditorState.create({
        doc: text,
        extensions: [
          // Without this it would take a return within a line for the end of one, and the file would be
          // saved with a line that was not in it. What is pasted comes with the line ends of Windows.
          EditorState.lineSeparator.of("\n"),
          isRead ? READ : [],
          EditorView.clipboardInputFilter.of((pasted) => pasted.replace(/\r\n?/g, "\n")),
          // Each key does what it does in any text, and no more. Tab is not among them: it leaves the
          // text, so that nobody is held in it.
          keymap.of([
            { key: "Mod-s", run: saves },
            { key: "Enter", run: insertNewline, shift: insertNewline },
            { key: "Backspace", run: deleteCharBackwardStrict, shift: deleteCharBackwardStrict },
            ...standardKeymap,
            ...historyKeymap,
          ]),
          // With nothing selected CodeMirror takes the whole line, which here is a paragraph.
          EditorView.domEventHandlers({ cut: nothingSelected, copy: nothingSelected }),
          EditorView.domEventHandlers({ beforeinput: withLines }),
          EditorView.domEventObservers({
            compositionstart: () => this.#beginWord(),
            compositionend: () => this.#endWord(),
          }),
          history(),
          LANGUAGES[format],
          syntaxHighlighting(COLOURS),
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({
            "aria-label": label,
            ...(isRead && { "aria-readonly": "true" }),
          }),
          LOOK,
          // In LaTeX the codes stay as they are written. Before the findings, or the underline of one
          // would break off at each value.
          format === "markdown" ? VALUES : [],
          MARKS,
          offering(offers, offersLabel),
          EditorView.updateListener.of(({ view, transactions, changes }) => {
            if (this.#word) {
              this.#word.written = this.#word.written.compose(changes);
              // CodeMirror ends a word by itself where the browser does not say that it ended.
              if (!view.compositionStarted) this.#endWord();
            }
            if (transactions.some(isTyped)) typed();
            this.#lookAt();
          }),
        ],
      }),
    });
  }

  /** The text as it would be saved, with what somebody else changed though it is not shown yet. */
  get text(): string {
    const { doc } = this.#view.state;
    return (this.#changes()?.apply(doc) ?? doc).toString();
  }

  /** The same, without the word that is being written with an input method. */
  get accepted(): string {
    const before = this.#word?.before ?? this.#view.state.doc;
    return (this.#waiting?.apply(before) ?? before).toString();
  }

  /** The text on the screen, with what is selected in it. */
  get here(): Here {
    const { doc, selection } = this.#view.state;
    const { from, to } = selection.main;
    return { text: doc.toString(), from, to };
  }

  /** Writes this, as if the person had chosen it from the list at the cursor. */
  put({ from, to, text, cursor }: Change): void {
    this.#view.dispatch({
      changes: { from, to, insert: text },
      selection: { anchor: cursor },
      userEvent: "input.complete",
      scrollIntoView: true,
    });
    this.#comesTo(cursor);
  }

  /** Off the page nothing is scrolled, and the text is to be there once it is back. */
  #comesTo(at: number): void {
    if (this.#box.isConnected) return;
    this.#held = EditorView.scrollIntoView(at, { y: "center" });
  }

  /** Shows the text as somebody else left it: the file as it is, or a text made from `accepted`. A word
   * that is being written is not in it, or it would be there twice: it is never made from `text`, nor
   * is it a file that was saved with half a word.
   *
   * The cursor keeps its place in the words around it, the words on the screen stay where they are, and
   * the person cannot undo what they did not do. */
  replace(text: string): void {
    const before = this.#word?.before ?? this.#view.state.doc;
    const pieces = differences(before.toString(), text);
    this.#waiting = ChangeSet.of(pieces, before.length, this.#view.state.lineBreak);
    this.#showWaiting();
  }

  /** The one before may have ended just now, with a change that waited for it and is not shown yet. */
  #beginWord(): void {
    this.#waiting = this.#changes();
    const { doc } = this.#view.state;
    this.#word = { before: doc, written: ChangeSet.empty(doc.length) };
  }

  /** The last of the word is read from the page after the browser says that it ended. */
  #endWord(): void {
    setTimeout(() => this.#showWaiting(), 0);
  }

  /** What waits, for the text with the word in it: before the word or after it, and never inside. */
  #changes(): ChangeSet | null {
    if (this.#waiting === null || this.#word === null) return this.#waiting;
    const { before, written } = this.#word;
    return this.#waiting.map(written, !isLineAfter(this.#waiting, before, written));
  }

  /** Not while a word is being written with an input method: the browser would write it twice. */
  #showWaiting(): void {
    if (this.#view.compositionStarted) return;
    const changes = this.#changes();
    this.#waiting = null;
    this.#word = null;
    if (changes !== null) this.#change(changes);
    this.#showHeld();
  }

  /** Shows what somebody else changed. */
  #change(changes: ChangeSet): void {
    const { state } = this.#view;
    const change = {
      changes,
      selection: state.selection.map(changes, sideOfCursor(state, changes)),
      annotations: [Transaction.remote.of(true), Transaction.addToHistory.of(false)],
    };
    if (this.#held) {
      this.#view.dispatch(change);
      this.#held = this.#held.map(changes) ?? null;
      return;
    }
    // By itself, CodeMirror does not hold the words in their place once it has measured every line. It
    // is given the place before the change, and takes it through the change.
    const held = state.update({ effects: this.#view.scrollSnapshot() });
    this.#view.dispatch([held, held.state.update(change)]);
  }

  /** Underlines these in the place of those there were. They are of this text, which is the editor's or
   * was a moment ago. */
  mark(text: string, marks: readonly Mark[]): void {
    this.#found = { text, marks };
    this.#showHeld();
  }

  /** Shows a result as its value and a work by its authors, as these say, in a text in Markdown. */
  use(usable: Usable | null): void {
    this.#usable = { now: usable };
    this.#showHeld();
  }

  /** Not while a word is being written with an input method: to draw its line again would break it. */
  #showHeld(): void {
    if (this.#word !== null || this.#view.compositionStarted) return;
    const { state } = this.#view;
    const [found, usable] = [this.#found, this.#usable];
    this.#found = null;
    this.#usable = null;
    const effects: StateEffect<unknown>[] = reading(state);
    if (usable) effects.push(using(usable.now));
    if (found) {
      const places = placesIn(found.text, state.doc.toString(), found.marks);
      effects.push(showing(found.marks, places));
    }
    if (effects.length > 0) this.#view.dispatch({ effects });
  }

  #lookAt(): void {
    const { state } = this.#view;
    const [at, named] = [markAt(state), codeAt(state)];
    if (at !== this.#at) {
      this.#at = at;
      this.#tellAt(at);
    }
    if (named !== this.#named) {
      this.#named = named;
      this.#tellNamed(named);
    }
  }

  /** Puts the cursor where this finding stands, for the person to go on from there. */
  go(mark: Mark): void {
    const change = leading(this.#view.state, mark);
    if (change) this.#view.dispatch(change);
    this.#view.focus();
  }

  /** Selects these words of the text on the screen, for the person to go on from there. */
  select({ from, to }: Span): void {
    const selection = EditorSelection.range(from, to);
    this.#view.dispatch({
      selection,
      effects: EditorView.scrollIntoView(selection, { y: "center" }),
    });
    this.#comesTo(from);
    this.#view.focus();
  }

  /** Goes to the next finding, or the one before, and says which it is. */
  next(back: boolean): Mark | null {
    const mark = nextMark(this.#view.state, back);
    if (mark) this.go(mark);
    return mark;
  }

  /** Puts the text in this part of the page. */
  place(host: HTMLElement): void {
    host.append(this.#box);
    if (this.#held) this.#view.dispatch({ effects: this.#held });
    this.#held = null;
  }

  /** Takes it off the page, with all that can be undone. */
  leave(): void {
    if (!this.#box.isConnected) return;
    this.#held = this.#view.scrollSnapshot();
    this.#box.remove();
  }

  focus(): void {
    this.#view.focus();
  }

  end(): void {
    this.#view.destroy();
    this.#box.remove();
  }
}

const isTyped = (one: Transaction) => one.docChanged && !one.annotation(Transaction.remote);
const nothingSelected = (_: Event, view: EditorView) => view.state.selection.main.empty;

/** Puts in text of several lines that comes in one piece, as voice typing may bring it. Left to the
 * browser, it is drawn in lines of its own, of which CodeMirror reads one too few at the end of the text.
 * What an input method writes is the browser's all the same: to take it would break the word. */
function withLines({ data, inputType, isComposing }: InputEvent, view: EditorView): boolean {
  if (inputType !== "insertText" || isComposing || !data || !/[\r\n]/.test(data)) return false;
  const { state } = view;
  const change = state.replaceSelection(state.toText(data.replace(/\r\n?/g, "\n")));
  view.dispatch(change, { userEvent: "input.type", scrollIntoView: true });
  return true;
}

/** Where the cursor goes when something is put exactly there: before it (-1) or after it (1). What the
 * person types next must not go into somebody else's paragraph. */
function sideOfCursor({ doc, selection }: EditorState, changes: ChangeSet): -1 | 1 {
  const { head } = selection.main;
  const line = doc.lineAt(head);
  if (head > line.from) return -1;
  // At the start of a line it stays with the words of that line, and on an empty line it stays on one.
  const after = changes.apply(doc).lineAt(changes.mapPos(head, 1));
  return line.length > 0 || after.length === 0 ? 1 : -1;
}

/** Whether these begin a new line where the word was put, at the end of a line: it is the word's own
 * line that ends there. */
function isLineAfter(changes: ChangeSet, before: Text, written: ChangeSet): boolean {
  let place = -1;
  written.iterChangedRanges((from) => {
    if (place < 0) place = from;
  });
  let after = false;
  changes.iterChanges((from, to, _from, _to, inserted) => {
    if (from === place && to === from && before.lineAt(from).to === from) {
      after = inserted.lines > 1 && inserted.line(1).length === 0;
    }
  });
  return after;
}
