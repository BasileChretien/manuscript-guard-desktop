// The paragraph that a passage stands in, so that a change to some words of it is shown in the text and not
// by itself.

import { placesOf } from "./differences.ts";

/** What stands before the passage in its paragraph, and after it. */
export interface Around {
  before: string;
  after: string;
}

/** How much of a long paragraph is shown on each side, in letters. */
const MOST = 600;
const CUT = "…";
const BETWEEN = /\n[ \t]*\n/g;

/** `null` where the text does not have the passage, or has it more than once: which is meant is then not
 * known. */
export function aroundIn(text: string, passage: string): Around | null {
  const [place, ...others] = placesOf(text, passage);
  if (!place || others.length > 0) return null;
  const [before, after] = [text.slice(0, place.from), text.slice(place.to)];
  const start = [...before.matchAll(BETWEEN)].at(-1);
  const end = after.search(BETWEEN);
  return {
    before: lastOf(before.slice(start ? start.index + start[0].length : 0).trimStart()),
    after: firstOf((end < 0 ? after : after.slice(0, end)).trimEnd()),
  };
}

export const isSameAround = (one: Around | null, other: Around | null): boolean =>
  one?.before === other?.before && one?.after === other?.after;

/** Cut between words, where there is a space to cut at. */
function lastOf(before: string): string {
  if (before.length <= MOST) return before;
  const last = before.slice(-MOST).toWellFormed();
  return CUT + last.slice(Math.max(last.search(/\s/), 0));
}

function firstOf(after: string): string {
  if (after.length <= MOST) return after;
  const first = after.slice(0, MOST).toWellFormed();
  const space = /\s\S*$/.exec(first)?.index ?? first.length;
  return first.slice(0, space) + CUT;
}
