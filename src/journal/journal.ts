// What the journal asks of each paper whose page was opened since the app began: the rules as the engine
// says them, which follow the paper's files, and what a person says of each. Only their own press writes,
// in their own name, of one thing at a time, and of what the page showed them: where it is otherwise by
// then, nothing is written.

import { samePath } from "../commands/paths.ts";
import type { NotDone } from "../panel/models.ts";
import {
  type Engine,
  type Followed,
  isUnanswered,
  OfPaper,
  type Read,
  type Reads,
  type Whose,
} from "../project/of-paper.ts";
import type { Providers } from "../settings/providers.ts";
import { Asking } from "./asking.ts";
import { JOURNAL, KNOWN } from "./command.ts";
import { type Block, isRule, partOf, type RuleName, type Typed, valuesOf } from "./rules.ts";
import { isRead, type Journal, journalOf, type Proposal, type Rule } from "./told.ts";

/** What a person says of something: it is the journal's rule for this paper, the pages have none, or it is
 * to be asked about again. */
export type Act = "confirm" | "none" | "open";
/** What the engine calls the rules that no check reads. A person takes one that a model proposes. */
export const BY_HAND = "manual";
/** What it is said of: one rule, a part as a whole, or one of the rules that no check reads. */
export type Of = RuleName | Block | typeof BY_HAND;

/** What is being filled in of one. */
export interface Draft {
  act: Act;
  typed: Typed;
  /** The words of the page. `null` where they are left as they are. */
  quote: string | null;
  /** Those by which the page says itself that it has no such rule. */
  silent: string;
}
const NOTHING: Draft = { act: "confirm", typed: {}, quote: null, silent: "" };

/** How the last one went. */
export type Last = { of: Of; act: Act } & (
  | { kind: "written" }
  /** The engine refused it. `code` says which part of it is wrong. */
  | { kind: "refused"; code: string; says: string }
  /** It is not what the page showed any more, so nothing was asked of the engine. */
  | { kind: "changed" }
  /** What is there could not be read first, so nothing was asked. */
  | { kind: "unread" }
  /** The engine did not run it. */
  | ({ kind: "not" } & NotDone)
  /** No answer came, so it can have been written. */
  | ({ kind: "no-answer" } & NotDone)
);

export interface RulesState extends Reads {
  /** The last the engine said. It stays until it says another. */
  told: Journal | null;
  /** Why it could not be read the last time, where it could not. */
  failed: NotDone | null;
  doing: "reading" | "writing" | "answered" | null;
  /** What is being written of, until it is done. */
  on: Of | null;
  /** Whether what was told is from a visit before, and is being read again. */
  isOld: boolean;
  /** Who the person says they are, for as long as they are at the page. */
  who: string;
  /** By the journal and what it is of. */
  drafts: Readonly<Record<string, Draft>>;
  last: Last | null;
}

const keyOf = (slug: string, of: Of) => `${slug} ${of}`;
const slugOf = (told: Journal | null) => told?.profile?.slug ?? null;

export const draftOf = ({ told, drafts }: RulesState, of: Of): Draft | null => {
  const slug = slugOf(told);
  return (slug !== null && drafts[keyOf(slug, of)]) || null;
};

export const ruleOf = (told: Journal | null, of: Of): Rule | null =>
  told?.rules.find(({ rule }) => rule === of) ?? null;

/** What models propose of it. */
const proposalsOf = (told: Journal | null, of: Of): readonly Proposal[] =>
  (of === BY_HAND ? told?.proposedByHand : ruleOf(told, of)?.proposals) ?? [];

/** All that a person's word is of, as the page shows it: the journal, its pages, and the rule or those of the
 * part, with the proposal that they take, where they take one. */
function printOf(told: Journal | null, of: Of, taken: Proposal | null): string | null {
  const rules = told?.rules.filter(({ rule }) => rule === of || partOf(rule) === of) ?? [];
  const proposal = taken && proposalsOf(told, of).find(({ sha256 }) => sha256 === taken.sha256);
  const isThere = of === BY_HAND || rules.length > 0;
  if (!told?.profile || !isThere || proposal === undefined) return null;
  return JSON.stringify([
    told.profile.slug,
    told.pages.map(({ path, sha256 }) => [path, sha256]),
    rules.map(({ rule, state, value, sha256, quote, person }) => [
      ...[rule, state, value, sha256, quote, person],
    ]),
    proposal && [proposal.sha256, proposal.leftOut],
  ]);
}

