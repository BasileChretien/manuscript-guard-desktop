// Who reads the next round of the panel: its reviewers, what each looks at, and who reads as them. The
// engine says it and writes it (`review --panel`), one change at a time, on the person's own press. The
// round of the analysis plan is not in it.

import { samePath } from "../commands/paths.ts";
import { type Outcome, waitsAfter } from "../engine/client.ts";
import { documentOf } from "../engine/providers.ts";
import type { Turns } from "../project/turns.ts";
import { Store } from "../settings/store.ts";
import type { NotDone } from "./models.ts";

/** What a round that is not written yet can begin with: the engine's own reviewers, or those of the round
 * before. */
export type From = "starter" | "before";

export interface Reviewer {
  id: string;
  role: string | null;
  /** What they look at. */
  remit: string;
  why: string | null;
  /** Who reads as them. One with no name is every model of the paper's list, or whoever files it. */
  asked: { reader: string | null; read: boolean }[];
  /** Whether somebody has read as them. What they were asked then stays. */
  read: boolean;
}

export interface PanelOfRound {
  round: number;
  file: string;
  /** Of the file, or `null` where nothing is written yet. */
  digest: string | null;
  from: "file" | From;
  /** The round these are of, where they are of the one before. */
  before: number | null;
  starts: From[];
  reviewers: Reviewer[];
}

/** What a person says of a reviewer. */
export interface Words {
  role: string;
  remit: string;
  why: string;
}
export const NO_WORDS: Words = { role: "", remit: "", why: "" };

export const wordsOf = ({ role, remit, why }: Reviewer): Words => ({
  ...{ role: role ?? "", remit, why: why ?? "" },
});

export type Change =
  /** Writes the round with the reviewers it begins with. */
  | { kind: "start" }
  | { kind: "add"; words: Words }
  | { kind: "words"; reviewer: Reviewer; words: Words }
  | { kind: "readers"; reviewer: Reviewer; readers: readonly string[] }
  | { kind: "out"; reviewer: Reviewer };

/** What a change is about: a reviewer's name, or `null` for one that is new, or for the round. */
export const aboutOf = (change: Change): string | null =>
  "reviewer" in change ? change.reviewer.id : null;

/** How the last change went. */
export interface Last {
  folder: string;
  kind: Change["kind"];
  about: string | null;
  how:
    | { kind: "written" }
    /** Nothing was asked: a reading that was begun could not be read, and whoever is added could get the
     * name of its reviewer. */
    | { kind: "unread" }
    /** `not-known`: it can have been written, and what is shown says whether it was. */
    | ({ kind: "refused"; why: "engine" | "not-known" } & NotDone);
}

/** What is typed for a reviewer, or for a new one, and not written. */
interface Typed {
  folder: string;
  about: string | null;
  words: Words;
  /** What was said of the reviewer as the page last showed them, so that it is known which words are the
   * person's. `null` for a new one. */
  from: Words | null;
}

export interface WhoState {
  /** The folder of the paper that all of this is of. */
  folder: string | null;
  doing: "looking" | "changing" | null;
  /** The command of an AI agent that this waits for, or `null` where it waits for none. */
  waitsFor: string | null;
  /** The last the engine said. It stays until it says another. */
  told: PanelOfRound | null;
  failed: NotDone | null;
  last: Last | null;
  typed: readonly Typed[];
}

export class WhoReads extends Store<WhoState> {
  readonly #engine: Pick<Turns, "run">;
  readonly #hearing: Hearing;

  constructor(engine: Pick<Turns, "run">, hearing: Hearing) {
    super({
      ...{ folder: null, doing: null, waitsFor: null, told: null, failed: null, last: null },
      typed: [],
    });
    this.#engine = engine;
    this.#hearing = hearing;
  }

  get busy(): boolean {
    return this.state.doing !== null;
  }

