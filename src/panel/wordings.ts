// The wordings that the panel's readers ask for, each at its place in the text, and the person's answers to
// them. To accept one is to answer its point: the engine writes the text and the reader's record together,
// or neither. Only `take` has one written, on the person's own press, and for what they were shown.

import type { ChangedText } from "../assistant/Proposed.tsx";
import { type NotTaken, otherWords, type Taking, ticked, wordsOf } from "../assistant/proposals.ts";
import { samePath } from "../commands/paths.ts";
import type { EngineClient } from "../engine/client.ts";
import { type How, isGone, type NotDone, Proposing } from "../engine/proposed.ts";
import { type LeftOut, offered, type Wording } from "../engine/suggested.ts";
import { Store } from "../settings/store.ts";
import { type Around, aroundIn, isSameAround } from "../write/around.ts";
import { placesOf } from "../write/differences.ts";
import type { Paper } from "../write/paper.ts";
import type { Told } from "./told.ts";

/** Which it is: of this record, of this point of it, each from 1. */
export type Which = Pick<Wording, "record" | "point" | "edit">;

export const isWhich = (one: Which, other: Which): boolean =>
  one.record === other.record && one.point === other.point && one.edit === other.edit;

export interface Shown {
  wording: Wording;
  /** As the person takes it, or null where nothing can be put in the text from here. */
  taking: Taking | null;
  /** The rest of its paragraph, as the person was shown it, or null where that is not known. */
  around: Around | null;
  /** What they typed for a change that is no longer the one there is. */
  typed: string | null;
  /** Whether they refused it since the app was opened. */
  isRefused: boolean;
}

/** What came of an answer. */
export type Went =
  /** It is in the text, and is the answer to its point. */
  | { kind: "taken"; how: How; file: string; words: string }
  /** `isWritten`: in the answer that the point had, for another of its wordings. */
  | { kind: "refused"; isWritten: boolean }
  /** The engine stopped, or said what cannot be read, as it was being written. */
  | { kind: "not-known" }
  /** Nothing was written: the text around it is not as it was shown, or the engine holds it no more. */
  | { kind: "moved" }
  | { kind: "gone" }
  | { kind: "not-taken"; trouble: NotTaken };

interface Of {
  folder: string;
  which: Which;
}

export interface WordingsState {
  folder: string | null;
  /** The round they are of. The engine holds those of one at a time. */
  round: number | null;
  asking: boolean;
  /** The last the engine said of them, or null where it has said nothing yet. */
  shown: readonly Shown[] | null;
  leftOut: readonly LeftOut[];
  failed: NotDone | null;
  doing: (Of & { as: "taking" | "leaving" }) | null;
  last: (Of & { went: Went }) | null;
}

/** The text of a paper, as a wording is shown in it and written in it. */
export type WordedText = ChangedText & Pick<Paper, "says">;

export interface ForWordings {
  engine: Pick<EngineClient, "talk">;
  /** The text of the paper in this folder. */
  papers: (folder: string) => WordedText;
}

interface Given extends ForWordings {
  /** Whether the engine does something else for the page. */
  isHeld: () => boolean;
  /** Something is about to be written in a record, and what reads the records stops. */
  begins: () => void;
  /** The records and the text can be others now, and are to be read again. */
  ended: (folder: string) => void;
}

/** What the person made of a change, until it is answered. */
type Kept = Pick<Taking, "left" | "own"> & { passage: string; words: string };

const NONE = { round: null, asking: false, shown: null, leftOut: [], failed: null };

export class Wordings extends Store<WordingsState> {
  readonly #given: Given;
  readonly #engine: Proposing;
  /** Counts what was asked, so that an earlier answer is not taken for the last. */
  #asked = 0;
  readonly #kept = new Map<string, Kept>();
  readonly #refused = new Map<string, Pick<Wording, "old" | "new">>();

  constructor(given: Given) {
    super({ folder: null, ...NONE, doing: null, last: null });
    this.#given = given;
    this.#engine = new Proposing(given.engine);
  }

  /** Whether one is being written, or left out. */
  get busy(): boolean {
    return this.state.doing !== null;
  }

  /** The text of the paper in this folder. */
  text(folder: string): WordedText {
    return this.#given.papers(folder);
  }

