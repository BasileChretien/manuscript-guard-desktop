// The list the engine offers where the person types, at the cursor. What is typed on goes into the text
// and is searched for, so that nobody who knows a name has to choose it from a list.

import {
  acceptCompletion,
  autocompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult,
  closeCompletion,
  completionStatus,
  insertCompletionText,
  moveCompletionSelection,
  pickedCompletion,
  selectedCompletion,
  startCompletion,
} from "@codemirror/autocomplete";
import { EditorState, type Extension, Prec } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { type Offer, type Offers, sought } from "./offers.ts";

/** Says what there is to choose at this place of the text, and `null` where that is nothing. */
export type AskOffers = (text: string, at: number) => Promise<Offers | null>;

/** What begins a name, in Markdown and in LaTeX: the engine is asked once one is typed. */
const BEGINS = /[{@]/;
/** A comma in the braces of LaTeX, which another name follows. */
const NEXT = /\{[^{}]*,$/;
/** What may be typed on without the engine being asked again whether that is still a name. */
const NAME = /^[\p{L}\p{M}\p{N}_.:-]*$/u;
const NAME_OR_WORDS = /^[\p{L}\p{M}\p{N}_.: -]*$/u;

interface Row extends Completion {
  /** Whether all it would write is typed already. */
  isWhole: boolean;
  about: string;
  /** Whether that is its title, which is not in the engine's words, nor in English for that. */
  isTitle: boolean;
}

/** The list, asked of `ask` and called `label`. */
export function offering(ask: AskOffers, label: string): Extension {
  /** Which name the person is typing, by how many were begun, and 0 where it is none. */
  let typing = 0;
  let begun = 0;

  const source = async (context: CompletionContext): Promise<CompletionResult | null> => {
    const which = typing;
    if (which === 0 && !context.explicit) return null;
    // Typed on while the engine looks, it is asked again of the text as it is then.
    context.addEventListener("abort", () => {}, { onDocChange: true });
    // Half a word of an input method can have a space in it, and no name has: the whole word may be one.
    const isHalf = context.view?.composing === true;
    const got = await ask(context.state.doc.toString(), context.pos);
    // Somebody who has gone elsewhere since would have it over what they look at.
    if (context.aborted || !context.view?.hasFocus) return null;
    if (got === null && which === typing && !isHalf) typing = 0;
    return got && listed(got, got.from, got.to, context);
  };

  return [
    EditorState.phrases.of({ Completions: label }),
    autocompletion({
      override: [source],
      defaultKeymap: false,
      icons: false,
      addToOptions: [{ render: (one) => aboutOf(one as Row), position: 90 }],
    }),
    // Before the keys of the text.
    Prec.highest(
      keymap.of([
        { key: "Ctrl-Space", run: startCompletion },
        { key: "ArrowDown", run: moveCompletionSelection(true) },
        { key: "ArrowUp", run: moveCompletionSelection(false) },
        { key: "PageDown", run: moveCompletionSelection(true, "page") },
        { key: "PageUp", run: moveCompletionSelection(false, "page") },
        { key: "Enter", run: takes },
        // It leaves the text, and must not come to the list, which the browser would take it to.
        { key: "Tab", run: leaves, shift: leaves },
        {
          key: "Escape",
          run: (view) => {
            // It stays away until another name is begun.
            typing = 0;
            return closeCompletion(view);
          },
        },
      ]),
    ),
    EditorView.updateListener.of(({ transactions, view }) => {
      for (const one of transactions) {
        // After one that was chosen another may follow, as in a citation of LaTeX.
        let begins = one.isUserEvent("input.complete");
        one.changes.iterChanges((_from, _to, _start, end, written) => {
          if (!one.isUserEvent("input.type")) return;
          const { from, text } = one.newDoc.lineAt(end);
          const isNext = written.toString() === "," && NEXT.test(text.slice(0, end - from));
          begins ||= isNext || BEGINS.test(written.toString());
        });
        if (!begins) continue;
        begun += 1;
        typing = begun;
      }
      // Once a slip has left nothing to list, only the next letter would bring the list back.
      const isTakenBack = transactions.some((one) => one.isUserEvent("delete.backward"));
      if (isTakenBack && typing !== 0 && completionStatus(view.state) === null)
        startCompletion(view);
    }),
    LOOK,
  ];
}

const leaves = (view: EditorView): boolean => {
  closeCompletion(view);
  return false;
};

/** Enter takes the row, but is what it is in any text where nothing of the name is left to write. */
const takes = (view: EditorView): boolean =>
  (selectedCompletion(view.state) as Row | null)?.isWhole ? leaves(view) : acceptCompletion(view);

/** Those that have what is typed there, in the place of that. */
function listed(
  offers: Offers,
  from: number,
  to: number,
  { state, pos }: CompletionContext,
): CompletionResult {
  const typed = state.sliceDoc(from, pos);
  return {
    from,
    to,
    filter: false,
    options: sought(offers.all, typed).map((one) => rowOf(one, typed)),
    update: (_now, start, end, context) => {
      const still = context.state.sliceDoc(start, context.pos);
      if (!(offers.works ? NAME : NAME_OR_WORDS).test(still)) return null;
      return listed(offers, start, end, context);
    },
  };
}

function rowOf({ name, shown, about, searched, text }: Offer, typed: string): Row {
  const [first = ""] = about.split("\n");
  return {
    label: name,
    displayLabel: shown || name,
    ...(shown && { detail: name }),
    isWhole: text === typed,
    about: first,
    // The title is searched in, and what the engine says of it is not.
    isTitle: searched.endsWith(first),
    apply: (view, picked, from, to) =>
      view.dispatch({
        ...insertCompletionText(view.state, text, from, to),
        annotations: pickedCompletion.of(picked),
      }),
  };
}

/** Its title, or else the first thing the engine says of it, on a line of its own. */
function aboutOf({ about, isTitle }: Row): HTMLElement {
  const line = document.createElement("div");
  line.className = "cm-offer-about";
  line.dataset.from = isTitle ? "person" : "engine";
  if (!isTitle) line.lang = "en";
  line.textContent = about;
  return line;
}

const LOOK = EditorView.theme({
  ".cm-tooltip.cm-tooltip-autocomplete": {
    border: "1px solid var(--muted)",
    borderRadius: "8px",
    background: "var(--card)",
    color: "var(--ink)",
    overflow: "hidden",
  },
  ".cm-tooltip.cm-tooltip-autocomplete > ul": {
    maxWidth: "min(34rem, 90vw)",
    maxHeight: "16rem",
    fontFamily: "var(--sans)",
  },
  ".cm-tooltip.cm-tooltip-autocomplete > ul > li": {
    padding: "0.35rem 0.75rem",
    lineHeight: "1.4",
  },
  ".cm-tooltip-autocomplete ul li[aria-selected]": {
    background: "var(--teal-soft)",
    color: "var(--ink)",
    // Not by its colour alone.
    boxShadow: "inset 4px 0 0 var(--teal)",
  },
  ".cm-completionLabel": { fontWeight: "600" },
  ".cm-completionDetail": {
    marginLeft: "0.75em",
    fontFamily: "var(--mono)",
    fontSize: "0.9em",
    fontStyle: "normal",
  },
  ".cm-offer-about": {
    overflow: "hidden",
    color: "var(--muted)",
    fontSize: "0.9em",
    textOverflow: "ellipsis",
  },
});
