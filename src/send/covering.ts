// The covering letter of each paper whose page was opened since the app began: where it stands, as the
// engine says it, which follows the paper's files, and its beginning. Only the person's own press begins
// one. What they write in it is saved as the paper's text is (`src/write/`).

import { fieldsOf } from "../commands/form.ts";
import { samePath } from "../commands/paths.ts";
import type { Capabilities } from "../engine/capabilities.ts";
import type { Outcome } from "../engine/client.ts";
import { documentOf } from "../engine/providers.ts";
import { type Finding, readFinding } from "../findings/findings.ts";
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

export const COMMAND = "covering-letter";
/** The arguments that the page gives by name. */
export const KNOWN = { begin: "begin", json: "json" } as const;

/** The letter of the next submission, there or not. */
export interface Letter {
  /** As the engine names it among the files of the text, once it is there. */
  file: string;
  isThere: boolean;
  /** The journal by its own name, or by that of its profile. */
  journal: string;
  /** The round of revision it goes with. */
  round: number | null;
}

/** What the journal's page asks of the letter, which no check reads. */
export interface Ask {
  rule: string;
  quote: string;
}

export interface Covering {
  /** `null` where none can be begun, as while the paper names no journal. */
  letter: Letter | null;
  asks: readonly Ask[];
  /** Why there is none, in the engine's words. */
  none: string | null;
  /** What in it stops the pack, and what there is to look at. */
  stops: readonly Finding[];
  others: readonly Finding[];
}

/** What the engine prints (`covering-letter.schema.json`). */
interface Printed {
  ok: boolean;
  letter: {
    file: string;
    exists: boolean;
    begun: boolean;
    journal: string;
    name: string | null;
    round: number | null;
  } | null;
  asks: Ask[];
  error: { code: string; says: string } | null;
  findings: unknown[];
}

const SCHEMA = "manuscript-guard/covering-letter/1";

/** Where the letter stands, or `null` where the answer cannot be read, or says two things that cannot both
 * be: a letter is never done on half an answer. */
export function coveringOf(outcome: Outcome): Covering | null {
  const printed = documentOf<Printed>(outcome, SCHEMA, [0, 1]);
  if (!printed) return null;
  const { ok, letter: its, asks, error } = printed;
  const findings = printed.findings.map(readFinding);
  if (!findings.every((one) => one !== null)) return null;
  const stops = findings.filter(({ severity }) => severity === "fail");
  const isThere = its?.exists === true;
  // It is `ok` with its gaps where the command has just begun it.
  const isMeant = isThere ? its.begun || ok === (stops.length === 0) : !ok && error !== null;
  if (!isMeant) return null;
  const letter = its && {
    ...{ file: its.file, isThere, round: its.round },
    journal: its.name ?? its.journal,
  };
  const others = findings.filter((one) => !stops.includes(one));
  return { letter, asks, none: isThere ? null : (error?.says ?? null), stops, others };
}

/** How its beginning went. */
export type Last =
  | { kind: "begun" }
  /** `not-known`: no answer came that can be read, and the letter could not be read after it. */
  | ({ kind: "not" | "not-known" } & NotDone);

export interface CoveringState extends Reads {
  /** The last the engine said. It stays on the page until it says another. */
  told: Covering | null;
  /** Why it could not be read the last time, where it could not. */
  failed: NotDone | null;
  /** Whether what was told can be from before a change of the paper's files. It is read again then. */
  old: boolean;
  doing: "reading" | "writing" | "answered" | null;
  last: Last | null;
}

const isThere = ({ told }: Pick<CoveringState, "told">): boolean => told?.letter?.isThere === true;

const AT_FIRST: CoveringState = {
  ...{ told: null, failed: null, old: false },
  ...{ doing: null, waitsFor: null, last: null },
};

export class CoveringOf extends OfPaper<CoveringState> {
  /** Counts what can have changed the letter, so that a reading from before one is known to be old. */
  #changes = 0;

  constructor(engine: Engine, root: string) {
    super(engine, root, AT_FIRST);
  }

  override enter(project: Followed): () => void {
    // How a beginning went is not said again to who comes back, and nobody followed the files meanwhile. What
    // is being read since before is as old as what was.
    this.#changes += 1;
    this.become({ last: null, old: true });
    const leaves = [this.#follows(project), super.enter(project)];
    return () => {
      for (const leave of leaves) leave();
    };
  }

  /** Hears what the project says is old: each change that its folder tells of, and each save of the app's
   * own, of which a folder that nobody can watch says nothing. */
  #follows(project: Followed): () => void {
    let { old, report, next, changes } = project.state;
    return project.subscribe(() => {
      const now = project.state;
      // What the app finds in the project can be old by then, and is itself no change.
      const isFound = now.report !== report || now.next !== next;
      const isChanged = now.old !== old && now.old.check && !isFound;
      const isTold = now.changes !== changes;
      ({ old, report, next, changes } = now);
      if (!isChanged) return;
      this.#changes += 1;
      this.become({ old: true });
      // What the folder tells of is read once its files are still.
      if (!isTold && !now.changing) this.again();
    });
  }