  /** What is known of this one, where the page shows this paper. */
  of(folder: string, which: Which, { old, new: now }: Pick<Wording, "old" | "new">): Shown | null {
    if (!this.#isHere(folder)) return null;
    const one = this.state.shown?.find(({ wording }) => isWhich(wording, which));
    // The records can have been read again since.
    const isSame = one?.wording.old === old && one.wording.new === now.trim();
    return one && isSame ? one : null;
  }

  /** The rounds were read, or read again. Those of the round that the person was at are shown, or else of
   * the last that asks for any. */
  heard(folder: string, told: Told): void {
    const asks = told.rounds.filter(asksForAny).map(({ round }) => round);
    const { round } = this.state;
    const isStill = this.#isHere(folder) && round !== null && asks.includes(round);
    const now = isStill ? round : asks.at(-1);
    if (now !== undefined) return void this.ask(folder, now);
    this.#asked += 1;
    this.become({ folder, ...NONE });
  }

  /** Has the engine look where those of this round go in the text, as it is now. */
  async ask(folder: string, round: number): Promise<void> {
    if (this.busy) return;
    this.#asked += 1;
    const asked = this.#asked;
    const isSame = this.#isHere(folder) && this.state.round === round;
    this.become({ ...(!isSame && NONE), folder, round, asking: true, failed: null });
    const got = await offered(this.#given.engine, folder, round);
    if (asked !== this.#asked) return;
    if (got.kind !== "given") return this.become({ asking: false, failed: got });
    const { wordings, leftOut } = got.value;
    const around = await this.#around(folder, wordings);
    if (asked !== this.#asked) return;
    const isUndone = await this.#isUndone(folder);
    if (asked !== this.#asked) return;
    const shown = wordings.map((one) => this.#shown(folder, one, around.get(one) ?? null));
    this.become({ asking: false, shown, leftOut, ...(isUndone && { last: null }) });
  }

  /** Whether the words of the last that was taken are in its file no more. */
  async #isUndone(folder: string): Promise<boolean> {
    const { last } = this.state;
    if (last?.went.kind !== "taken" || !samePath(last.folder, folder)) return false;
    // Where words only went, there are none to look for.
    if (last.went.words === "") return false;
    const text = await this.text(folder).says(last.went.file);
    return text !== null && placesOf(text, last.went.words).length === 0;
  }

  /** The paragraph of each that can be put in, as the text has it on the screen, or else in its file. */
  async #around(
    folder: string,
    wordings: readonly Wording[],
  ): Promise<Map<Wording, Around | null>> {
    const changes = wordings.flatMap((one) => (one.change ? [{ one, change: one.change }] : []));
    const files = [...new Set(changes.map(({ change }) => change.file))];
    const paper = this.text(folder);
    const says = new Map(
      await Promise.all(files.map(async (file) => [file, await paper.says(file)] as const)),
    );
    return new Map(
      changes.map(({ one, change }) => {
        const text = says.get(change.file) ?? null;
        return [one, text === null ? null : aroundIn(text, change.passage)];
      }),
    );
  }

  /** Another can be in the paragraph that has just changed, and is shown in it as it is now. */
  async #aroundAgain(folder: string): Promise<void> {
    const shown = this.state.shown ?? [];
    const around = await this.#around(
      folder,
      shown.map(({ wording }) => wording),
    );
    this.become({
      shown: shown.map((one) => ({ ...one, around: around.get(one.wording) ?? null })),
    });
  }

  #shown(folder: string, wording: Wording, around: Around | null): Shown {
    const { change } = wording;
    const key = keyOf(folder, wording);
    const kept = this.#kept.get(key);
    const isSame = kept?.passage === change?.passage && kept?.words === change?.words;
    const { left = [], own = null } = (isSame && kept) || {};
    const refused = this.#refused.get(key);
    return {
      ...{ wording, around },
      taking: change && { proposal: change, left, own },
      typed: isSame ? null : (kept?.own ?? null),
      isRefused: refused?.old === wording.old && refused.new === wording.new,
    };
  }

  /** Takes one difference of a wording, or leaves it. */
  tick(which: Which, part: number, isTaken: boolean): void {
    const taking = this.#at(which)?.taking;
    if (taking) this.#takes(which, { ...taking, left: ticked(taking, part, isTaken) });
  }

  /** Puts words of the person's in the place of those asked for, or with null has these back. */
  word(which: Which, own: string | null): void {
    const taking = this.#at(which)?.taking;
    if (taking) this.#takes(which, { ...taking, own });
  }

  #takes(which: Which, taking: Taking): void {
    const { folder, shown, last } = this.state;
    const { proposal, left, own } = taking;
    const { passage, words } = proposal;
    this.#kept.set(keyOf(folder ?? "", which), { passage, words, left, own });
    this.become({
      shown: shown?.map((one) => (isWhich(one.wording, which) ? { ...one, taking } : one)) ?? null,
      // What was said of it was of what it was before.
      last: last && isWhich(last.which, which) ? null : last,
    });
  }

