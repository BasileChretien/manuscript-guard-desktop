// What the authors answer to the points of the panel's readers, and to the comments of the co-authors. An
// answer goes in the record of the reading or of the comments, which the engine writes on the person's own
// press and on nothing else. What is typed and not saved is kept on this computer until then
// (kept-answers.ts).

import { samePath } from "../commands/paths.ts";
import { type Outcome, type RunningJob, waitsAfter } from "../engine/client.ts";
import { documentOf } from "../engine/providers.ts";
import type { Turns } from "../project/turns.ts";
import type { ProjectStore } from "../respond/kept-text.ts";
import { Store } from "../settings/store.ts";
import type { Here, Kept } from "./kept.ts";
import { type KeptWords, keptAnswers } from "./kept-answers.ts";
import type { NotDone } from "./models.ts";
import {
  type Answer,
  type Answerable,
  answerablesOf,
  type Mark,
  sameMark,
  type Told,
} from "./told.ts";
import type { Wrote } from "./wrote.ts";

/** The two answers that count: the text was changed, or an author leaves it as it is. */
export type Kind = "done" | "leave";

/** What is typed for a point. The words of the two answers are kept apart, so that none is lost where the
 * person goes from the one to the other. */
export interface Typed {
  kind: Kind | null;
  done: string;
  leave: string;
  /** The author who decides to leave it, as `--as` takes them. */
  by: string | null;
}

/** What the engine is asked to write. */
export type Act =
  | { kind: "done"; words: string }
  | { kind: "leave"; words: string; by: string }
  /** The point has no answer again. */
  | { kind: "back" };

/** What a form begins with. Who decides is asked each time, and is never filled in. */
export function begun(answer: Answer | null): Typed {
  const { resolution, overridden } = answer ?? { resolution: null, overridden: null };
  const kind = resolution !== null ? "done" : overridden !== null ? "leave" : null;
  return { kind, done: resolution ?? "", leave: overridden ?? "", by: null };
}

/** Whether it has words that the answer there is has not. */
export function hasWords(typed: Typed, answer: Answer | null): boolean {
  const { done, leave } = begun(answer);
  const isNew = (words: string, was: string) => words.trim() !== "" && words !== was;
  return isNew(typed.done, done) || isNew(typed.leave, leave);
}

/** What is missing before it can be saved. */
export interface Missing {
  kind: boolean;
  words: boolean;
  by: boolean;
}

export const missingOf = ({ kind, by, ...words }: Typed): Missing => ({
  kind: kind === null,
  words: kind !== null && words[kind].trim() === "",
  by: kind === "leave" && by === null,
});

/** What it asks for, or `null` where something is missing. */
export function actOf({ kind, by, ...typed }: Typed): Act | null {
  const words = kind === null ? "" : typed[kind].trim();
  if (kind === null || words === "") return null;
  if (kind === "done") return { kind, words };
  return by === null ? null : { kind, words, by };
}

/** How the last one went. */
export type How =
  | { kind: "written" }
  /** Nothing was asked: what was typed for the point before the app was closed could be read only then. */
  | { kind: "older" }
  | ({
      kind: "refused";
      /** `changed`: since the record is not what the page showed. `not-known`: it can have been written. */
      why: "engine" | "changed" | "not-known";
    } & NotDone);

interface At {
  folder: string;
  mark: Mark;
}

export interface Author {
  name: string;
  /** What tells them from every other author, or `null` where nothing in authors.yaml does. */
  as: string | null;
}

export interface Authors {
  folder: string;
  /** The last the engine said. */
  list: Author[] | null;
  isAsking: boolean;
  failed: NotDone | null;
}

/** What is typed for a point and not saved. */
interface Begun extends At {
  typed: Typed;
  /** The answer that the point had when the person began, or since they last saved one. */
  from: Answer | null;
  /** Whether it was typed before the app was last closed. */
  isBack: boolean;
}

