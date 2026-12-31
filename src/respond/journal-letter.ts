// The letter of a journal, on its way into a round of review. The person pastes it or opens a file, the
// engine divides it, and the person puts that right (`division.ts`). It is kept on this computer until
// its points are in the round (src-tauri/src/letters.rs), and is in no log and no message.

import { samePath } from "../commands/paths.ts";
import type { Answer, EngineClient, JobEvent, Outcome, RunningJob } from "../engine/client.ts";
import { isObject } from "../findings/findings.ts";
import { saidOf } from "../shell/audit-files.ts";
import { type SafetyCopies, safetyCopies } from "../write/unsaved.ts";
import { type Division, readDivision, whole } from "./division.ts";
import type { Round } from "./told.ts";

/** What the shell keeps: one for each project. */
export interface LetterStore {
  held: (project: string) => Promise<string | null>;
  keep: (project: string, letter: string) => Promise<void>;
  drop: (project: string) => Promise<void>;
}

/** What it takes to have a letter divided, beside the command that reads one from a file. */
export interface Letters extends Pick<EngineClient, "text"> {
  store: LetterStore;
}

/** What hears of the round that is written. */
interface Hearing {
  /** That a file of the project in this folder is about to be written (`Project.saving`). */
  saving: (root: string) => () => void;
  look: () => void;
}

type Doing = "held" | "dividing" | "entering";

/** What was asked for and did not go well. */
export type Fault =
  /** What was kept could not be read. `said` is `null` where it is not for Windows' sake. */
  | { what: "held"; said: string | null }
  | { what: "dividing"; outcome: Outcome; printed: string }
  | { what: "entering"; outcome: Outcome }
  /** The round was saved since it was read. */
  | { what: "changed" }
  /** Windows does not let the round be written. */
  | { what: "locked"; said: string };

export interface LetterState {
  doing: Doing | null;
  division: Division | null;
  /** Whether what is done can be stopped. */
  canStop: boolean;
  canUndo: boolean;
  failed: Fault | null;
  /** The round its points went in, how many they were, and how many it had already. */
  entered: { round: number; added: number; kept: number } | null;
  /** Why the letter could not be kept the last time, or could not be removed where there is none here,
   * if that is so. */
  fault: string | null;
}

const NONE: LetterState = {
  ...{ doing: null, canStop: false, division: null, canUndo: false },
  ...{ failed: null, entered: null, fault: null },
};

/** The engine's own codes for a round that was not written. */
const CHANGED = -32003;
const LOCKED = -32004;
/** What stands for the name of a file where a copy of the paper's text has one. */
const FILE = "letter";

export class JournalLetter {
  readonly #engine: Pick<EngineClient, "text" | "run">;
  readonly #store: LetterStore;
  readonly #hearing: Hearing;
  readonly #safety: SafetyCopies;
  readonly #watchers = new Set<() => void>();
  #state = NONE;
  /** The project whose letter it is. */
  #root: string | null = null;
  /** Counts the projects the person went to, so that what was asked for one is not heard at another. */
  #visit = 0;
  /** The letter as the engine gave it, by which it holds the points to be all of it. */
  #text = "";
  /** What it was before each change. */
  #past: readonly Division[] = [];
  #job: RunningJob | null = null;
  #unfollow = () => {};

