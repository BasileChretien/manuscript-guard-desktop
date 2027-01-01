// The approvals and sign-offs of each paper whose page was opened since the app began: what the engine
// says of them, which follows the paper's files, and what a person fills in to give theirs. Only their own
// press writes one, and it is of what the page showed as they chose their name.

import { fieldsOf } from "../commands/form.ts";
import { samePath } from "../commands/paths.ts";
import type { Capabilities } from "../engine/capabilities.ts";
import type { NotDone } from "../panel/models.ts";
import {
  type Engine,
  type Followed,
  isUnanswered,
  OfPaper,
  type Read,
  type Whose,
} from "../project/of-paper.ts";
import { type Approving, approvingOf, type Signing, signingOf } from "./assented.ts";

/** The arguments of `approve` and `sign` that the page gives by name. */
export const KNOWN = {
  ...{ json: "json", as: "as_", note: "note", agreed: "agreed", finding: "finding" },
} as const;

/** What an approval goes by here. A sign-off goes by its id, which has a slash. */
export const APPROVAL = "approve";

interface Part<Told> {
  /** The last the engine said. It stays on the page until it says another. */
  told: Told | null;
  /** Why it could not be read the last time, where it could not. */
  failed: NotDone | null;
}

/** What a person has filled in and not given. */
export interface Draft {
  /** Who they say they are, by what names them to the engine. */
  as: string | null;
  note: string;
}

/** What a person's press gives. */
export interface Asked {
  /** `APPROVAL`, or the id of what is signed. */
  of: string;
  name: string;
  command: "approve" | "sign";
  values: Readonly<Record<string, unknown>>;
}

/** How the last one went. */
export type Last = { of: string; name: string } & (
  | { kind: "given" }
  /** `changed`: what the page showed is not so any more. `not-known`: it can have been written. */
  | ({ kind: "refused"; why: "engine" | "changed" | "not-known" } & NotDone)
);

export interface AssentState {
  approvals: Part<Approving>;
  signOffs: Part<Signing>;
  doing: "reading" | "writing" | "answered" | null;
  waitsFor: string | null;
  /** Each with the fingerprint of what the page showed as it was filled in. */
  drafts: Readonly<Record<string, Draft & { shown: string }>>;
  last: Last | null;
}

const NOTHING = { told: null, failed: null };

export class AssentsOf extends OfPaper<AssentState> {
  /** The last that was given, where it is not known whether it was written. */
  #unsure: { asked: Asked; done: NotDone } | null = null;

  constructor(engine: Engine, root: string) {
    super(engine, root, {
      ...{ approvals: NOTHING, signOffs: NOTHING, drafts: {}, last: null },
      ...{ doing: null, waitsFor: null },
    });
  }

  /** The person comes to the page. It can be another one than before, so nobody is chosen: each says who
   * they are. What was typed stays. */
  override enter(project: Followed): () => void {
    const all = Object.entries(this.state.drafts);
    const drafts = Object.fromEntries(all.map(([of, draft]) => [of, { ...draft, as: null }]));
    this.become({ drafts });
    return super.enter(project);
  }

  /** The person fills something in. */
  fill(of: string, draft: Draft): void {
    const shown = printOf(this.state, of);
    if (shown === null) return;
    const { drafts, last } = this.state;
    this.become({
      drafts: { ...drafts, [of]: { ...draft, shown } },
      last: last?.of === of ? null : last,
    });
  }

  /** Gives it. To be called on the person's own press, and by nothing else. */
  async give(asked: Asked): Promise<void> {
    if (this.state.doing) return;
    const { of, name } = asked;
    const draft = this.state.drafts[of];
    this.become({ doing: "writing", last: null });
    const done = await this.runs("run", asked.command, asked.values);
    this.become({ doing: "answered" });
    const { now } = await this.read("run");
    const last: Last = { of, name, ...wentHow(asked, done, now) };
    this.#unsure = isNotKnown(last) ? { asked, done } : null;
    // What was filled in since the press is no part of it, and stays. Who left and came back filled nothing in.
    const left = this.state.drafts[of];
    const isLeft = left === draft || (left?.as === null && left.note === draft?.note);
    const isAll = last.kind === "given" && isLeft;
    const { [of]: _, ...others } = this.state.drafts;
    this.become({ ...now, doing: null, last, ...(isAll && { drafts: others }) });
  }