/** What the person's press gives the engine: with no `draft`, the rule as the page shows it. */
function valuesFor(
  { told, who }: RulesState,
  of: Of,
  act: Act,
  draft: Draft | null,
): Record<string, unknown> {
  const by = { [KNOWN.as]: who.trim() };
  if (act === "open") return { [KNOWN.open]: of };
  if (act === "none") {
    const quote = draft?.silent.trim();
    return { [KNOWN.none]: of, ...by, ...(quote && { [KNOWN.quote]: quote }) };
  }
  const rule = ruleOf(told, of);
  const { typed = {}, quote = null } = draft ?? {};
  const values = isRule(of) ? valuesOf(of, rule?.value ?? null, typed) : [];
  const isStated = rule !== null && rule.value !== null;
  return {
    ...{ [KNOWN.confirm]: of, ...by },
    ...(values.length > 0 && { [KNOWN.value]: values }),
    ...(quote !== null && quote.trim() !== (rule?.quote ?? "") && { [KNOWN.quote]: quote.trim() }),
    ...(isStated && rule.sha256 !== null && { [KNOWN.agreed]: rule.sha256 }),
  };
}

/** The same of what a model proposes, as it stands. No check reads one of the other kind, which is given in
 * the model's words and has no mark of its own to the engine. */
const valuesOfProposal = (who: string, of: Of, { value, quote, sha256 }: Proposal) => ({
  ...{ [KNOWN.confirm]: of, [KNOWN.as]: who.trim() },
  ...(of === BY_HAND
    ? { [KNOWN.value]: [value], [KNOWN.quote]: quote }
    : { [KNOWN.agreed]: sha256 }),
});

/** What a press is of. */
interface Press {
  of: Of;
  act: Act;
  draft: Draft | null;
  proposal: Proposal | null;
}

export class RulesOf extends OfPaper<RulesState> {
  /** A model that reads the pages and proposes the rules. */
  readonly asking: Asking;
  /** What the last one was of, as the page showed it once it was done. */
  #after: string | null = null;

  constructor(engine: Engine, root: string, providers: Providers) {
    super(engine, root, {
      ...{ told: null, failed: null, doing: null, waitsFor: null },
      ...{ isOld: false, on: null, who: "", drafts: {}, last: null },
    });
    this.asking = new Asking(engine, {
      ...{ root, providers },
      told: () => this.state.told,
      isHeld: () => this.state.doing !== null,
      heard: (told) => this.shows({ told, failed: null, isOld: false }, "own"),
      again: this.again,
    });
  }

  /** Whether the engine does something for the page that the person asked for, so that nothing else can
   * begin. */
  get isHeld(): boolean {
    return this.state.doing !== null || this.asking.isBusy;
  }

  /** The person comes to the page. It can be another one than before, so each says who they are. What was
   * typed stays. */
  override enter(project: Followed): () => void {
    this.become({ who: "", last: null, isOld: true });
    const leave = super.enter(project);
    return () => {
      leave();
      this.asking.leave();
    };
  }

  /** It is read as the app's own: what the person presses elsewhere on the page goes first. */
  protected override comes(): void {
    this.again();
  }

  readonly named = (who: string): void => this.become({ who });

  /** The person fills something in, or begins to. */
  readonly fill = (of: Of, change: Partial<Draft>): void => {
    const slug = slugOf(this.state.told);
    if (slug === null) return;
    const { drafts, last } = this.state;
    const now = drafts[keyOf(slug, of)] ?? NOTHING;
    this.become({
      drafts: { ...drafts, [keyOf(slug, of)]: { ...now, ...change } },
      last: last?.of === of ? null : last,
    });
  };

  /** Leaves what was being filled in of it. */
  readonly drop = (of: Of): void => {
    const slug = slugOf(this.state.told);
    if (slug !== null) this.become({ drafts: without(this.state.drafts, keyOf(slug, of)) });
  };

  /** Has the engine write what the person says: of a rule as it is, or as they filled it in. To be called on
   * their own press, and by nothing else. */
  readonly say = (of: Of, act: Act, isFilledIn: boolean): Promise<void> =>
    this.#writes({ of, act, draft: isFilledIn ? draftOf(this.state, of) : null, proposal: null });

  /** Has it write what a model proposes of it, as the page shows it. That is the person's own word too. */
  readonly take = (of: Of, proposal: Proposal): Promise<void> =>
    this.#writes({ of, act: "confirm", draft: null, proposal });

