// The changes the assistant proposed to the paper's text, and the person's answers to them. Each has an
// answer of its own, and only `take` has one written: it is for the person's own yes. A change goes in the
// text that is open, so that what they typed there and have not saved is saved with it.

import {
  type Ask,
  type How,
  isGone,
  type NotDone,
  type Part,
  type Proposal,
  type Proposing,
  type Purpose,
} from "../engine/proposed.ts";
import { Store } from "../settings/store.ts";
import { wordsBeside } from "../write/differences.ts";
import type { Took } from "../write/open-text.ts";
import type { NotOpened, Paper } from "../write/paper.ts";

/** What came of a change. */
export type Answer =
  | How
  | "left-out"
  /** The engine holds it no more: its conversation ended, or it was answered already. */
  | "gone"
  /** The engine stopped before it was answered, and as it was being written. */
  | "over"
  | "not-known";

/** Whether a change is gone with no answer that was carried out. The words the person typed for it are then
 * nowhere but here. */
export const isLeft = ({ answer }: Offer): boolean =>
  answer === "gone" || answer === "over" || answer === "not-known";

/** Why it is not answered, though the person did. */
export type NotTaken = Exclude<Took, { kind: "taken" }> | NotOpened;

/** A change, and what the person takes of it. */
export interface Taking {
  proposal: Proposal;
  /** The differences the person does not take, by their place among its parts. */
  left: readonly number[];
  /** The words of their own that they put in their place. */
  own: string | null;
}

export interface Offer extends Taking {
  /** The conversation it was made in, or null for one that an engine did not write before it stopped. */
  talk: string | null;
  /** Whether it is to be answered now. While the model answers, what it proposes waits for its end. */
  isShown: boolean;
  purpose: Purpose;
  doing: "taking" | "leaving" | null;
  answer: Answer | null;
  trouble: NotTaken | null;
}

/** One of which only the person can say whether it is in the text. */
export interface Asked extends Ask {
  doing: boolean;
  trouble: NotDone | null;
}

export interface ProposalsState {
  /** The project's folder, where it is one. */
  root: string | null;
  offers: readonly Offer[];
  asks: readonly Asked[];
  /** The files in which a change was being written, that the engine could not look at. */
  unread: readonly string[];
  /** Why the engine could not say what it had left. */
  failed: NotDone | null;
  /** The last that was answered, by its name. */
  last: string | null;
}

const NONE: ProposalsState = {
  root: null,
  offers: [],
  asks: [],
  unread: [],
  failed: null,
  last: null,
};

export class Proposals extends Store<ProposalsState> {
  readonly #engine: Proposing;
  /** Counts what was asked of what is left, so that an earlier answer is not taken for the last. */
  #looks = 0;
  /** Those that were offered again, by their project. The engine offers each once and holds it from then
   * on, so that a project that is closed and opened again has it from here. */
  #again = new Map<string, readonly Offer[]>();

  constructor(engine: Proposing) {
    super(NONE);
    this.#engine = engine;
  }

