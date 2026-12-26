// The editor of a paper's text: CodeMirror, which edits the file's own text and not a form of its own.
// Nothing else of the app names it, so that another editor could take its place.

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
import { diff } from "@codemirror/merge";
import { EditorState, Transaction } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { parser } from "@lezer/markdown";

/** What the text of a paper can be written in. */
export type Format = "markdown" | "latex";

export interface Given {
  text: string;
  format: Format;
  /** What a screen reader calls the text. */
  label: string;
  /** The person changed the text. */
  typed: () => void;
  /** The person pressed the keys that save. */
  save: () => void;
}

/** How far two texts are compared before what differs is taken in larger pieces: a text that is
 * another one altogether must not hold up the window. */
const COMPARED = { scanLimit: 500 };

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

  constructor(host: HTMLElement, { text, format, label, typed, save }: Given) {
    this.#box.style.height = "100%";
    host.append(this.#box);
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
          history(),
          LANGUAGES[format],
          syntaxHighlighting(COLOURS),
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({ "aria-label": label }),
          LOOK,
          EditorView.updateListener.of(({ transactions }) => {
            if (transactions.some(isTyped)) typed();
          }),
        ],
      }),
    });
  }

  /** The text as it would be saved. */
  get text(): string {
    return this.#view.state.doc.toString();
  }

  /** Shows the text as somebody else left it. The cursor keeps its place in the words around it, the
   * words on the screen stay where they are, and the person cannot undo what they did not do. */
  replace(text: string): void {
    const pieces = diff(this.text, text, COMPARED).map(({ fromA, toA, fromB, toB }) => ({
      from: fromA,
      to: toA,
      insert: text.slice(fromB, toB),
    }));
    const changes = this.#view.state.changes(pieces);
    // By itself, CodeMirror does not hold the words in their place once it has measured every line.
    const place = this.#view.scrollSnapshot().map(changes);
    this.#view.dispatch({
      changes,
      effects: place ?? [],
      annotations: [Transaction.remote.of(true), Transaction.addToHistory.of(false)],
    });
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
