// What the person has typed for the points of the reviewers and not saved yet. It is here whatever point
// they look at, and is kept on this computer (`kept-text.ts`) until the round's file says it, so that
// closing the app costs none of it. The file can change meanwhile: what it said when they began is
// kept beside what they typed, and neither takes the place of the other without their word.

import { samePath } from "../commands/paths.ts";
import { isObject, isText } from "../findings/findings.ts";
import { saidOf } from "../shell/audit-files.ts";
import { ALL_GOOD, KeptTexts, type OnDisk, type ProjectStore } from "./kept-text.ts";
import { type At, listed, type Point, pointAt, sameAt, type Told } from "./told.ts";

/** What a person writes in a point: the comment, as it should have been taken over from the letter, their
 * answer, and why nothing was changed. */
export const WORDS = ["comment", "answer", "why"] as const;
export type Words = Record<(typeof WORDS)[number], string>;

export interface Draft extends At {
  reviewer: string;
  /** What is not as the file had it. */
  typed: Partial<Words>;
  /** What the file said of the same when they began, and always the comment, which the rest is for. */
  from: Partial<Words>;
}

/** The key of what is typed for a point that the round has not yet. No point of a file has such a one. */
const NEW = "new";
/** Where that is kept: there is one for each round. */
export const newIn = (round: number): At => ({ round, key: NEW, id: "" });
/** What it takes to add a point. */
export interface Begun {
  reviewer: string;
  id: string;
  comment: string;
}

export interface DraftsState extends OnDisk {
  all: readonly Draft[];
  /** Some are kept and could not be read, and nothing typed since has taken their place. `said` is `null`
   * where it is not for Windows' sake. */
  unread: { said: string | null } | null;
}

const NONE: DraftsState = { all: [], unread: null, ...ALL_GOOD };

const wordsOf = ({ comment, answer, why }: Point): Words => ({ comment, answer, why });

export class Drafts {
  readonly #kept: KeptTexts;
  readonly #watchers = new Set<() => void>();
  #state = NONE;
  /** The project they are of. */
  #root: string | null = null;
  /** Counts the projects the person went to. */
  #visit = 0;

  constructor(store: ProjectStore) {
    const tell = () => this.#become(this.#kept.seenFrom(this.#root));
    this.#kept = new KeptTexts(store, tell, hasLost);
  }

  get state(): DraftsState {
    return this.#state;
  }

  readonly subscribe = (watcher: () => void): (() => void) => {
    this.#watchers.add(watcher);
    return () => this.#watchers.delete(watcher);
  };

