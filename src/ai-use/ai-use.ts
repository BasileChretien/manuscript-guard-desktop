// How AI was used in each paper whose page was opened since the app began: what the engine says of it,
// which follows the paper's files, and what an author fills in to declare the rest. Only the person's own
// yes writes a declaration.

import { samePath } from "../commands/paths.ts";
import type { NotDone } from "../panel/models.ts";
import { type Engine, isUnanswered, OfPaper, type Read, type Whose } from "../project/of-paper.ts";
import { type Asked, type Draft, holds } from "./declaring.ts";
import { type AiUse, aiUseOf } from "./told.ts";

/** How the last declaration went. */
export type Last =
  | { kind: "declared" }
  | ({
      kind: "refused";
      /** `changed`: since the paper is not what the page showed. `not-known`: it can have been written. */
      why: "engine" | "changed" | "not-known";
    } & NotDone);

export interface UseState {
  /** The last the engine said. It stays on the page until it says another. */
  told: AiUse | null;
  /** Why it could not be read the last time, where it could not. */
  failed: NotDone | null;
  /** What runs that the person asked for. It is `answered` once the engine is done with a declaration, and
   * reads what is on record after it. */
  doing: "reading" | "declaring" | "answered" | null;
  /** The command of an AI agent that this waits for, or `null` where it waits for none. */
  waitsFor: string | null;
  /** What the person has filled in and not declared. */
  draft: Draft | null;
  last: Last | null;
}

export class UseOfAi extends OfPaper<UseState> {
  constructor(engine: Engine, root: string) {
    const begins = {
      told: null,
      failed: null,
      doing: null,
      waitsFor: null,
      draft: null,
      last: null,
    };
    super(engine, root, begins);
  }

  /** The person fills something in. */
  fill(draft: Draft): void {
    this.become({ draft, last: null });
  }

  /** The person leaves the declaration as it is, which nobody can while another is written. */
  keep(): void {
    const { doing } = this.state;
    if (doing === "declaring" || doing === "answered") return;
    this.become({ draft: null, last: null });
  }

  /** Declares this. To be called on the person's own yes to it, and by nothing else. */
  async declare(asked: Asked): Promise<void> {
    if (this.state.doing) return;
    const { draft } = this.state;
    this.become({ doing: "declaring", last: null });
    const done = await this.runs("run", "declare", asked.values);
    this.become({ doing: "answered" });
    const { now } = await this.read("run");
    const last = lastOf(asked, done, now.failed ? null : (now.told ?? null));
    // What was filled in since the yes is no part of it, and stays.
    const isAll = last.kind === "declared" && this.state.draft === draft;
    this.become({ ...now, doing: null, last, ...(isAll && { draft: null }) });
  }

  /** What was said of the last declaration is of the paper as it was then. */
  protected override shows(now: Partial<UseState>, whose: Whose): void {
    const isOther = now.told?.fingerprint !== this.state.told?.fingerprint;
    super.shows({ ...now, ...(isOther && { last: null }) }, whose);
  }

  protected async read(whose: Whose): Promise<Read<UseState>> {
    const done = await this.runs(whose, "review", { ai_use: true, json: true });
    const told = aiUseOf(done.outcome);
    return {
      now: told ? { told, failed: null } : { told: this.state.told, failed: done },
      gaveWay: done.outcome.kind === "stopped",
    };
  }
}

/** How it went, from what the engine answered and from the declaration there is then. */
function lastOf(asked: Asked, done: NotDone, now: AiUse | null): Last {
  const { outcome } = done;
  if (outcome.kind === "done" && outcome.exit === 0) return { kind: "declared" };
  if (isUnanswered(outcome) && now && holds(now.declaration, asked)) return { kind: "declared" };
  if (isUnanswered(outcome) && !now) return { kind: "refused", why: "not-known", ...done };
  const isOther = now !== null && now.fingerprint !== asked.values.agreed;
  return { kind: "refused", why: isOther ? "changed" : "engine", ...done };
}

export class AiUses {
  readonly #engine: Engine;
  #all: readonly UseOfAi[] = [];

  constructor(engine: Engine) {
    this.#engine = engine;
  }

  /** That of the paper in this folder, the same as long as the app runs. */
  of(root: string): UseOfAi {
    const known = this.#all.find((one) => samePath(one.root, root));
    if (known) return known;
    const made = new UseOfAi(this.#engine, root);
    this.#all = [...this.#all, made];
    return made;
  }
}
