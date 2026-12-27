// The findings as they stand in the editor: underlined, and moved with the words around them.

import {
  Annotation,
  type ChangeSet,
  type EditorState,
  StateEffect,
  StateField,
  Transaction,
} from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView } from "@codemirror/view";
import type { Severity } from "../findings/findings.ts";
import type { Span } from "../findings/lines.ts";
import { moved } from "./differences.ts";
import type { Mark } from "./found-in-text.ts";

/** A mark, and where it is in the editor now. */
interface Placed extends Span {
  mark: Mark;
}

interface Marks {
  /** By where they stand. */
  placed: readonly Placed[];
  drawn: DecorationSet;
  /** Which of those where the cursor is the person was led to, by its number among them. */
  led: number | null;
}

/** Shows these in the place of those there are. */
const shows = StateEffect.define<readonly Placed[]>();
/** The person is led to one, by its number among those that begin there. */
const leads = Annotation.define<number>();

/** CodeMirror's own underline is an image, which the window's content policy refuses. */
const DRAWN = {
  fail: Decoration.mark({ class: "cm-found", attributes: { "data-severity": "fail" } }),
  warn: Decoration.mark({ class: "cm-found", attributes: { "data-severity": "warn" } }),
  info: Decoration.mark({ class: "cm-found", attributes: { "data-severity": "info" } }),
} satisfies Record<Severity, Decoration>;

const FIELD = StateField.define<Marks>({
  create: () => ({ placed: [], drawn: Decoration.none, led: null }),
  update: (marks, transaction) => {
    const { changes, docChanged, effects } = transaction;
    const led = transaction.annotation(leads) ?? (isOwn(transaction) ? null : marks.led);
    const now = effects.find((one) => one.is(shows));
    if (now) return { placed: now.value, drawn: drawn(now.value), led };
    if (!docChanged) return led === marks.led ? marks : { ...marks, led };
    return { placed: along(marks.placed, changes), drawn: marks.drawn.map(changes), led };
  },
  provide: (field) => EditorView.decorations.from(field, ({ drawn }) => drawn),
});

/** Not by its colour alone: what must be fixed is a wave, what to look at a line, and the rest dots. */
const LOOK = EditorView.theme({
  ".cm-found": {
    textDecoration: "underline dotted 2px var(--muted)",
    textDecorationSkipInk: "none",
    textUnderlineOffset: "3px",
  },
  ".cm-found[data-severity=warn]": { textDecoration: "underline solid 2px var(--teal)" },
  ".cm-found[data-severity=fail]": { textDecoration: "underline wavy 2px var(--coral)" },
});

export const MARKS = [FIELD, LOOK];

/** Whether the person moved the cursor or typed, and nothing else did it for them. */
const isOwn = (one: Transaction): boolean =>
  (one.selection !== undefined || one.docChanged) && !one.annotation(Transaction.remote);

const along = (placed: readonly Placed[], changes: ChangeSet): Placed[] =>
  placed.map((one) => ({ mark: one.mark, ...moved(one, changes) }));

/** One whose words are gone is still among those there are, with nothing to underline. */
const drawn = (placed: readonly Placed[]): DecorationSet =>
  Decoration.set(
    placed
      .filter(({ from, to }) => from < to)
      .map(({ mark, from, to }) => DRAWN[mark.severity].range(from, to)),
    true,
  );

/** Shows these marks, each at its place in the text the editor has. */
export const showing = (marks: readonly Mark[], places: readonly Span[]) =>
  shows.of(
    marks.flatMap((mark, at) => {
      const place = places[at];
      return place ? [{ mark, from: place.from, to: place.to }] : [];
    }),
  );

/** The mark the cursor is at: the one the person was led to, or the one with the fewest words. */
export function markAt(state: EditorState): Mark | null {
  const { placed, led } = state.field(FIELD);
  const { head } = state.selection.main;
  if (led !== null) {
    const it = placed.filter(({ from }) => from === head)[led];
    if (it) return it.mark;
  }
  const around = placed.filter(({ from, to }) => from <= head && head <= to);
  const [least] = around.sort((one, other) => one.to - one.from - (other.to - other.from));
  return least?.mark ?? null;
}

/** The one to lead to from the cursor, after it or before it, and from the end to the start. */
export function nextMark(state: EditorState, back: boolean): Mark | null {
  const { placed, led } = state.field(FIELD);
  const { head } = state.selection.main;
  const first = placed.findIndex(({ from }) => from >= head);
  const it = led === null ? -1 : first + led;
  if (led !== null && placed[it]?.from === head) {
    return placed.at((it + (back ? -1 : 1)) % placed.length)?.mark ?? null;
  }
  if (back) return placed.at(first < 0 ? -1 : first - 1)?.mark ?? null;
  return placed[Math.max(first, 0)]?.mark ?? null;
}

/** Leads the cursor to this mark, with its words in view. */
export function leading(state: EditorState, mark: Mark) {
  const { placed } = state.field(FIELD);
  const it = placed.find((one) => one.mark === mark);
  if (!it) return null;
  const here = placed.filter(({ from }) => from === it.from);
  return {
    selection: { anchor: it.from },
    effects: EditorView.scrollIntoView(it.from, { y: "center" }),
    annotations: leads.of(here.indexOf(it)),
  };
}