  constructor(engine: Pick<EngineClient, "text" | "run">, store: LetterStore, hearing: Hearing) {
    this.#engine = engine;
    this.#store = store;
    this.#hearing = hearing;
    this.#safety = safetyCopies({
      keep: ({ project, text }) => store.keep(project, text),
      drop: (project) => store.drop(project),
    });
  }

  get state(): LetterState {
    return this.#state;
  }

  readonly subscribe = (watcher: () => void): (() => void) => {
    this.#watchers.add(watcher);
    return () => this.#watchers.delete(watcher);
  };

  /** The person comes to the page of this project, where the letter is as they left it. */
  async enter(root: string): Promise<void> {
    const isHere = this.#root !== null && samePath(this.#root, root);
    if (isHere && this.#state.failed?.what !== "held") return;
    this.#visit += 1;
    this.#root = root;
    this.#unfollow();
    const copy = this.#copy(root);
    this.#unfollow = copy.subscribe(() => this.#become({ fault: copy.fault }));
    this.#past = [];
    this.#become({ ...NONE, doing: "held", fault: copy.fault });
    const visit = this.#visit;
    const change = await this.#held(root);
    if (visit === this.#visit) this.#become({ doing: null, ...change });
  }

  async #held(root: string): Promise<Partial<LetterState>> {
    try {
      // The last change of it can be on its way there.
      await this.#safety.now();
      const copy = this.#copy(root);
      // Where it could not, the disk still has the letter of before that, or one that was thrown away.
      const held = copy.fault === null ? await this.#store.held(root) : copy.unsaved;
      if (held === null) return {};
      const read = readKept(held);
      if (!read) return { failed: { what: "held", said: null } };
      this.#text = read.text;
      return { division: read.division };
    } catch (error) {
      return { failed: { what: "held", said: saidOf(error) } };
    }
  }

  /** Has the engine divide what was pasted. */
  async paste(text: string): Promise<void> {
    await this.#divide(async () => {
      const answer = await this.#engine.text("letter/divide", { text: text.toWellFormed() });
      return answer.kind === "given"
        ? { json: answer.value, outcome: done(answer.value), printed: "" }
        : { json: null, outcome: outcomeOf(answer), printed: "" };
    });
  }

  /** Has the engine divide the letter in a file: a Word document, a PDF or a text. */
  async open(file: string): Promise<void> {
    await this.#divide(async () => {
      let printed = "";
      const hear = (event: JobEvent) => {
        // The letter itself is on the other stream.
        if (event.kind === "output" && event.stream === "stderr") printed += event.text;
      };
      const values = { json: true, letter: file };
      this.#job = this.#engine.run({ command: "respond", values }, hear);
      this.#become({ canStop: true });
      const outcome = await this.#job.ended;
      this.#job = null;
      this.#become({ canStop: false });
      return { json: outcome.kind === "done" ? outcome.json : null, outcome, printed };
    });
  }

  stop(): void {
    this.#job?.stop();
  }

  async #divide(
    ask: () => Promise<{ json: unknown; outcome: Outcome; printed: string }>,
  ): Promise<void> {
    if (this.#root === null || this.#state.doing !== null) return;
    const visit = this.#visit;
    this.#become({ doing: "dividing", failed: null, entered: null });
    const { json, outcome, printed } = await ask();
    if (visit !== this.#visit) return;
    const division = readDivision(json);
    if (!division) {
      return this.#become({ doing: null, failed: { what: "dividing", outcome, printed } });
    }
    this.#text = whole(division);
    this.#past = [];
    this.#become({ doing: null });
    this.#hold(division);
  }

  /** The person has put something right. */
  change(division: Division): void {
    const before = this.#state.division;
    if (this.#state.doing !== null || before === null || division === before) return;
    this.#past = [...this.#past, before];
    this.#hold(division);
  }

  undo(): void {
    const before = this.#past.at(-1);
    if (this.#state.doing !== null || !before) return;
    this.#past = this.#past.slice(0, -1);
    this.#hold(before);
  }

  /** The letter is this now, here and on the disk. */
  #hold(division: Division): void {
    if (this.#root === null) return;
    this.#become({ division, canUndo: this.#past.length > 0, failed: null });
    this.#copy(this.#root).typed("", JSON.stringify({ text: this.#text, division }));
  }

  /** The person wants none of it. */
  discard(): void {
    if (this.#state.doing === null) this.#drop(null);
  }

  #drop(entered: LetterState["entered"]): void {
    const root = this.#root;
    if (root === null) return;
    this.#past = [];
    this.#become({ ...NONE, entered });
    const copy = this.#copy(root);
    copy.settled();
    // The copy tells only of a fault that is another than the last.
    void copy.now().then(() => {
      if (this.#root === root) this.#become({ fault: copy.fault });
    });
  }

  /** Has the engine put the points in this round, unless it was saved since it was read. */
  async put({ round, digest }: Pick<Round, "round" | "digest">): Promise<void> {
    const [folder, { doing, division }] = [this.#root, this.#state];
    if (folder === null || doing !== null || division === null || digest === null) return;
    const visit = this.#visit;
    this.#become({ doing: "entering", failed: null });
    const isSaved = this.#hearing.saving(folder);
    const params = { folder, digest, round, text: this.#text, divided: division };
    const answer = await this.#engine.text("letter/enter", params);
    // An engine that stopped can have written it all the same.
    if (answer.kind !== "refused") isSaved();
    if (visit !== this.#visit) {
      // They are in the round, and the letter of that project has no more use.
      if (answer.kind === "given") this.#copy(folder).settled();
      return;
    }
    this.#become({ doing: null });
    if (answer.kind === "given") this.#drop({ round, ...countsOf(answer.value) });
    else this.#become({ failed: whyNot(answer) });
    if (answer.kind !== "refused" || answer.code === CHANGED) this.#hearing.look();
  }

  /** What was said of the last letter is not said again to who comes back. */
  forget(): void {
    this.#become({ entered: null });
  }

  /** Keeps at once what is still to be kept, as the app closes. */
  keepNow(): Promise<void> {
    return this.#safety.now();
  }

  readonly #copy = (project: string) => this.#safety.of({ project, file: FILE });

  #become(change: Partial<LetterState>): void {
    this.#state = { ...this.#state, ...change };
    for (const watcher of this.#watchers) watcher();
  }
}

function readKept(held: string): { text: string; division: Division } | null {
  try {
    const kept: unknown = JSON.parse(held);
    if (!isObject(kept) || typeof kept.text !== "string") return null;
    const division = readDivision(kept.division);
    return division && { text: kept.text, division };
  } catch {
    return null;
  }
}

const done = (json: unknown): Outcome => ({ kind: "done", exit: 0, line: [], json });

const outcomeOf = (answer: Exclude<Answer, { kind: "given" }>): Outcome =>
  answer.kind === "lost" ? answer : { kind: "refused", said: answer.said };

function whyNot(answer: Exclude<Answer, { kind: "given" }>): Fault {
  if (answer.kind === "refused" && answer.code === CHANGED) return { what: "changed" };
  if (answer.kind === "refused" && answer.code === LOCKED) {
    return { what: "locked", said: answer.said };
  }
  return { what: "entering", outcome: outcomeOf(answer) };
}

/** How many points were added, and how many were there. */
function countsOf(value: unknown): { added: number; kept: number } {
  const { added, kept } = isObject(value) ? value : {};
  return { added: Number(added), kept: Number(kept) };
}
