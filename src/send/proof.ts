// The publisher's proof of each paper whose page was opened since the app began: the file the person
// dropped or named, what it is compared with, and how that went. The engine reads it on this computer.
// Nothing of it is sent or written.

import { Desk, type Run } from "../commands/desk.ts";
import { fieldsOf } from "../commands/form.ts";
import { folderOf, pathFrom, samePath } from "../commands/paths.ts";
import type { Capabilities, Command } from "../engine/capabilities.ts";
import type { EngineClient } from "../engine/client.ts";
import { followed, type Heard, type Since } from "../project/since.ts";
import { asksOf, comparedOf, type Refused, type Report } from "./compared.ts";

export const PROOF = "proof";
/** The arguments that the page gives by name. */
export const KNOWN = {
  ...{ proof: "proof", against: "against" },
  ...{ supplement: "supplementary", json: "json" },
} as const;

/** What the person filled in, as they typed it. */
export interface Filled {
  proof: string;
  /** Whether it is compared with a document they name, and not with the one in the pack. */
  isOther: boolean;
  against: string;
  /** Whether it is the proof of the supplement. */
  isSupplement: boolean;
}

export interface ProofState {
  filled: Filled;
  /** Whether it was asked for as it is filled in now, and could not be begun. */
  isTried: boolean;
  /** Whether the project has changed since it was compared. */
  since: Since;
  /** How many were dropped, to lead the person there at each. */
  dropped: number;
}

/** What is wrong with the two paths, where something is. */
export function wrongIn({ proof, isOther, against }: Filled) {
  return { proof: wrongWith(proof), against: isOther ? wrongWith(against) : null };
}

function wrongWith(text: string): "missing" | "not-whole" | null {
  const path = pathFrom(text);
  if (path === "") return "missing";
  return folderOf(path) === null ? "not-whole" : null;
}

const NOTHING: Filled = { proof: "", isOther: false, against: "", isSupplement: false };

export class ProofOf {
  readonly root: string;
  /** Where it is run. It is its own, so that no other paper's is stopped for it. */
  readonly desk: Desk;
  readonly #watchers = new Set<() => void>();
  #state: ProofState = { filled: NOTHING, isTried: false, since: "unsure", dropped: 0 };
  #leaves = () => {};
  /** The one that runs, until it has ended. */
  #running: Promise<void> = Promise.resolve();
  #asked = 0;

  constructor(engine: Pick<EngineClient, "run">, root: string) {
    this.root = root;
    this.desk = new Desk(engine);
  }

  get state(): ProofState {
    return this.#state;
  }

  readonly subscribe = (watcher: () => void): (() => void) => {
    this.#watchers.add(watcher);
    return () => this.#watchers.delete(watcher);
  };

  readonly fill = (filled: Partial<Filled>): void => {
    this.#become({ filled: { ...this.#state.filled, ...filled }, isTried: false });
  };

  /** Has the proof that was dropped compared. One that is still read makes place for it. */
  take(command: Command, project: Heard, proof: string): Promise<void> {
    this.fill({ proof });
    this.#become({ dropped: this.#state.dropped + 1 });
    return this.compare(command, project);
  }

  /** Has it compared as it is filled in, unless a path is wrong. */
  async compare(command: Command, project: Heard): Promise<void> {
    const { filled } = this.#state;
    const { proof, against } = wrongIn(filled);
    if (proof || against) return this.#become({ isTried: true });
    this.#asked += 1;
    const asked = this.#asked;
    this.desk.stop(command);
    await this.#running;
    // Another was asked for meanwhile.
    if (asked !== this.#asked) return;
    this.#leaves();
    // The pack is built.
    this.#leaves = followed(project, (since) => this.#become({ since }), { withBuilds: true });
    const ends = this.desk.run(command, {
      ...{ folder: this.root, values: {} },
      more: { ...valuesOf(filled), [KNOWN.json]: true },
    });
    this.#running = ends;
    await ends;
  }

  #become(now: Partial<ProofState>): void {
    this.#state = { ...this.#state, ...now };
    for (const watcher of this.#watchers) watcher();
  }
}

/** What is given to the engine of it. */
function valuesOf({
  proof,
  isOther,
  against,
  isSupplement,
}: Filled): Readonly<Record<string, unknown>> {
  return {
    [KNOWN.proof]: pathFrom(proof),
    ...(isOther && { [KNOWN.against]: pathFrom(against) }),
    ...(isSupplement && { [KNOWN.supplement]: true }),
  };
}

/** The proof a run is of, or was. */
export const proofIn = ({ more }: Run): string => String(more[KNOWN.proof] ?? "");

/** Whether a run is of what is filled in now. */
export function isOf({ more }: Run, filled: Filled): boolean {
  const now = valuesOf(filled);
  return [KNOWN.proof, KNOWN.against, KNOWN.supplement].every((one) => more[one] === now[one]);
}

/** What is known of the proof. */
export type Standing =
  | { kind: "none" | "comparing" }
  /** So many things to ask for, or to accept or ask about. */
  | { kind: "asks"; count: number }
  | { kind: "words"; count: number }
  | { kind: "clean" }
  /** There is no report, or none that can be read. */
  | { kind: "not" | "unread" };

export function standingOf(run: Run | null): Standing {
  if (run === null) return { kind: "none" };
  if (run.kind === "running") return { kind: "comparing" };
  if (run.outcome.kind !== "done") return { kind: "not" };
  const told = comparedOf(run.outcome);
  if (told === null) return { kind: "unread" };
  if (told.kind === "refused") return { kind: "not" };
  const asks = asksOf(told).length;
  if (asks > 0) return { kind: "asks", count: asks };
  const words = told.changes.filter(({ kind }) => kind === "copy-edit").length;
  return words > 0 ? { kind: "words", count: words } : { kind: "clean" };
}

/** What the engine said of it, once it has ended. */
export const toldOf = (run: Run | null): Report | Refused | null =>
  run?.kind === "ended" ? comparedOf(run.outcome) : null;

/** The engine's command, or `null` where it has not all that the page gives it. */
export function commandFor({ commands }: Capabilities): Command | null {
  const command = commands.find(({ name }) => name === PROOF);
  if (!command) return null;
  const taken = fieldsOf(command).map(({ name }) => name);
  return Object.values(KNOWN).every((one) => taken.includes(one)) ? command : null;
}

/** The proofs, one for each paper, and the one whose line is on the screen: what is dropped on the
 * window is for that one. */
export class Proofs {
  readonly #engine: Pick<EngineClient, "run">;
  #all: readonly ProofOf[] = [];
  #here: ((proof: string) => void) | null = null;

  constructor(engine: Pick<EngineClient, "run">) {
    this.#engine = engine;
  }

  /** That of the paper in this folder, the same as long as the app runs. */
  of(root: string): ProofOf {
    const known = this.#all.find((one) => samePath(one.root, root));
    if (known) return known;
    const made = new ProofOf(this.#engine, root);
    this.#all = [...this.#all, made];
    return made;
  }

  get isHere(): boolean {
    return this.#here !== null;
  }

  /** Its line is on the screen, until what this gives is called. */
  enter(one: ProofOf, command: Command, project: Heard): () => void {
    const take = (proof: string) => void one.take(command, project, proof);
    this.#here = take;
    return () => {
      if (this.#here === take) this.#here = null;
    };
  }

  take(proof: string): void {
    this.#here?.(proof);
  }
}
