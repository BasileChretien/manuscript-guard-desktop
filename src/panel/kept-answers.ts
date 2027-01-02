// What the authors typed for the points of the panel's readers and did not save, kept until the reader's
// record has it.

import { isObject, isText } from "../findings/findings.ts";
import type { ProjectStore } from "../respond/kept-text.ts";
import type { Kind } from "./answers.ts";
import { Kept } from "./kept.ts";
import type { Answer, Mark } from "./told.ts";

/** What is kept of one point. Who decides is not: it is asked each time. */
export interface KeptWords {
  mark: Mark;
  kind: Kind | null;
  done: string;
  leave: string;
  /** The answer that the point had when the person began. */
  from: Answer | null;
}

/** `tell` is called where something went wrong, or no longer does. */
export const keptAnswers = (store: ProjectStore, tell: () => void): Kept<KeptWords> =>
  new Kept({ store, readOne: readWords, wordsOf, tell });

const wordsOf = ({ mark: { file, id, nth }, done, leave }: KeptWords) => {
  const name = (kind: Kind) => JSON.stringify([file, id, nth, kind]);
  return [[name("done"), done] as const, [name("leave"), leave] as const];
};

function readWords(one: unknown): KeptWords | null {
  if (!isObject(one)) return null;
  const { kind, done, leave } = one;
  const mark = readMark(one.mark);
  const from = one.from === null ? null : readAnswer(one.from);
  if (!mark || from === undefined) return null;
  if (kind !== null && kind !== "done" && kind !== "leave") return null;
  if (typeof done !== "string" || typeof leave !== "string") return null;
  return { mark, kind, done, leave, from };
}

function readMark(one: unknown): Mark | null {
  if (!isObject(one) || typeof one.nth !== "number") return null;
  const { file, id, nth } = one;
  return isText(file) && isText(id) ? { file, id, nth } : null;
}

const isSaid = (one: unknown): one is string | null => one === null || typeof one === "string";

/** `undefined` where it is no answer. */
function readAnswer(one: unknown): Answer | undefined {
  if (!isObject(one)) return undefined;
  const { resolution, resolved_on, overridden, overridden_by } = one;
  if (!isSaid(resolution) || !isSaid(resolved_on)) return undefined;
  if (!isSaid(overridden) || !isSaid(overridden_by)) return undefined;
  return { resolution, resolved_on, overridden, overridden_by };
}