  async #writes({ of, act, draft, proposal }: Press): Promise<void> {
    const { told: shown, who } = this.state;
    const slug = slugOf(shown);
    const before = printOf(shown, of, proposal);
    if (this.isHeld || slug === null || before === null) return;
    const values = proposal
      ? valuesOfProposal(who, of, proposal)
      : valuesFor(this.state, of, act, draft);
    this.become({ doing: "writing", on: of, last: null });
    const { now } = await this.read("run");
    this.become(now);
    if (now.failed) return this.#ends({ of, act, kind: "unread" });
    if (printOf(this.state.told, of, proposal) !== before) {
      return this.#ends({ of, act, kind: "changed" });
    }
    const done = await this.runs("run", JOURNAL, { ...values, [KNOWN.json]: true });
    const told = journalOf(done.outcome);
    if (told && isRead(told)) {
      this.become({ told, failed: null });
      const { error } = told;
      if (error) return this.#ends({ of, act, kind: "refused", ...error });
      // What was typed since the press is no part of it, and stays.
      const key = keyOf(slug, of);
      const isAll = this.state.drafts[key] === draft;
      if (draft && isAll) this.become({ drafts: without(this.state.drafts, key) });
      return this.#ends({ of, act, kind: "written" });
    }
    this.become({ doing: "answered" });
    this.become((await this.read("run")).now);
    const why = { outcome: done.outcome, said: told?.error?.says ?? done.said };
    this.#ends({ of, act, kind: isUnanswered(done.outcome) ? "no-answer" : "not", ...why });
  }

  #ends(last: Last): void {
    this.#after = printOf(this.state.told, last.of, null);
    this.become({ doing: null, on: null, last });
  }

  protected override shows(now: Partial<RulesState>, whose: Whose): void {
    const { last } = this.state;
    const told = now.told ?? this.state.told;
    const isOther = last !== null && printOf(told, last.of, null) !== this.#after;
    super.shows({ ...now, last: whose === "run" || isOther ? null : last }, whose);
  }

  protected async read(whose: Whose): Promise<Read<RulesState>> {
    const done = await this.runs(whose, JOURNAL, { [KNOWN.json]: true });
    if (done.outcome.kind === "stopped" && whose === "own") return { now: {}, gaveWay: true };
    const told = journalOf(done.outcome);
    if (told && isRead(told)) return { now: { told, failed: null, isOld: false }, gaveWay: false };
    const failed = { outcome: done.outcome, said: told?.error?.says ?? done.said };
    return { now: { failed, isOld: false }, gaveWay: false };
  }
}

const without = (drafts: RulesState["drafts"], key: string): RulesState["drafts"] =>
  Object.fromEntries(Object.entries(drafts).filter(([one]) => one !== key));

/** Where the line of the journal stands. */
export type Standing =
  | { kind: "reading" | "unknown" }
  /** The paper names no journal, or one whose rules the project does not hold. */
  | { kind: "no-journal" }
  | { kind: "no-profile" }
  | { kind: "unread" }
  /** The project holds no rule of it. */
  | ({ kind: "empty" } & Unsaid)
  | ({ kind: "left" | "done"; confirmed: number; unconfirmed: number } & Unsaid);

/** Of how many a model proposes something, and of how many nobody has said anything. */
interface Unsaid {
  proposed: number;
  open: number;
}

export function standingOf({ told, failed, isOld }: RulesState): Standing {
  // It is read for as long as somebody is there to see it.
  if (isOld) return { kind: "reading" };
  if (failed || !told) return { kind: failed ? "unknown" : "reading" };
  if (told.target === null) return { kind: "no-journal" };
  if (!told.profile) return { kind: "no-profile" };
  if (told.profile.whyUnread !== null) return { kind: "unread" };
  const count = (...states: Rule["state"][]) =>
    told.rules.filter(({ state }) => states.includes(state)).length;
  const [confirmed, unconfirmed] = [count("confirmed"), count("unconfirmed")];
  const unsaid = { proposed: count("proposed"), open: count("open") };
  if (confirmed + unconfirmed === 0) return { kind: "empty", ...unsaid };
  return { kind: unconfirmed > 0 ? "left" : "done", confirmed, unconfirmed, ...unsaid };
}

export class Journals {
  readonly #engine: Engine;
  readonly #providers: Providers;
  #all: readonly RulesOf[] = [];

  constructor(engine: Engine, providers: Providers) {
    this.#engine = engine;
    this.#providers = providers;
  }

  /** That of the paper in this folder, the same as long as the app runs. */
  of(root: string): RulesOf {
    const known = this.#all.find((one) => samePath(one.root, root));
    if (known) return known;
    const made = new RulesOf(this.#engine, root, this.#providers);
    this.#all = [...this.#all, made];
    return made;
  }
}