  /** The person comes to a page of this project, where they are as they left them. */
  async enter(root: string): Promise<void> {
    const isHere = this.#root !== null && samePath(this.#root, root);
    if (isHere && this.#state.unread === null) return;
    this.#visit += 1;
    const visit = this.#visit;
    this.#root = root;
    this.#become({ ...NONE, ...this.#kept.seenFrom(root) });
    // What is typed before the rest is there takes its place on the disk, and so does dropping that again.
    const isTaken = () => this.#state.all !== NONE.all;
    const isUnread = (said: string | null) => {
      if (visit === this.#visit && !isTaken()) this.#become({ unread: { said } });
    };
    // That of the project they left does not wait for its time.
    void this.#kept.now();
    try {
      const held = await this.#kept.of(root).read();
      if (visit !== this.#visit || held === null) return;
      const read = readKept(held);
      if (!read) return isUnread(null);
      if (!isTaken()) return this.#become({ all: read });
      // What was typed since stands before what was kept, and would be all that is.
      const now = this.#state.all;
      this.#hold([...read.filter((one) => !now.some((has) => sameAt(has, one))), ...now]);
    } catch (error) {
      isUnread(saidOf(error));
    }
  }

  of(at: At): Draft | null {
    return this.#state.all.find((one) => sameAt(one, at)) ?? null;
  }

  /** The person has typed this for the point. */
  type(at: At & { reviewer: string }, point: Point, words: Partial<Words>): void {
    const { typed = {}, from = {} } = this.of(at) ?? {};
    const { round, key, id, reviewer } = at;
    const file = wordsOf(point);
    this.#put({ round, key, id, reviewer }, { ...typed, ...words }, { ...file, ...from }, file);
  }

  /** The person has typed this for a point that is to be added to the round. */
  begin(round: number, { reviewer, id, comment }: Begun): void {
    const now: Draft = { ...newIn(round), id, reviewer, typed: { comment }, from: {} };
    this.#hold([...this.#state.all.filter((one) => !sameAt(one, now)), now]);
  }

  /** The person wants none of it. */
  drop(at: At): void {
    if (this.of(at)) this.#hold(this.#state.all.filter((one) => !sameAt(one, at)));
  }

  /** The person wants none of what could not be read. */
  discard(): void {
    if (this.#state.unread !== null) this.#hold([]);
  }

  /** The rounds are read again, and what they say is no longer to be saved. `saved` is what was just
   * written of one point, which is in the file whatever form the engine gave it. */
  meet(told: Told, saved: { at: At; words: Partial<Words> } | null = null): void {
    for (const draft of this.#state.all) {
      const file = pointAt(told, draft)?.point.point;
      if (!file) continue;
      const words = wordsOf(file);
      const its = saved && sameAt(saved.at, draft) ? saved.words : {};
      const typed = { ...draft.typed };
      const from = { ...draft.from };
      for (const one of WORDS) {
        if (its[one] === undefined) continue;
        // What was typed while it was being saved was typed on what is there now.
        from[one] = words[one];
        if (typed[one] === its[one]) delete typed[one];
      }
      this.#put(draft, typed, from, words);
    }
  }

  /** Keeps at once what is still to be kept, as the app closes. */
  keepNow(): Promise<void> {
    return this.#kept.now();
  }

  /** What is typed for this point, less what its file says already. */
  #put(
    { round, key, id, reviewer }: At & { reviewer: string },
    typed: Partial<Words>,
    from: Partial<Words>,
    file: Words,
  ): void {
    const left = WORDS.filter((one) => typed[one] !== undefined && typed[one] !== file[one]);
    const its = (words: Partial<Words>) => Object.fromEntries(left.map((one) => [one, words[one]]));
    const began = { ...its(from), comment: from.comment ?? file.comment };
    const now: Draft = { round, key, id, reviewer, typed: its(typed), from: began };
    const { all } = this.#state;
    const was = all.find((one) => sameAt(one, now));
    if (JSON.stringify(was) === JSON.stringify(now) || (!was && left.length === 0)) return;
    if (left.length === 0) this.#hold(all.filter((one) => one !== was));
    else this.#hold(was ? all.map((one) => (one === was ? now : one)) : [...all, now]);
  }

  /** They are these now, here and on the disk. */
  #hold(all: readonly Draft[]): void {
    this.#become({ all, unread: null });
    if (this.#root === null) return;
    const its = this.#kept.of(this.#root);
    if (all.length === 0) its.drop();
    else its.keep(JSON.stringify({ all }));
  }

  #become(change: Partial<DraftsState>): void {
    this.#state = { ...this.#state, ...change };
    for (const watcher of this.#watchers) watcher();
  }
}

/** Which words of the file are no longer those the person began from, and not what they typed. */
export const movedSince = ({ typed, from }: Draft, point: Point): (keyof Words)[] =>
  WORDS.filter((one) => typed[one] !== undefined && wordsOf(point)[one] !== from[one]);

/** The comment that the rest was typed for, where the point of that number has another one now: a point
 * can be put in before it, and the numbers move. */
export const writtenFor = ({ typed, from }: Draft, point: Point): string | null =>
  typed.comment === undefined && from.comment !== undefined && from.comment !== point.comment
    ? from.comment
    : null;

/** Those of points that are no longer in the rounds. */
export const homeless = (all: readonly Draft[], told: Told): Draft[] =>
  all.filter((one) => {
    const round = told.rounds.find(({ round }) => round === one.round);
    // Of a file that cannot be read nothing is known.
    if (round && !round.readable) return false;
    return !round || (one.key !== NEW && !listed(round).some(({ key }) => key === one.key));
  });

/** Whether something that was typed is there no more: it was saved, or the person wants none of it. */
function hasLost(before: string, now: string): boolean {
  const [was, is] = [readKept(before) ?? [], readKept(now) ?? []];
  return was.some((one) => {
    const left = is.find((its) => sameAt(its, one))?.typed ?? {};
    return WORDS.some((name) => one.typed[name] !== undefined && left[name] === undefined);
  });
}

function readKept(held: string): Draft[] | null {
  try {
    const kept: unknown = JSON.parse(held);
    if (!isObject(kept) || !Array.isArray(kept.all)) return null;
    const all = kept.all.map(readDraft);
    return all.every((one) => one !== null) ? all : null;
  } catch {
    return null;
  }
}

function readDraft(one: unknown): Draft | null {
  if (!isObject(one) || typeof one.round !== "number") return null;
  const { round, key, id, reviewer } = one;
  const [typed, from] = [readWords(one.typed), readWords(one.from)];
  // A point that is to be added can have no number yet, and no reviewer.
  if (typeof id !== "string" || typeof reviewer !== "string") return null;
  if (!isText(key) || !typed || !from) return null;
  return { round, key, id, reviewer, typed, from };
}

function readWords(words: unknown): Partial<Words> | null {
  if (!isObject(words)) return null;
  const its: Partial<Words> = {};
  for (const one of WORDS) {
    const said = words[one];
    if (said === undefined) continue;
    if (typeof said !== "string") return null;
    its[one] = said;
  }
  return its;
}