  protected override shows(now: Partial<AssentState>, whose: Whose): void {
    const last = this.#lastAfter(now, whose);
    // Where it was written after all, what they said with it is no other author's to give.
    const isSettled = isNotKnown(this.state.last) && last?.kind === "given";
    const { [last?.of ?? ""]: _, ...others } = this.state.drafts;
    super.shows({ ...now, last, ...(isSettled && { drafts: others }) }, whose);
  }

  /** What is still to be said of the last one, once this was read. It is of the paper as it was then, and
   * what was not known of it is known where it can be read. */
  #lastAfter(now: Partial<AssentState>, whose: Whose): Last | null {
    const { last } = this.state;
    if (!last) return null;
    if (isNotKnown(last) && this.#unsure) {
      const { asked, done } = this.#unsure;
      if (!isRead(asked, now)) return last;
      const how: Last = { of: last.of, name: last.name, ...wentHow(asked, done, now) };
      if (!isNotKnown(how)) return how;
      // The page shows how each stands. Once they have looked, there is nothing to say.
      return whose === "run" ? null : last;
    }
    const isOther = printOf({ ...this.state, ...now }, last.of) !== printOf(this.state, last.of);
    return isOther ? null : last;
  }

  protected async read(whose: Whose): Promise<Read<AssentState>> {
    const values = { [KNOWN.json]: true };
    const approve = await this.runs(whose, "approve", values);
    if (approve.outcome.kind === "stopped") return { now: {}, gaveWay: true };
    const sign = await this.runs(whose, "sign", values);
    const now = {
      approvals: partOf(approve, approvingOf, this.state.approvals),
      signOffs: partOf(sign, signingOf, this.state.signOffs),
    };
    return { now, gaveWay: sign.outcome.kind === "stopped" };
  }
}

function partOf<Told>(
  done: NotDone,
  read: (outcome: NotDone["outcome"]) => Told | null,
  before: Part<Told>,
): Part<Told> {
  const told = read(done.outcome);
  return told ? { told, failed: null } : { told: before.told, failed: done };
}

type Parts = Pick<AssentState, "approvals" | "signOffs">;

/** What stands for what is approved or signed, as the engine said it last. */
function printOf({ approvals, signOffs }: Parts, of: string): string | null {
  const told = of === APPROVAL ? approvals.told : null;
  return (told ?? signOffs.told?.sign_offs.find(({ id }) => id === of))?.fingerprint ?? null;
}

/** What is filled in of it. A name that was chosen for what has changed since is not chosen. */
export function draftOf(state: AssentState, of: string): Draft & { hasChanged: boolean } {
  const draft = state.drafts[of];
  const hasChanged = draft !== undefined && draft.shown !== printOf(state, of);
  const { as = null, note = "" } = draft ?? {};
  return { as: hasChanged ? null : as, note, hasChanged: hasChanged && as !== null };
}

/** What a press gives now, or null while nobody has said who they are. */
export function askedOf(state: AssentState, of: string): Asked | null {
  const { as, note } = draftOf(state, of);
  const isApproval = of === APPROVAL;
  const who = isApproval
    ? state.approvals.told?.authors
    : state.signOffs.told?.sign_offs.find(({ id }) => id === of)?.who;
  const name = as === null ? undefined : who?.find((one) => one.as === as)?.name;
  if (name === undefined) return null;
  const said = note.trim();
  const values = {
    ...{ [KNOWN.as]: as, [KNOWN.agreed]: printOf(state, of) },
    ...(!isApproval && { [KNOWN.finding]: of }),
    ...(said !== "" && { [KNOWN.note]: said }),
  };
  return { of, name, command: isApproval ? "approve" : "sign", values };
}