export interface AnswersState {
  typed: readonly Begun[];
  /** What the engine writes now. */
  writing: (At & { act: Act["kind"]; waitsFor: string | null }) | null;
  last: (At & { act: Act["kind"]; how: How }) | null;
  authors: Authors | null;
}

/** The last that was asked for, with what there was before it. */
interface Asked extends At {
  act: Act;
  digest: string;
  before: Typed | null;
  was: Answer | null;
}

export class Answers extends Store<AnswersState> {
  readonly #engine: Pick<Turns, "run" | "own">;
  readonly #wrote: Wrote;
  readonly #isHeld: () => boolean;
  readonly #kept: Kept<KeptWords>;
  /** What `last` is about, until nothing more can be said of it. */
  #asked: Asked | null = null;
  /** The answers the engine was asked to take back. Their words are kept as well as what is typed, until
   * the records say whether they have them still. */
  #leaving: readonly Begun[] = [];
  #asking: RunningJob | null = null;

  /** `isHeld` says whether the engine does something else for the page. */
  constructor(
    engine: Pick<Turns, "run" | "own">,
    wrote: Wrote,
    isHeld: () => boolean,
    store: ProjectStore,
  ) {
    super({ typed: [], writing: null, last: null, authors: null });
    this.#engine = engine;
    this.#wrote = wrote;
    this.#isHeld = isHeld;
    this.#kept = keptAnswers(store, () => this.become({}));
  }

  get busy(): boolean {
    return this.state.writing !== null;
  }

  /** What was typed for this paper before the app was closed is there again. */
  async enter(folder: string): Promise<void> {
    const kept = await this.#kept.read(folder);
    // What was typed since stands before what was kept. A form with no words is none.
    const isTyped = ({ mark }: KeptWords) =>
      this.#withWords(folder).some((one) => sameMark(one.mark, mark));
    const back = kept
      .filter((one) => !isTyped(one))
      .map(({ mark, from, ...words }) => ({
        ...{ folder, mark, from, isBack: true },
        typed: { ...words, by: null },
      }));
    if (back.length === 0) return;
    const others = this.state.typed.filter((one) => !back.some(isAt(one.folder, one.mark)));
    this.#becomes(folder, [...others, ...back]);
  }

  /** What is on this computer of what is typed for this paper, and of the others what could not go yet. */
  onDisk(folder: string): Here {
    return this.#kept.seenFrom(folder);
  }

  /** The person wants none of what could not be read. */
  discard(folder: string): void {
    this.#kept.discard(folder);
  }

  /** Keeps at once what is still to be kept, as the app closes. */
  keepNow(): Promise<void> {
    return this.#kept.now();
  }

  /** What is typed for this point and not saved. */
  of(folder: string, mark: Mark): Typed | null {
    return this.state.typed.find(isAt(folder, mark))?.typed ?? null;
  }

  typedIn(folder: string): readonly Begun[] {
    return this.state.typed.filter((one) => samePath(one.folder, folder));
  }

  /** Whether the point has words that were typed before the app was last closed. */
  isBack(folder: string, mark: Mark): boolean {
    return this.state.typed.find(isAt(folder, mark))?.isBack ?? false;
  }

  type(folder: string, mark: Mark, typed: Typed): void {
    const known = this.state.typed.find(isAt(folder, mark));
    const { from, isBack } = known ?? { from: this.#answerOf(folder, mark), isBack: false };
    this.#becomes(folder, [...this.#without(folder, mark), { folder, mark, typed, from, isBack }]);
  }

  /** What is typed is now this, here and on this computer. What changed is of this paper. */
  #becomes(folder: string, typed: AnswersState["typed"], more: Partial<AnswersState> = {}): void {
    this.become({ ...more, typed });
    this.#keeps(folder);
  }

