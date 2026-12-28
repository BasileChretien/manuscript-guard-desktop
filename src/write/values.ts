// The codes of the text as the reader will see them: a result as its value, a work by its authors and
// year. The text itself is untouched, and each is passed, moved and deleted as one character.

import { syntaxTree } from "@codemirror/language";
import { type EditorState, StateEffect, StateField, type Transaction } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, WidgetType } from "@codemirror/view";
import { type Code, codesIn, commentsIn } from "./codes.ts";
import { moved } from "./differences.ts";
import type { Usable } from "./usable.ts";

interface Values {
  usable: Usable | null;
  /** All there are in the text. */
  codes: readonly Code[];
  /** Whether the person is still typing the one that ends at the cursor. */
  typing: boolean;
  /** Whether a word is being written with an input method. */
  writing: boolean;
  drawn: DecorationSet;
}

/** Shows what these say from now on, or no value at all. */
const uses = StateEffect.define<Usable | null>();
/** Reads the text again, once a word is written. */
const reads = StateEffect.define<null>();

/** What is shown in the place of a code. */
class Shown extends WidgetType {
  readonly #says: string;
  readonly #kind: string;

  constructor({ shows, of }: Code) {
    super();
    this.#says = shows;
    this.#kind = of.kind;
  }

  override eq(other: Shown): boolean {
    return other.#says === this.#says && other.#kind === this.#kind;
  }

  toDOM(): HTMLElement {
    const box = document.createElement("span");
    box.className = "cm-value";
    box.dataset.kind = this.#kind;
    box.textContent = this.#says;
    return box;
  }

  /** A press on it is one on the text, and puts the cursor beside it. */
  override ignoreEvent(): boolean {
    return false;
  }
}

const AT_FIRST: Values = {
  usable: null,
  codes: [],
  typing: false,
  writing: false,
  drawn: Decoration.none,
};

const FIELD = StateField.define<Values>({
  create: () => AT_FIRST,
  update: (values, transaction) => {
    const { changes, docChanged, effects, selection, startState, state } = transaction;
    const given = effects.find((one) => one.is(uses));
    const isWritten = effects.some((one) => one.is(reads));
    // To draw a line again in which a word is being written with an input method would break the word.
    const writing = !isWritten && (values.writing || transaction.isUserEvent("input.type.compose"));
    if (writing) {
      if (!docChanged) return { ...values, writing };
      const codes = values.codes.map((one) => ({ ...one, ...moved(one, changes) }));
      return { ...values, codes, writing, drawn: values.drawn.map(changes) };
    }
    const isParsed = syntaxTree(startState) !== syntaxTree(state);
    const isRead = !given && !isWritten && !docChanged && !isParsed;
    if (isRead && !selection) return values;
    const usable = given ? given.value : values.usable;
    const codes = isRead ? values.codes : codesOf(state, usable);
    // To take back a letter of it is to go on with it, and one that was chosen from a list is whole.
    const isTyped =
      (transaction.isUserEvent("input") && !transaction.isUserEvent("input.complete")) ||
      (values.typing && isOfName(transaction));
    const typing = docChanged ? isTyped : values.typing && !selection;
    return { usable, codes, typing, writing, drawn: drawn(codes, state, typing) };
  },
  provide: (field) => [
    EditorView.decorations.from(field, ({ drawn }) => drawn),
    EditorView.atomicRanges.of((view) => view.state.field(field).drawn),
  ],
});

/** Whether only letters of a name were deleted: with what stands after a citation, its key is whole. */
function isOfName(transaction: Transaction): boolean {
  let isIt = transaction.isUserEvent("delete");
  transaction.changes.iterChanges((from, to) => {
    isIt &&= /^[\p{L}\p{M}\p{N}_-]*$/u.test(transaction.startState.sliceDoc(from, to));
  });
  return isIt;
}

/** What the build prints as it is written. */
const LISTINGS = ["InlineCode", "FencedCode"];
const INDENTED = ["CodeBlock"];

/** The codes the reader will see something for: none in a comment, which is not printed. A result is
 * printed in a listing too, and no citation. */
function codesOf(state: EditorState, usable: Usable | null): Code[] {
  if (usable === null) return [];
  const text = state.doc.toString();
  const comments = commentsIn(text, (at) => isIn(state, at, LISTINGS));
  return codesIn(text, usable).filter(
    ({ from, of }) =>
      !comments.some((one) => one.from < from && from < one.to) &&
      !(of.kind === "work" && isListed(state, from)),
  );
}

const isListed = (state: EditorState, at: number): boolean =>
  isIn(state, at, LISTINGS) || (isIn(state, at, INDENTED) && !isInFootnote(state, at));

function isIn(state: EditorState, at: number, names: readonly string[]): boolean {
  for (let node = syntaxTree(state).resolveInner(at, 1); ; node = node.parent) {
    if (names.includes(node.name)) return true;
    if (!node.parent) return false;
  }
}

const FOOTNOTE = /^ {0,3}\[\^[^\]\s]+\]:/;

/** Whether this is a later paragraph of a footnote, which is indented as a listing is. A listing in one is
 * indented by as much again. */
function isInFootnote({ doc }: EditorState, at: number): boolean {
  let line = doc.lineAt(at);
  if (/^(?: {4}|\t){2}/.test(line.text)) return false;
  const above = () => doc.line(line.number - 1);
  while (line.number > 1 && /^(?:\s*$| {4}|\t)/.test(line.text)) line = above();
  // Up to where that paragraph begins.
  while (line.number > 1 && !FOOTNOTE.test(line.text) && above().text.trim()) line = above();
  return FOOTNOTE.test(line.text);
}

/** Not the one the person is in the middle of: it would close over the cursor. */
const isDrawn = (
  { from, to, open }: Code,
  { selection }: EditorState,
  typing: boolean,
): boolean => {
  const { head } = selection.main;
  return !(from < head && head < to) && !(open && typing && head === to);
};

const drawn = (codes: readonly Code[], state: EditorState, typing: boolean): DecorationSet =>
  Decoration.set(
    codes
      .filter((one) => isDrawn(one, state, typing))
      .map((one) => Decoration.replace({ widget: new Shown(one) }).range(one.from, one.to)),
  );

/** On a tint that says it is not typed, with a line around it where a screen shows no tint. */
const LOOK = EditorView.theme({
  ".cm-value": {
    padding: "0.05em 0.25em",
    border: "1px solid var(--line)",
    borderRadius: "4px",
    background: "var(--teal-soft)",
    color: "var(--ink)",
    // Beside words that are read from the right, neither takes the other's place.
    unicodeBidi: "isolate",
  },
  ".cm-value[data-kind=work]": { background: "var(--paper)" },
  ".cm-value[data-kind=step]": { borderStyle: "dashed", fontStyle: "italic" },
});

export const VALUES = [FIELD, LOOK];

/** Shows values as these say, in the place of those there are. */
export const using = (usable: Usable | null) => uses.of(usable);
/** Shows them again after a word was written, where that held them. */
export const reading = (state: EditorState): StateEffect<unknown>[] =>
  state.field(FIELD, false)?.writing ? [reads.of(null)] : [];

/** The result or the work the cursor is at, where its value is shown: the one after the cursor, or the
 * one before it. */
export function codeAt(state: EditorState): Code["of"] | null {
  const { codes = [], typing = false } = state.field(FIELD, false) ?? {};
  const { head, empty } = state.selection.main;
  if (!empty) return null;
  const here = codes.filter((one) => isDrawn(one, state, typing));
  const it = here.find(({ from }) => from === head) ?? here.find(({ to }) => to === head);
  return it?.of ?? null;
}
