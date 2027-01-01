// The letter of a journal, on its way into a round of review. The person pastes it or opens a file, the
// engine divides it, and the person puts that right (`division.ts`). It is kept on this computer until
// its points are in the round (`kept-letter.ts`), and is in no log and no message.

import { samePath } from "../commands/paths.ts";
import type { Answer, EngineClient, JobEvent, Outcome, RunningJob } from "../engine/client.ts";
import { isObject } from "../findings/findings.ts";
import { saidOf } from "../shell/audit-files.ts";
import { type Division, readDivision, whole } from "./division.ts";
import { KeptLetters, type LetterStore, type Stays } from "./kept-letter.ts";
import type { Round } from "./told.ts";

/** What is kept of it: the letter as it came, and as it is divided now. */
interface Letter {
  text: string;
  division: Division;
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
  /** One is kept and could not be read, and no other has taken its place. `said` is `null` where it is not
   * for Windows' sake. */
  unread: { said: string | null } | null;
  /** The round its points went in, how many they were, and how many it had already. */
  entered: { round: number; added: number; kept: number } | null;
  /** Why the letter could not be kept the last time, where it could not. */
  notKept: string | null;
  /** Why the one that was here before it is still on this computer, where it is. */
  notGone: string | null;
  /** Why what was kept before the app began is, where it may be of a letter that is over. */
  earlier: string | null;
  /** What is of the other projects. */
  elsewhere: readonly Stays[];
}

const NONE: LetterState = {
  ...{ doing: null, canStop: false, division: null, canUndo: false },
  ...{ failed: null, unread: null, entered: null },
  ...{ notKept: null, notGone: null, earlier: null, elsewhere: [] },
};

/** The engine's own codes for a round that was not written. */
const CHANGED = -32003;
const LOCKED = -32004;

export class JournalLetter {
  readonly #engine: Pick<EngineClient, "text" | "run">;
  readonly #hearing: Hearing;
  readonly #kept: KeptLetters;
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
  /** The projects whose points are on their way in the round at this moment. */
  #entering: readonly string[] = [];

  constructor(engine: Pick<EngineClient, "text" | "run">, store: LetterStore, hearing: Hearing) {
    this.#engine = engine;
    this.#hearing = hearing;
    this.#kept = new KeptLetters(store, () => this.#become(this.#onDisk()));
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
    // One that could not be read is tried again, unless another is on its way to take its place.
    const isToRead = this.#state.unread !== null && this.#state.doing === null;
    if (this.#isAt(root) && !isToRead) return;
    this.#visit += 1;
    this.#root = root;
    // Nobody would hear what comes of a file that is still being read for the last one.
    this.#job?.stop();
    this.#job = null;
    this.#past = [];
    this.#become({ ...NONE, doing: "held", ...this.#onDisk() });
    const visit = this.#visit;
    // That of the project they left does not wait for its time.
    void this.#kept.now();
    const { letter, unread } = await this.#held(root);
    // It can be read more slowly than that of the project they went to since.
    if (visit !== this.#visit) return;
    if (letter) this.#text = letter.text;
    const isEntering = this.#entering.some((one) => samePath(one, root));
    const division = letter?.division ?? null;
    // Why its points were not put in the round can have been heard meanwhile, and stays.
    this.#become({ doing: isEntering ? "entering" : null, division, unread });
  }

  async #held(root: string): Promise<{ letter: Letter | null } & Pick<LetterState, "unread">> {
    try {
      const held = await this.#kept.of(root).read();
      const letter = held === null ? null : readKept(held);
      const isUnread = held !== null && letter === null;
      return { letter, unread: isUnread ? { said: null } : null };
    } catch (error) {
      return { letter: null, unread: { said: saidOf(error) } };
    }
  }

  readonly #isAt = (root: string): boolean => this.#root !== null && samePath(this.#root, root);

  /** What of the letters could not be kept, and what could not go. */
  #onDisk(): Pick<LetterState, "notKept" | "notGone" | "earlier" | "elsewhere"> {
    const its = this.#root === null ? null : this.#kept.of(this.#root);
    return {
      notKept: its?.notKept ?? null,
      notGone: its?.notGone ?? null,
      earlier: its?.earlier ?? null,
      elsewhere: this.#kept.stays.filter(({ project }) => !this.#isAt(project)),
    };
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
      const job = this.#engine.run({ command: "respond", values }, hear);
      this.#job = job;
      this.#become({ canStop: true });
      const outcome = await job.ended;
      // They can be at another project by then, where another file is being read.
      if (this.#job === job) {
        this.#job = null;
        this.#become({ canStop: false });
      }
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
    this.#become({ division, canUndo: this.#past.length > 0, failed: null, unread: null });
    this.#kept.of(this.#root).keep(JSON.stringify({ text: this.#text, division }));
  }

  /** The person wants none of it. */
  discard(): void {
    if (this.#state.doing === null) this.#drop(null);
  }

  #drop(entered: LetterState["entered"]): void {
    if (this.#root === null) return;
    // Who has just come back can still be waiting for it to be read.
    this.#visit += 1;
    this.#past = [];
    this.#kept.of(this.#root).drop();
    this.#become({ ...NONE, entered, ...this.#onDisk() });
  }

  /** Has the engine put the points in this round, unless it was saved since it was read. */
  async put({ round, digest }: Pick<Round, "round" | "digest">): Promise<void> {
    const [folder, { doing, division }] = [this.#root, this.#state];
    if (folder === null || doing !== null || division === null || digest === null) return;
    this.#become({ doing: "entering", failed: null });
    this.#entering = [...this.#entering, folder];
    const isSaved = this.#hearing.saving(folder);
    const params = { folder, digest, round, text: this.#text, divided: division };
    const answer = await this.#engine.text("letter/enter", params);
    this.#entering = this.#entering.filter((one) => one !== folder);
    // An engine that stopped can have written it all the same.
    if (answer.kind !== "refused") isSaved();
    if (!this.#isAt(folder)) {
      // They are in the round, and the letter of that project has no more use.
      if (answer.kind === "given") this.#kept.of(folder).drop();
      return;
    }
    if (answer.kind === "given") this.#drop({ round, ...countsOf(answer.value) });
    else {
      // Who has just come back can still be waiting for the letter to be read.
      const { doing: now } = this.#state;
      this.#become({ doing: now === "entering" ? null : now, failed: whyNot(answer) });
    }
    if (answer.kind !== "refused" || answer.code === CHANGED) this.#hearing.look();
  }

  /** What was said of the last letter is not said again to who comes back. */
  forget(): void {
    this.#become({ entered: null });
  }

  /** Keeps at once what is still to be kept, as the app closes. */
  keepNow(): Promise<void> {
    return this.#kept.now();
  }

  #become(change: Partial<LetterState>): void {
    this.#state = { ...this.#state, ...change };
    for (const watcher of this.#watchers) watcher();
  }
}

function readKept(held: string): Letter | null {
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