  #keeps(folder: string): void {
    const words = this.#withWords(folder);
    const leaving = this.#leaving.filter(
      (one) => samePath(one.folder, folder) && !words.some(isAt(folder, one.mark)),
    );
    this.#kept.keep(
      folder,
      [...words, ...leaving].map(({ mark, from, typed: { kind, done, leave } }) => ({
        ...{ mark, kind, done, leave, from },
      })),
    );
  }

  #withWords(folder: string): readonly Begun[] {
    return this.typedIn(folder).filter((one) => hasWords(one.typed, one.from));
  }

  /** Whether the point has another answer than when the person began. Theirs would take its place, so a
   * point that has none any more is none of these. */
  isOther(folder: string, { mark, raised }: Answerable): boolean {
    const known = this.state.typed.find(isAt(folder, mark));
    return known !== undefined && raised.answer !== null && !isSame(known.from, raised.answer);
  }

  /** What the point has now, as the page shows it. */
  #answerOf(folder: string, mark: Mark): Answer | null {
    const { folder: of, told } = this.#wrote.state;
    if (!told || of === null || !samePath(of, folder)) return null;
    return pointIn(told, mark)?.raised.answer ?? null;
  }

  /** The person throws it away, and how the last one went for this point goes with it. */
  drop(folder: string, mark: Mark): void {
    const { last } = this.state;
    const known = this.state.typed.find(isAt(folder, mark));
    // Who closes a form with nothing new in it throws no words away, and those of an answer that the
    // engine was asked to take back are kept until the records say where they are.
    const isLeaving = this.#leaving.some(isAt(folder, mark));
    const stays = isLeaving && !(known && hasWords(known.typed, known.from));
    if (!stays) this.#leavesNo(folder, mark);
    const isOfIt = last !== null && isAt(folder, mark)(last) && !stays;
    this.#becomes(folder, this.#without(folder, mark), isOfIt ? { last: null } : {});
  }

  #without(folder: string, mark: Mark): AnswersState["typed"] {
    return this.state.typed.filter((one) => !isAt(folder, mark)(one));
  }

  #leavesNo(folder: string, mark: Mark): void {
    this.#leaving = this.#leaving.filter((one) => !isAt(folder, mark)(one));
  }

  /** Has the engine write it, and gives whether it said that it did. To be called on the person's own
   * press, and by nothing else. */
  async write(folder: string, point: Answerable, act: Act): Promise<boolean> {
    const { mark, raised, record } = point;
    const { digest } = record;
    if (this.#isHeld() || digest === null) return false;
    const its = { folder, mark, act: act.kind };
    const asked: Asked = {
      folder,
      mark,
      act,
      digest,
      before: this.of(folder, mark),
      was: raised.answer,
    };
    this.#asked = null;
    this.become({ writing: { ...its, waitsFor: null }, last: null });
    const wasReading = this.#wrote.pause();
    if (act.kind === "back" && !(await this.#keepsBack(asked))) {
      this.become({ writing: null, last: { ...its, how: { kind: "older" } } });
      if (wasReading) void this.#wrote.again(folder);
      return false;
    }
    let said = "";
    const values = { ...valuesOf(act), ...namesOf(point), record_digest: digest, json: true };
    const outcome = await this.#engine.run({ command: "review", values, folder }, (event) => {
      if (event.kind === "output") said += event.stream === "stderr" ? event.text : "";
      else this.become({ writing: { ...its, waitsFor: waitsAfter(event) } });
    }).ended;
    const written = writtenOf(outcome);
    if (written) {
      this.#wrote.take(folder, mark.file, point.place, written);
      this.become({ writing: null });
      this.#isWritten(asked);
      void this.#wrote.again(folder);
      return true;
    }
    const went = wentHow(outcome);
    const why = went === "unsure" ? "not-known" : "engine";
    this.become({
      writing: null,
      last: { ...its, how: { kind: "refused", why, outcome, said } },
    });
    if (went !== "unbegun") this.#asked = asked;
    // One that has stopped is started again by the person, and not by this.
    if (outcome.kind !== "lost" && (went !== "unbegun" || wasReading)) {
      void this.#wrote.again(folder);
    }
    return false;
  }

  /** The words of an answer are kept before the record is without them: the app can be closed before the
   * engine has said that it is. What could not be read before is read first, or they would take its
   * place. Where that has words for the same point, the person has not seen them, and there is one place
   * for both: nothing is taken back, and this gives `false`. */
  async #keepsBack({ folder, mark, was, before }: Asked): Promise<boolean> {
    await this.enter(folder);
    if (before === null && this.of(folder, mark) !== null) return false;
    this.#leavesNo(folder, mark);
    const its = { folder, mark, typed: begun(was), from: null, isBack: false };
    this.#leaving = [...this.#leaving, its];
    this.#keeps(folder);
    await this.keepNow();
    return true;
  }

  /** The records of this folder were read again. */
  heard(folder: string, told: Told): void {
    this.#went(folder, told);
    this.#leaves(folder, told);
    this.#meets(folder, told);
  }

  /** Where the record has an answer still, no copy of it is left. Where it has it no more, its words are
   * there for the next one. */
  #leaves(folder: string, told: Told): void {
    const all = this.#leaving.filter((one) => samePath(one.folder, folder));
    if (all.length === 0) return;
    this.#leaving = this.#leaving.filter((one) => !all.includes(one));
    const words = this.#withWords(folder);
    const gone = all.filter(({ mark, typed }) => {
      const now = pointIn(told, mark)?.raised.answer ?? null;
      return !words.some(isAt(folder, mark)) && (now === null || !isIn(now, typed, null));
    });
    const others = this.state.typed.filter((one) => !gone.some(isAt(one.folder, one.mark)));
    this.#becomes(folder, [...others, ...gone]);
  }

  /** What was saved as the app was closed can still have been kept, and is not typed anew. */
  #meets(folder: string, told: Told): void {
    const { typed: all } = this.state;
    const left = all.filter(({ folder: of, mark, typed, from, isBack }) => {
      if (!isBack || !samePath(of, folder)) return true;
      const now = pointIn(told, mark)?.raised.answer ?? null;
      return now === null || isSame(from, now) || !isIn(now, typed, from);
    });
    if (left.length < all.length) this.#becomes(folder, left);
  }

  /** They say how the last one went where the engine did not, and whether what is said of it still
   * holds. */
  #went(folder: string, told: Told): void {
    const asked = this.#asked;
    const { last } = this.state;
    if (!asked || !last || !samePath(asked.folder, folder)) return;
    const now = pointIn(told, asked.mark);
    const isThere = now !== undefined && holds(now.raised.answer, asked.act);
    const { how } = last;
    if (how.kind !== "refused") {
      if (!isThere) this.become({ last: null });
      return;
    }
    this.#asked = null;
    if (how.why === "not-known" && isThere) this.#isWritten(asked);
    if (how.why !== "engine" || now?.record.digest === asked.digest) return;
    this.become({ last: { ...last, how: { ...how, why: "changed" } } });
  }

  /** It is in the record. What was typed since the press is no part of it, and stays. */
  #isWritten(asked: Asked): void {
    const { folder, mark, act, before, was } = asked;
    this.#asked = asked;
    this.become({ last: { folder, mark, act: act.kind, how: { kind: "written" } } });
    const now = this.of(folder, mark);
    // The words of the answer that was taken back are there for the next one.
    const left = act.kind === "back" ? (before ?? begun(was)) : null;
    const typed = now === before ? left : now;
    // The answer there is now is the person's own, and the next begins from it.
    const from = this.#answerOf(folder, mark);
    const others = this.#without(folder, mark);
    // What was kept is saved, or is typed anew.
    const its = { folder, mark, from, isBack: false };
    this.#leavesNo(folder, mark);
    this.#becomes(folder, typed ? [...others, { ...its, typed }] : others);
  }

  /** Asks who the authors are, by itself: the last list stays meanwhile. */
  async askAuthors(folder: string): Promise<void> {
    const { authors } = this.state;
    const isOfIt = authors !== null && samePath(authors.folder, folder);
    if (isOfIt && authors.isAsking) return;
    this.#asking?.stop();
    const list = isOfIt ? authors.list : null;
    this.become({ authors: { folder, list, isAsking: true, failed: null } });
    let said = "";
    let outcome: Outcome;
    let job: RunningJob;
    do {
      said = "";
      const asks = { command: "approve", values: { json: true }, folder };
      job = this.#engine.own(
        asks,
        (event) => {
          if (event.kind === "output" && event.stream === "stderr") said += event.text;
        },
        () => {},
      );
      this.#asking = job;
      outcome = await job.ended;
      // Another paper's are asked for since.
      if (this.#asking !== job) return;
      // It gave way to a command of the person's, and waits for that one.
    } while (outcome.kind === "stopped");
    this.#asking = null;
    const now = authorsOf(outcome);
    this.become({
      authors: {
        ...{ folder, isAsking: false },
        ...(now ? { list: now, failed: null } : { list, failed: { outcome, said } }),
      },
    });
  }
}

