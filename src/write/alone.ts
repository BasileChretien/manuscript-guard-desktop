// Where a code can stand on a line of its own, near the person: behind the paragraph, the list or the
// listing they are in, and never inside it. The statement on the use of AI is put in the text so.

import type { Format } from "../engine/texts.ts";
import type { Span } from "../findings/lines.ts";
import { blocksOf, isIn as holds, lineAt } from "./blocks.ts";
import { commentsIn } from "./codes.ts";
import { bindingsIn, type Here } from "./place.ts";
import type { Change } from "./putting.ts";

/** What puts it there, or `null` where nothing is printed, as in the settings above a text. */
export function aloneAt(here: Here, code: string, format: Format): Change | null {
  const { text, to: at } = here;
  const { body, blocks } = blocksOf(text, format);
  if (!holds(body, at)) return null;
  const line = lineAt(text, at);
  const block = blocks.find(({ from, to }) => from <= line.to && line.from <= to);
  const over = block ? behind(text, block, body) : within(line, body);
  const before = text.slice(0, over.from);
  const after = text.slice(over.to);
  const written = apartFrom(before) + code;
  return { ...over, text: written + aheadOf(after), cursor: over.from + written.length };
}

/** The ends of what stands before a change and behind it, for the person to see where it goes. */
export function beside(
  text: string,
  { from, to }: Span,
): { before: Here | null; after: Here | null } {
  const before = text.slice(0, from).trimEnd().length;
  const after = to + text.slice(to).search(/\S/);
  return {
    before: before > 0 ? { text, from: before, to: before } : null,
    after: after >= to ? { text, from: after, to: after } : null,
  };
}

/** At the end of its last line, with the spaces there. */
function behind(text: string, { to }: Span, body: Span): Span {
  const end = Math.min(lineAt(text, to).to, body.to);
  return { from: end, to: end };
}

const within = ({ from, to }: Span, body: Span): Span => ({
  from: Math.max(from, body.from),
  to: Math.min(to, body.to),
});

/** The empty line between what stands before it and the code. */
function apartFrom(before: string): string {
  if (before === "" || /\n[ \t]*\n$/.test(before)) return "";
  return before.endsWith("\n") ? "\n" : "\n\n";
}

/** And between the code and what comes behind it. */
function aheadOf(after: string): string {
  if (after.trim() === "" || /^[ \t]*\n[ \t]*\n/.test(after)) return "";
  return /^[ \t]*\n/.test(after) ? "\n" : "\n\n";
}

/** Whether a text of this format can have this code. */
export const suits = (code: string, format: Format): boolean => nameOf(code, format) !== undefined;

const nameOf = (code: string, format: Format): string | undefined => {
  const [one] = bindingsIn(code, format);
  return one && code.slice(one.name.from, one.name.to);
};

/** Whether this text has the code already, in no comment. */
export function isIn(text: string, code: string, format: Format): boolean {
  const name = nameOf(code, format);
  const comments = format === "latex" ? latexComments(text) : commentsIn(text, () => false);
  return bindingsIn(text, format).some(
    ({ from, name: its }) =>
      text.slice(its.from, its.to) === name && !comments.some((one) => holds(one, from)),
  );
}

const latexComments = (text: string): Span[] =>
  [...text.matchAll(/\\[\s\S]|%[^\n]*/g)].flatMap(({ index, 0: all }) =>
    all.startsWith("%") ? [{ from: index, to: index + all.length }] : [],
  );