  /** Has it written, as the person took it. To be called on their own press, and by nothing else. */
  async take(which: Which): Promise<void> {
    const { folder } = this.state;
    const shown = this.#free(which);
    if (folder === null || !shown?.taking) return;
    const { taking, around } = shown;
    const { id, file, passage } = taking.proposal;
    this.#begins({ folder, which }, "taking");
    let isMoved = false;
    const got = await this.text(folder).take(file, async (typed) => {
      // The yes was to these words in this paragraph, and nothing is asked for any other.
      isMoved = around !== null && !isSameAround(aroundIn(typed.text, passage), around);
      if (isMoved) return { kind: "not-taken", said: "", why: "", report: null };
      return this.#engine.accept(id, typed, otherWords(taking), null);
    });
    if (got.kind === "taken") {
      this.#kept.delete(keyOf(folder, which));
      await this.#aroundAgain(folder);
      const words = wordsOf(taking);
      this.#ends({ folder, which }, { kind: "taken", how: got.how, file, words });
    } else this.#ends({ folder, which }, isMoved ? { kind: "moved" } : notTaken(got));
  }

  /** Leaves it out of the text. Its point has no answer by that. */
  async refuse(which: Which): Promise<void> {
    const { folder } = this.state;
    const shown = this.#free(which);
    if (folder === null || !shown?.taking) return;
    const { old, new: now, answered: isWritten } = shown.wording;
    this.#begins({ folder, which }, "leaving");
    const got = await this.#engine.refuse(shown.taking.proposal.id);
    const key = keyOf(folder, which);
    if (got === null) {
      this.#kept.delete(key);
      this.#refused.set(key, { old, new: now });
    }
    this.#ends({ folder, which }, got === null ? { kind: "refused", isWritten } : notTaken(got));
  }

  #begins(of: Of, as: "taking" | "leaving"): void {
    this.become({ doing: { ...of, as }, last: null });
    this.#given.begins();
  }

  #ends({ folder, which }: Of, went: Went): void {
    const isOver = went.kind === "taken" || went.kind === "refused";
    const shown = this.state.shown?.map((one) => {
      // The point has its answer by it, and so each of its wordings.
      const isAnswered = went.kind === "taken" && isOfPoint(one.wording, which);
      const now = isAnswered ? { ...one, wording: { ...one.wording, answered: true } } : one;
      return isOver && isWhich(one.wording, which)
        ? { ...now, taking: null, isRefused: went.kind === "refused" }
        : now;
    });
    this.become({ doing: null, last: { folder, which, went }, shown: shown ?? null });
    this.#given.ended(folder);
  }

  /** One that can be answered now. */
  #free(which: Which): Shown | undefined {
    return this.state.asking || this.#given.isHeld() ? undefined : this.#at(which);
  }

  /** One that is not being answered. What the person makes of it waits for nothing else. */
  #at(which: Which): Shown | undefined {
    if (this.busy) return undefined;
    return this.state.shown?.find((one) => isWhich(one.wording, which));
  }

  #isHere(folder: string): boolean {
    return this.state.folder !== null && samePath(this.state.folder, folder);
  }
}

const asksForAny = ({ reviewers }: Told["rounds"][number]): boolean =>
  reviewers.some(({ readings }) =>
    readings.some(({ raised }) => raised.some(({ edits }) => edits.length > 0)),
  );

function notTaken(got: NotTaken): Went {
  if (got.kind === "lost" || got.kind === "unreadable") return { kind: "not-known" };
  const isThere = got.kind === "unsettled" || got.kind === "not-opened" || !isGone(got);
  return isThere ? { kind: "not-taken", trouble: got } : { kind: "gone" };
}

const isOfPoint = (one: Which, other: Which): boolean =>
  one.record === other.record && one.point === other.point;

const keyOf = (folder: string, { record, point, edit }: Which): string =>
  [folder.toLowerCase(), record, point, edit].join("\n");