const pointIn = (told: Told, mark: Mark): Answerable | undefined =>
  answerablesOf(told).find((one) => sameMark(one.mark, mark));

/** The day is none of it: an answer that is written again as it was is the same. */
const isSame = (one: Answer | null, other: Answer | null): boolean =>
  one?.resolution === other?.resolution &&
  one?.overridden === other?.overridden &&
  one?.overridden_by === other?.overridden_by;

/** Whether the point's answer has all that was typed, which began from another. */
function isIn(now: Answer, typed: Typed, from: Answer | null): boolean {
  if (typed.kind === null) return false;
  const [was, is] = [begun(from), begun(now)];
  const other = typed.kind === "done" ? "leave" : "done";
  const isLeft = typed[other].trim() === "" || typed[other] === was[other];
  return isLeft && is.kind === typed.kind && folded(is[typed.kind]) === folded(typed[typed.kind]);
}

const isAt = (folder: string, mark: Mark) => (one: At) =>
  sameMark(one.mark, mark) && samePath(one.folder, folder);

function valuesOf(act: Act): Record<string, unknown> {
  if (act.kind === "back") return { take_back: true };
  return act.kind === "done" ? { done: act.words } : { leave: act.words, as_: act.by };
}

const namesOf = ({ raised, mark, place }: Answerable) => ({
  ...{ answer: raised.id, in_: mark.file, place },
});