  /** Asks who reads. A round that is not written begins with the reviewers of the round before, where there
   * is one, unless the person wants the engine's own. */
  async look(folder: string, from: From = "before"): Promise<void> {
    if (this.busy) return;
    const isSame = this.state.folder !== null && samePath(this.state.folder, folder);
    const { told, last } = isSame ? this.state : { told: null, last: null };
    this.become({ folder, doing: "looking", told, last, failed: null });
    const [now] = await Promise.all([this.#asks(folder, from), this.#hearing.enters(folder)]);
    this.become({ doing: null, waitsFor: null, ...this.#with(folder, now) });
  }

  /** What is typed goes with who reads by now: the words that the person left as they were are those that
   * are there now, or somebody else's would be put back with their next change. */
  #with(folder: string, now: Partial<WhoState>): Partial<WhoState> {
    const { told } = now;
    if (!told) return now;
    const follows = (one: Typed): Typed => {
      const reviewer = told.reviewers.find(({ id }) => id === one.about);
      if (!reviewer || !one.from || !samePath(one.folder, folder)) return one;
      const words = wordsOf(reviewer);
      const own = othersIn(one.words, one.from).map((key) => [key, one.words[key]]);
      return { ...one, from: words, words: { ...words, ...Object.fromEntries(own) } };
    };
    return { ...now, typed: this.state.typed.map(follows) };
  }

  /** A round that is written begins with nothing else, so it is asked first whether it is. */
  async #asks(folder: string, from: From): Promise<Partial<WhoState>> {
    const first = await this.#run(folder, {});
    const told = panelOf(first.outcome);
    if (!told) return { failed: first };
    const isSo = told.from === "file" || told.from === from || !told.starts.includes(from);
    if (isSo) return { told, failed: null };
    const other = await this.#run(folder, { from_: from });
    const now = panelOf(other.outcome);
    return now ? { told: now, failed: null } : { failed: other };
  }

  /** Has the engine write it, and gives whether it said that it did. To be called on the person's own
   * press, and by nothing else. */
  async change(change: Change): Promise<boolean> {
    const { folder, told } = this.state;
    if (this.#hearing.isHeld() || folder === null || !told) return false;
    this.become({ doing: "changing", last: null });
    const { round, digest, from } = told;
    const its = { folder, kind: change.kind, about: aboutOf(change) };
    if (change.kind === "add") {
      // What was begun and could not be read before has a name too, which no other is to get.
      await this.#hearing.enters(folder);
      if (this.#hearing.isUnread(folder)) {
        this.become({ doing: null, last: { ...its, how: { kind: "unread" } } });
        return false;
      }
    }
    const typed = this.state.typed.filter((one) => samePath(one.folder, folder));
    const taken = [...this.#hearing.begun(folder), ...typed.flatMap(({ about }) => about ?? [])];
    const done = await this.#run(folder, {
      ...{ round, panel_digest: digest ?? "none" },
      ...(digest === null && { from_: from }),
      ...valuesOf(change, told, taken),
    });
    const now = panelOf(done.outcome);
    if (now) {
      const typed =
        "words" in change ? this.#typedSince(folder, its.about, change.words) : this.state.typed;
      this.become({
        ...{ told: now, typed, failed: null, doing: null, waitsFor: null },
        last: { ...its, how: { kind: "written" } },
      });
      this.#hearing.changed();
      return true;
    }
    const why = isRefusal(done.outcome) ? "engine" : "not-known";
    this.become({ last: { ...its, how: { kind: "refused", why, ...done } } });
    // One that has stopped is started again by the person, and not by this.
    const was = from === "file" ? "before" : from;
    const again = done.outcome.kind === "lost" ? {} : await this.#asks(folder, was);
    this.become({ ...this.#with(folder, again), doing: null, waitsFor: null });
    if (why === "not-known") this.#hearing.changed();
    return false;
  }

  /** What is typed for this reviewer, or for a new one. */
  of(folder: string, about: string | null): Words | null {
    return this.state.typed.find(isAt(folder, about))?.words ?? null;
  }

  type(folder: string, about: string | null, words: Words): void {
    const from = this.#saidOf(folder, about);
    this.become({ typed: [...this.#without(folder, about), { folder, about, words, from }] });
  }

  drop(folder: string, about: string | null): void {
    this.become({ typed: this.#without(folder, about) });
  }

  /** What is typed once these words are written. Where the person has typed since they pressed, that was
   * not sent, and stays as a change to what was. */
  #typedSince(folder: string, about: string | null, sent: Words): readonly Typed[] {
    const isIt = isAt(folder, about);
    return this.state.typed.flatMap((one) => {
      if (!isIt(one)) return [one];
      return othersIn(one.words, sent).length === 0 ? [] : [{ ...one, from: sent }];
    });
  }

  /** What the page shows of this reviewer. */
  #saidOf(folder: string, about: string | null): Words | null {
    const { folder: of, told } = this.state;
    if (!told || of === null || !samePath(of, folder)) return null;
    const reviewer = told.reviewers.find(({ id }) => id === about);
    return reviewer ? wordsOf(reviewer) : null;
  }

  #without(folder: string, about: string | null): readonly Typed[] {
    const isIt = isAt(folder, about);
    return this.state.typed.filter((one) => !isIt(one));
  }

  async #run(folder: string, given: Record<string, unknown>): Promise<NotDone> {
    let said = "";
    const values = { panel: true, json: true, ...given };
    const outcome = await this.#engine.run({ command: "review", values, folder }, (event) => {
      if (event.kind === "output") said += event.stream === "stderr" ? event.text : "";
      else this.become({ waitsFor: waitsAfter(event) });
    }).ended;
    return { outcome, said };
  }
}

interface Hearing {
  /** Whether the engine does something for the page. */
  isHeld: () => boolean;
  /** The person comes to this paper, before who reads it is shown. */
  enters: (folder: string) => Promise<void>;
  /** Somebody else reads now, or something else. */
  changed: () => void;
  /** As whom a reading of this paper is begun. They can have been taken out of the round since. */
  begun: (folder: string) => readonly string[];
  /** Whether one that was begun is kept on this computer and could not be read. */
  isUnread: (folder: string) => boolean;
}

const isAt = (folder: string, about: string | null) => (one: Typed) =>
  one.about === about && samePath(one.folder, folder);

const panelOf = (outcome: Outcome): PanelOfRound | null =>
  documentOf<PanelOfRound>(outcome, "manuscript-guard/review-panel/1");

/** Whether nothing was written. The engine refuses with exit status 2. */
const isRefusal = (outcome: Outcome): boolean =>
  outcome.kind === "done"
    ? outcome.exit === 2
    : !["late", "lost"].includes(outcome.kind) &&
      !(outcome.kind === "stopped" && !outcome.isUnbegun);

function valuesOf(
  change: Change,
  { reviewers }: PanelOfRound,
  taken: readonly string[],
): Record<string, unknown> {
  switch (change.kind) {
    case "start":
      return { start: true };
    case "add": {
      const { role, remit, why } = trimmed(change.words);
      // A reading that is begun, or words that are typed, stay those of the reviewer they are of.
      const reviewer = newName(role, new Set([...reviewers.map((one) => one.id), ...taken]));
      return { reviewer, remit, ...(role && { role }), ...(why && { why }) };
    }
    case "words": {
      const now = trimmed(change.words);
      const changed = othersIn(now, wordsOf(change.reviewer)).map((one) => [one, now[one]]);
      return { reviewer: change.reviewer.id, ...Object.fromEntries(changed) };
    }
    case "readers": {
      const { reviewer, readers } = change;
      return { reviewer: reviewer.id, read_by: readers.length > 0 ? readers : [""] };
    }
    case "out":
      return { reviewer: change.reviewer.id, remove: true };
  }
}

const KEYS = ["role", "remit", "why"] as const;
const trimmed = ({ role, remit, why }: Words): Words => ({
  ...{ role: role.trim(), remit: remit.trim(), why: why.trim() },
});

/** Which of these words are others than those, where more than the space around them is. */
function othersIn(words: Words, those: Words): (typeof KEYS)[number][] {
  const [now, was] = [trimmed(words), trimmed(those)];
  return KEYS.filter((one) => now[one] !== was[one]);
}

/** Whether the person says something else of this reviewer. */
export const isOther = (words: Words, reviewer: Reviewer | null): boolean =>
  othersIn(words, reviewer ? wordsOf(reviewer) : NO_WORDS).length > 0;

/** The longest part of a name that comes from what the person called the reviewer. */
const LONGEST = 40;

/** What a new reviewer's readings are filed under, which the engine takes in plain letters: after what the
 * person called them where that has such letters, and a number where it has none, or it is taken. */
export function newName(role: string, taken: ReadonlySet<string>): string {
  const plain = role
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^[^a-z]+/, "")
    .slice(0, LONGEST)
    .replace(/-+$/, "");
  if (plain !== "" && !taken.has(plain)) return plain;
  const base = plain === "" ? "reviewer" : plain;
  let count = 2;
  while (taken.has(`${base}-${count}`)) count += 1;
  return `${base}-${count}`;
}

/** Whether this reader is a model, as the engine names one: its provider, a slash, and its name. */
export const isModel = (reader: string): boolean => reader.includes("/");