const isNotKnown = (last: Last | null): boolean =>
  last?.kind === "refused" && last.why === "not-known";

/** Whether the engine has said how it stands now. */
function isRead({ of }: Asked, { approvals, signOffs }: Partial<AssentState>): boolean {
  const read = of === APPROVAL ? approvals : signOffs;
  return read !== undefined && read.failed === null;
}

/** How it went, from what the engine answered and from what stands then. */
function wentHow(asked: Asked, done: NotDone, now: Partial<AssentState>) {
  const { outcome } = done;
  if (outcome.kind === "done" && outcome.exit === 0) return { kind: "given" as const };
  const { approvals = NOTHING, signOffs = NOTHING } = now;
  const refused = (why: "engine" | "changed" | "not-known") =>
    ({ kind: "refused", why, ...done }) as const;
  const isSaid = isRead(asked, now);
  const hasChanged = printOf({ approvals, signOffs }, asked.of) !== asked.values[KNOWN.agreed];
  if (!isUnanswered(outcome)) return refused(isSaid && hasChanged ? "changed" : "engine");
  if (stands({ approvals, signOffs }, asked)) return { kind: "given" as const };
  // One that was written before a change is there, and is not of what is shown now.
  return refused(isSaid && !hasChanged ? "engine" : "not-known");
}

function stands({ approvals, signOffs }: Parts, { of, name, values }: Asked): boolean {
  if (of === APPROVAL)
    return (
      approvals.told?.authors.some(
        (one) => one.as === values[KNOWN.as] && one.state === "approved",
      ) === true
    );
  const now = signOffs.told?.sign_offs.find(({ id }) => id === of);
  return now?.state === "signed" && now.signed?.person === name;
}

/** Where the line stands. */
export type Standing =
  | { kind: "reading" }
  /** The engine could not say all of it. */
  | { kind: "unknown" }
  | ({ kind: "done" | "left" } & Counted);
export interface Counted {
  authors: number;
  approved: number;
  toSign: number;
  signed: number;
}

export function standingOf({ approvals, signOffs, doing }: AssentState): Standing {
  if (approvals.failed || signOffs.failed) return { kind: "unknown" };
  if (!approvals.told || !signOffs.told) return { kind: doing ? "reading" : "unknown" };
  const { authors } = approvals.told;
  const { sign_offs: all } = signOffs.told;
  const counted = {
    ...{ authors: authors.length, toSign: all.length },
    approved: authors.filter(({ state }) => state === "approved").length,
    signed: all.filter(({ state }) => state === "signed").length,
  };
  const isDone =
    authors.length > 0 && counted.approved === authors.length && counted.signed === all.length;
  return { kind: isDone ? "done" : "left", ...counted };
}

/** Whether the engine can say them, and be told of what was shown with the person's yes. */
export const canSay = ({ commands }: Capabilities): boolean =>
  ["approve", "sign"].every((name) => {
    const command = commands.find((one) => one.name === name);
    const taken = command ? fieldsOf(command).map((one) => one.name) : [];
    return [KNOWN.json, KNOWN.as, KNOWN.agreed, KNOWN.note].every((one) => taken.includes(one));
  });

export class Assents {
  readonly #engine: Engine;
  #all: readonly AssentsOf[] = [];

  constructor(engine: Engine) {
    this.#engine = engine;
  }

  /** Those of the paper in this folder, the same as long as the app runs. */
  of(root: string): AssentsOf {
    const known = this.#all.find((one) => samePath(one.root, root));
    if (known) return known;
    const made = new AssentsOf(this.#engine, root);
    this.#all = [...this.#all, made];
    return made;
  }
}