/** What the engine wrote. */
export interface Written {
  /** Of the record as it is now. */
  digest: string;
  answer: Answer | null;
}

const writtenOf = (outcome: Outcome): Written | null =>
  documentOf<Written>(outcome, "manuscript-guard/review-answer/1");

const authorsOf = (outcome: Outcome): Author[] | null =>
  documentOf<{ authors: Author[] }>(outcome, "manuscript-guard/approve/1")?.authors ?? null;

/** What became of one that is not said to be written. The engine refuses with exit status 2, and has
 * written nothing then. One that was cut short once it had begun can have written all the same. */
function wentHow(outcome: Outcome): "refused" | "unsure" | "unbegun" {
  switch (outcome.kind) {
    case "done":
      return outcome.exit === 2 ? "refused" : "unsure";
    case "stopped":
      return outcome.isUnbegun ? "unbegun" : "unsure";
    case "late":
    case "lost":
      return "unsure";
    default:
      return "unbegun";
  }
}

/** Whether the record has what was asked for. The engine folds the lines of what it writes. */
function holds(answer: Answer | null, act: Act): boolean {
  if (act.kind === "back") return answer === null;
  const words = act.kind === "done" ? answer?.resolution : answer?.overridden;
  return folded(words ?? "") === folded(act.words);
}

const folded = (words: string): string => words.trim().split(/\s+/u).join(" ");