  /** Another project is open, or none. What was being written in it as the engine last stopped is to be
   * put right before the assistant says anything of it. */
  open(root: string | null): void {
    const { root: before, offers } = this.state;
    if (before !== null) this.#again.set(before, offers.filter(isAgain));
    this.become({ ...NONE, root, offers: (root !== null && this.#again.get(root)) || [] });
    void this.look();
  }

  /** Asks the engine what it had left, which it puts right where it can. */
  readonly look = async (): Promise<void> => {
    this.#looks += 1;
    const { root } = this.state;
    if (root === null) return;
    const [look, held] = [this.#looks, this.#again];
    const got = await this.#engine.unfinished(root);
    if (held !== this.#again || got.kind === "lost") return;
    if (got.kind === "given") this.#offered(root, got.value.offered);
    // What is asked of the person was asked once more since.
    if (look !== this.#looks) return;
    if (got.kind !== "given") return this.become({ failed: got });
    const { asks, unread } = got.value;
    const asked = asks.map((one) => ({ ...one, doing: false, trouble: null }));
    this.become({ asks: asked, unread, failed: null });
  };

  /** The engine offers these again, in a project that can have been closed since. */
  #offered(root: string, offered: readonly Proposal[]): void {
    const again = offered.map((one) => offerOf(one, null, true));
    if (root === this.state.root) this.become({ offers: [...this.state.offers, ...again] });
    else this.#again.set(root, [...(this.#again.get(root) ?? []), ...again]);
  }

  /** The model proposed this one in a conversation. */
  comes(talk: string, proposal: Proposal): void {
    this.become({ offers: [...this.state.offers, offerOf(proposal, talk, false)] });
  }

  /** The model has ended its turn, and what it proposed is there to be answered. */
  shown(): void {
    if (this.state.offers.every((one) => one.isShown)) return;
    this.become({ offers: this.state.offers.map((one) => ({ ...one, isShown: true })) });
  }

  /** The person goes on with the conversation, and what they answered last was said. */
  goesOn(): void {
    if (this.state.last !== null) this.become({ last: null });
  }

  /** The conversation is over, and what it proposed goes with it. */
  forget(talk: string): void {
    this.become({ offers: this.state.offers.filter((one) => one.talk !== talk), last: null });
  }

  /** The engine stopped, and held them. What it was writing is asked of the next one. */
  lost(): void {
    this.#looks += 1;
    this.#again = new Map();
    const ended = (one: Offer): Offer =>
      one.answer === null
        ? { ...one, doing: null, answer: one.doing === "taking" ? "not-known" : "over" }
        : one;
    // What came of them is said, as if the person had answered: first of all of one that may be in the text.
    const { waiting } = this;
    const said = waiting.find((one) => one.doing === "taking") ?? waiting[0];
    const last = said?.proposal.id ?? this.state.last;
    const offers = this.state.offers.map(ended);
    this.become({ offers, last, asks: [], unread: [], failed: null });
  }

  /** Those that wait for an answer now. */
  get waiting(): readonly Offer[] {
    return this.state.offers.filter((one) => one.isShown && one.answer === null);
  }

  /** Takes one difference of a change, or leaves it. */
  tick(id: string, part: number, isTaken: boolean): void {
    const offer = this.#free(id);
    if (offer) this.#change(id, { left: ticked(offer, part, isTaken), trouble: null });
  }

  /** Puts words of the person's in the place of those proposed, or with null has these back. */
  word(id: string, own: string | null): void {
    if (this.#free(id)) this.#change(id, { own, trouble: null });
  }

  /** Puts right what the change is for. */
  isFor(id: string, purpose: Purpose): void {
    if (this.#free(id)) this.#change(id, { purpose, trouble: null });
  }

  /** Has the change written, as the person took it. To be called on their own yes to it, and by nothing
   * else. */
  async take(id: string, text: Pick<Paper, "take">): Promise<void> {
    const offer = this.#free(id);
    if (!offer) return;
    const { proposal, purpose } = offer;
    this.#change(id, { doing: "taking", trouble: null });
    const words = otherWords(offer);
    const put = purpose === proposal.purpose ? null : purpose;
    const got = await text.take(proposal.file, (typed) =>
      this.#engine.accept(id, typed, words, put),
    );
    if (got.kind === "taken") this.#answered(id, got.how);
    else if (got.kind === "lost") this.#answered(id, "not-known");
    else this.#undone(id, got);
  }

  /** Leaves it out of the text. */
  async leave(id: string): Promise<void> {
    if (!this.#free(id)) return;
    this.#change(id, { doing: "leaving", trouble: null });
    const got = await this.#engine.refuse(id);
    if (got === null) this.#answered(id, "left-out");
    else if (got.kind === "lost") this.#answered(id, "over");
    else this.#undone(id, got);
  }

  /** The person's word on whether a change is in the text. */
  async settle(change: string, isIn: boolean): Promise<void> {
    const { root, asks } = this.state;
    const ask = asks.find((one) => one.change === change);
    if (root === null || !ask || ask.doing) return;
    const became = (more: Partial<Asked> | null) =>
      this.become({
        asks: this.state.asks.flatMap((one) => {
          if (one.change !== change) return [one];
          return more === null ? [] : [{ ...one, ...more }];
        }),
      });
    became({ doing: true, trouble: null });
    const got = await this.#engine.settle(root, change, isIn);
    // Where nothing is left to say of it, it was said already.
    became(got === null || isGone(got) ? null : { doing: false, trouble: got });
  }

  #free(id: string): Offer | undefined {
    const offer = this.state.offers.find((one) => one.proposal.id === id);
    return offer?.answer === null && offer.doing === null ? offer : undefined;
  }

  #undone(id: string, got: NotTaken): void {
    const gone = got.kind !== "unsettled" && got.kind !== "not-opened" && isGone(got);
    if (gone) this.#answered(id, "gone");
    else this.#change(id, { doing: null, trouble: got });
  }

  /** It can be over by then, where the engine stopped, and gone where the project was closed. */
  #answered(id: string, answer: Answer): void {
    const isThere = this.state.offers.some((one) => one.proposal.id === id);
    if (!isThere) return;
    this.#change(id, { doing: null, answer });
    this.become({ last: id });
  }

  #change(id: string, change: Partial<Offer>): void {
    this.become({
      offers: this.state.offers.map((one) =>
        one.proposal.id === id ? { ...one, ...change } : one,
      ),
    });
  }
}

const isAgain = ({ talk, answer, doing }: Offer): boolean =>
  talk === null && answer === null && doing === null;

const offerOf = (proposal: Proposal, talk: string | null, isShown: boolean): Offer => ({
  ...{ proposal, talk, isShown, left: [], own: null, purpose: proposal.purpose },
  ...{ doing: null, answer: null, trouble: null },
});

/** The passage as it is to read. */
export const wordsOf = ({ proposal, left, own }: Taking): string =>
  own ?? proposal.parts.map(({ was, now }, at) => (left.includes(at) ? was : now)).join("");

/** The same where it is not as it was proposed, and `null` where it is. */
export function otherWords(taking: Taking): string | null {
  const now = wordsOf(taking);
  return now === taking.proposal.words ? null : now;
}

/** The differences that are not taken, once this one is, or is not. */
export function ticked({ left }: Taking, part: number, isTaken: boolean): readonly number[] {
  const others = left.filter((one) => one !== part);
  return isTaken ? others : [...others, part];
}

/** The same as the person is shown it: what stands there beside what would, in stretches. */
export const piecesOf = ({ proposal: { passage, parts }, left, own }: Taking): readonly Part[] =>
  own === null
    ? parts.map((one, at) => (left.includes(at) ? { was: one.was, now: one.was } : one))
    : wordsBeside(passage, own);

/** The places of a change's differences among its parts. */
export const differencesOf = ({ parts }: Proposal): number[] =>
  parts.flatMap(({ was, now }, at) => (was === now ? [] : [at]));
