// How AI was used in each paper whose page was opened since the app began: what the engine says of it,
// which follows the paper's files, and what an author fills in to declare the rest. Only the person's own
// yes writes a declaration.

import { samePath } from "../commands/paths.ts";
import { type Outcome, waitsAfter } from "../engine/client.ts";
import type { NotDone } from "../panel/models.ts";
import type { Project } from "../project/project.ts";
import type { Turns } from "../project/turns.ts";
import { Store } from "../settings/store.ts";
import { type Asked, type Draft, holds } from "./declaring.ts";
import { type AiUse, aiUseOf } from "./told.ts";

type Engine = Pick<Turns, "run" | "own">;
/** The project that is open, whose files the page follows. */
export type Followed = Pick<Project, "state" | "subscribe">;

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

type Read = Pick<UseState, "told" | "failed">;

/** What can have begun to write before it ended with no answer. */
const UNANSWERED: readonly Outcome["kind"][] = ["late", "lost", "stopped"];

export class UseOfAi extends Store<UseState> {
  readonly root: string;
  readonly #engine: Engine;
  /** Counts the changes of the files that are to be read, and those that were. */
  #changes = { heard: 0, read: 0 };
  #isFollowing = false;
  #isOn = false;

  constructor(engine: Engine, root: string) {
    super({ told: null, failed: null, doing: null, waitsFor: null, draft: null, last: null });
    this.#engine = engine;
    this.root = root;
  }

  /** The person comes to the page. It follows the project's files until what this gives is called. */
  enter(project: Followed): () => void {
    let heard = project.state.changes;
    this.#isOn = true;
    const leave = project.subscribe(() => {
      const { changes, changing } = project.state;
      if (changing || changes === heard) return;
      heard = changes;
      this.#changes.heard += 1;
      void this.#follow();
    });
    void this.look();
    return () => {
      this.#isOn = false;
      leave();
    };
  }

  /** Reads it, since the person came or asked. */
  readonly look = async (): Promise<void> => {
    if (this.state.doing) return;
    this.become({ doing: "reading" });
    this.#shows(await this.#read("run"));
    this.become({ doing: null });
  };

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
    const done = await this.#run("run", "declare", asked.values);
    this.become({ doing: "answered" });
    const now = await this.#read("run");
    const last = lastOf(asked, done, now.failed ? null : now.told);
    // What was filled in since the yes is no part of it, and stays.
    const isAll = last.kind === "declared" && this.state.draft === draft;
    this.become({ ...now, doing: null, last, ...(isAll && { draft: null }) });
  }

  /** This was read, by itself. What was said of the last declaration is of the paper as it was then. */
  #shows(now: Read): void {
    const isOther = now.told?.fingerprint !== this.state.told?.fingerprint;
    this.become({ ...now, ...(isOther && { last: null }) });
  }

  /** Reads it again after a change of the files, which nobody asked for. */
  async #follow(): Promise<void> {
    if (this.#isFollowing) return;
    this.#isFollowing = true;
    while (this.#isOn && this.#changes.read !== this.#changes.heard) {
      const { heard } = this.#changes;
      const now = await this.#read("own");
      // It gave way to something that the person runs, and that can change the files too.
      if (now.failed?.outcome.kind === "stopped") continue;
      this.#changes.read = heard;
      this.#shows(now);
    }
    this.#isFollowing = false;
  }

  async #read(whose: keyof Engine): Promise<Read> {
    const done = await this.#run(whose, "review", { ai_use: true, json: true });
    const told = aiUseOf(done.outcome);
    return told ? { told, failed: null } : { told: this.state.told, failed: done };
  }

  async #run(whose: keyof Engine, command: string, values: Asked["values"]): Promise<NotDone> {
    let said = "";
    const job = { command, values, folder: this.root };
    const running = this.#engine[whose](
      job,
      (event) => {
        if (event.kind === "output") said += event.stream === "stderr" ? event.text : "";
        else if (whose === "run") this.become({ waitsFor: waitsAfter(event) });
      },
      () => {},
    );
    const outcome = await running.ended;
    if (whose === "run") this.become({ waitsFor: null });
    return { outcome, said };
  }
}

/** How it went, from what the engine answered and from the declaration there is then. */
function lastOf(asked: Asked, done: NotDone, now: AiUse | null): Last {
  const { outcome } = done;
  const isUnanswered = UNANSWERED.includes(outcome.kind);
  if (outcome.kind === "done" && outcome.exit === 0) return { kind: "declared" };
  if (isUnanswered && now && holds(now.declaration, asked)) return { kind: "declared" };
  if (isUnanswered && !now) return { kind: "refused", why: "not-known", ...done };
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