  /** It is read as the app's own. The engine takes one job at a time in a paper, and this is one line of a
   * page: what the person presses in another meanwhile goes first. */
  protected override comes(): void {
    this.again();
  }

  /** Has the engine begin it. To be called on the person's own press, and by nothing else. */
  readonly begin = async (): Promise<void> => {
    if (this.state.doing) return;
    this.become({ doing: "writing", last: null });
    const changes = this.#changes;
    const done = await this.runs("run", COMMAND, { [KNOWN.json]: true, [KNOWN.begin]: true });
    const isDone = done.outcome.kind === "done" && done.outcome.exit === 0;
    const told = isDone ? coveringOf(done.outcome) : null;
    if (told) {
      const now = { told, failed: null, old: changes !== this.#changes };
      return this.become({ ...now, doing: null, last: { kind: "begun" } });
    }
    this.become({ doing: "answered" });
    const { now } = await this.read("run");
    this.become({ ...now, doing: null, last: wentHow(done, now) });
  };

  protected override shows(now: Partial<CoveringState>, whose: Whose): void {
    super.shows({ ...now, last: whose === "run" ? null : this.#lastAfter(now) }, whose);
  }

  /** What was not known of its beginning is known once the letter can be read. */
  #lastAfter({ told, failed }: Partial<CoveringState>): Last | null {
    const { last } = this.state;
    if (last?.kind !== "not-known" || failed !== null || !told) return last;
    return isThere({ told }) ? { kind: "begun" } : null;
  }

  protected async read(whose: Whose): Promise<Read<CoveringState>> {
    const changes = this.#changes;
    const done = await this.runs(whose, COMMAND, { [KNOWN.json]: true });
    if (done.outcome.kind === "stopped") return { now: {}, gaveWay: true };
    const told = coveringOf(done.outcome);
    const old = changes !== this.#changes;
    return { now: told ? { told, failed: null, old } : { failed: done }, gaveWay: false };
  }
}

/** Whether one can have been begun, for all that the engine answered. It writes the letter before it reads
 * the rest of the paper, so an end that says nothing of the letter does not say that there is none. */
function canBeBegun(outcome: Outcome): boolean {
  if (outcome.kind !== "done") return isUnanswered(outcome);
  return !documentOf<Printed>(outcome, SCHEMA, [2])?.error;
}

/** How it went where the engine did not say that it began one, by what is there then. */
function wentHow(done: NotDone, { told, failed }: Partial<CoveringState>): Last {
  if (!canBeBegun(done.outcome)) return { kind: "not", ...done };
  if (failed !== null || !told) return { kind: "not-known", ...done };
  return isThere({ told }) ? { kind: "begun" } : { kind: "not", ...done };
}

/** Where the line stands. */
export type Standing =
  /** `nowhere`: none can be begun yet. */
  { kind: "reading" | "unknown" | "nowhere" | "none" | "done" } | { kind: "left"; count: number };

export function standingOf({ told, failed }: CoveringState): Standing {
  if (failed) return { kind: "unknown" };
  // It is read for as long as somebody is there to see it.
  if (!told) return { kind: "reading" };
  const { letter, stops } = told;
  if (!letter) return { kind: "nowhere" };
  if (!letter.isThere) return { kind: "none" };
  return stops.length === 0 ? { kind: "done" } : { kind: "left", count: stops.length };
}

/** Whether the engine can say where it stands, and begin it. */
export function canBegin({ commands }: Capabilities): boolean {
  const command = commands.find(({ name }) => name === COMMAND);
  const taken = command ? fieldsOf(command).map(({ name }) => name) : [];
  return Object.values(KNOWN).every((one) => taken.includes(one));
}

export class CoveringLetters {
  readonly #engine: Engine;
  #all: readonly CoveringOf[] = [];

  constructor(engine: Engine) {
    this.#engine = engine;
  }

  /** That of the paper in this folder, the same as long as the app runs. */
  of(root: string): CoveringOf {
    const known = this.#all.find((one) => samePath(one.root, root));
    if (known) return known;
    const made = new CoveringOf(this.#engine, root);
    this.#all = [...this.#all, made];
    return made;
  }
}
