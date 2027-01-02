// The reporting guidelines of each paper whose page was opened since the app began: what each asks, in its
// own words, and what the paper answers, as the engine says it, which follows the paper's files. The engine
// gets a guideline from its publisher, and writes an answer, on the person's own yes to what the page shows
// them, and on nothing else. Where the item, its answer or the paper is another by then, nothing is written.

import { fieldsOf } from "../commands/form.ts";
import { samePath } from "../commands/paths.ts";
import type { Capabilities } from "../engine/capabilities.ts";
import type { Outcome } from "../engine/client.ts";
import type { NotDone } from "../panel/models.ts";
import { type ForText, type NotGiven, PaperText, usableIn } from "../panel/paper-to-read.ts";
import {
  type Engine,
  type Followed,
  isUnanswered,
  OfPaperNow,
  type Read,
  type Reads,
  type Whose,
} from "../project/of-paper.ts";
import {
  type Checklist,
  type Checklists,
  checklistsOf,
  hasSaid,
  type Item,
  isDone,
  itemAt,
  leftOf,
  listAt,
  type Said,
} from "./told-checklist.ts";

const COMMAND = "checklist";
/** The arguments that the page gives by name. */
export const KNOWN = {
  ...({ guideline: "guideline", json: "json", item: "item", agreed: "agreed" } as const),
  ...({ quote: "quote", where: "where", reason: "not_applicable", back: "take_back" } as const),
} as const;
/** The two that get a guideline: its publisher's document, and the list of its items out of that. */
const [FETCH, BUILD] = ["fetch", "transcribe"] as const;

/** What the person answers to an item. */
export type Answer =
  /** These words of the paper do what it asks. They stand under this heading, where that is said. */
  | { kind: "quote"; quote: string; where: string | null }
  /** It does not apply, and why. */
  | { kind: "reason"; reason: string }
  /** The answer there is goes. */
  | { kind: "back" };

export interface Which {
  /** The guideline's name. */
  list: string;
  item: string;
}

/** What the person is asked to say yes to. */
export interface Asked extends Which {
  answer: Answer;
  /** Of the item and its answer, as the person sees them. */
  fingerprint: string;
}

/** What they typed for an item, which is in no file yet. */
export interface Typed extends Which {
  words: string;
  where: string;
  reason: string;
  /** Whether the engine did not take the words, so that the person is asked where they stand. */
  isPlaced: boolean;
}

/** How the last answer went. */
export type Last = Which &
  (
    | { how: "written"; kind: Answer["kind"] }
    /** What was shown is not how it is now, and nothing was written. */
    | { how: "changed"; of: "item" | "paper" }
    | { how: "paper-unread" }
    /** `not-known`: no answer came that can be read, and the item could not be read after it. */
    | ({ how: "not" | "not-known" } & NotDone)
  );

/** How the getting of a guideline went. */
export type Fetched = { list: string } & (
  | { how: "here" /** What the engine said against it all the same. */; doubt: string | null }
  | ({ how: "not-fetched" | "not-built" } & NotDone)
);

export interface ChecklistState extends Reads {
  /** The last the engine said. It stays on the page until it says another. */
  told: Checklists | null;
  /** Why it could not be read the last time, where it could not. */
  failed: NotDone | null;
  /** Whether what was told can be from before a change of the paper's files. It is read again then. */
  old: boolean;
  doing: "reading" | "fetching" | "building" | "writing" | "answered" | null;
  fetched: Fetched | null;
  /** The paper beside the items, for as long as they are on the screen. */
  paper: PaperText | NotGiven | "reading" | null;
  /** Counts what is shown of the paper, for who draws it. */
  shown: number;
  typed: readonly Typed[];
  asked: Asked | null;
  last: Last | null;
}

const AT_FIRST: ChecklistState = {
  ...{ told: null, failed: null, old: false, doing: null, waitsFor: null, fetched: null },
  ...{ paper: null, shown: 0, typed: [], asked: null, last: null },
};

const isOf =
  ({ list, item }: Which) =>
  (one: Which): boolean =>
    one.list === list && one.item === item;

const isGiven = ({ kind, ...rest }: Outcome): boolean =>
  kind === "done" && "exit" in rest && rest.exit === 0;

export class ChecklistsOf extends OfPaperNow<ChecklistState> {
  readonly #engine: Engine;
  readonly #given: ForText;
  /** Whether the paper is on the screen, and at which change of its files it was read. */
  #isOpen = false;
  #readAt = -1;
  #isReading = false;

  constructor(engine: Engine, root: string, given: ForText) {
    super(engine, root, AT_FIRST);
    this.#engine = engine;
    this.#given = given;
  }

  override enter(project: Followed): () => void {
    // How the last went is not said again to who comes back. What runs still says it.
    if (!this.state.doing) this.become({ last: null, fetched: null, asked: null });
    return super.enter(project);
  }

  /** The person is where the items are answered, with the paper beside them, until what this gives is
   * called. It is to be called after `enter`. */
  open(): () => void {
    this.#isOpen = true;
    this.showPaper();
    return () => {
      this.#isOpen = false;
      this.#puts(null);
      // What they said yes to is written all the same.
      if (this.state.doing !== "writing") this.become({ asked: null });
    };
  }

  /** Reads the paper, since the person came or asked. */
  showPaper(): void {
    this.#readAt = -1;
    void this.#readsPaper();
  }

  /** Reads it until it is that of the last change. */
  async #readsPaper(): Promise<void> {
    if (this.#isReading || this.#readAt === this.changes) return;
    this.#isReading = true;
    while (this.#isOpen && this.#readAt !== this.changes) {
      this.#readAt = this.changes;
      if (!(this.state.paper instanceof PaperText)) this.become({ paper: "reading" });
      const now = await PaperText.of(this.#given, this.root);
      const { asked, paper } = this.state;
      if (this.#takes(now) || !asked || !(paper instanceof PaperText)) continue;
      this.#isOther(asked, now);
    }
    this.#isReading = false;
    await this.#names();
  }

  /** The paper on the screen is this now. Gives whether it was that before. */
  #takes(now: PaperText | NotGiven): boolean {
    const isSame = isAs(this.state.paper, now);
    if (this.#isOpen && !isSame) this.#puts(now);
    return isSame;
  }

  #puts(paper: PaperText | NotGiven | null): void {
    const before = this.state.paper;
    this.become({ paper, shown: this.state.shown + 1 });
    if (before instanceof PaperText) before.end();
  }

  /** What the person was asked about another paper than this one is not asked any more. */
  #isOther(asked: Asked, now: PaperText | NotGiven): void {
    const how =
      now instanceof PaperText
        ? ({ how: "changed", of: "paper" } as const)
        : ({ how: "paper-unread" } as const);
    this.become({ asked: null, last: { ...whichOf(asked), ...how } });
  }

  /** Shows what the paper names as a reader sees it, as far as the engine can say it. */
  async #names(): Promise<void> {
    const { paper } = this.state;
    if (!(paper instanceof PaperText)) return;
    const usable = await usableIn(this.#engine, this.root);
    if (this.state.paper !== paper) return;
    paper.use(usable);
    this.become({ shown: this.state.shown + 1 });
  }

  /** What they typed for this item so far. */
  typedFor(which: Which): Typed {
    return (
      this.state.typed.find(isOf(which)) ?? {
        ...whichOf(which),
        ...{ words: "", where: "", reason: "", isPlaced: false },
      }
    );
  }

  type(which: Which, change: Partial<Omit<Typed, keyof Which>>): void {
    const { doing, asked } = this.state;
    if (doing !== "writing") this.become({ asked: null, last: null });
    // What is being written is what the engine was given. What is typed for another item is kept.
    else if (asked && isOf(asked)(which)) return;
    this.#keeps({ ...this.typedFor(which), ...change });
  }

  #keeps(one: Typed): void {
    this.become({ typed: [...this.#but(one), one] });
  }

  #but(which: Which): readonly Typed[] {
    const isIt = isOf(which);
    return this.state.typed.filter((one) => !isIt(one));
  }

  /** Puts an answer before the person, and writes nothing. */
  ask(which: Which, answer: Answer): void {
    const { told, doing, paper } = this.state;
    const now = itemAt(told, which.list, which.item);
    if (doing || !now || (answer.kind === "quote" && !(paper instanceof PaperText))) return;
    const asked = { ...whichOf(which), answer, fingerprint: now.fingerprint };
    this.become({ asked, last: null });
  }

  /** The person does not want it written. */
  notYet(): void {
    this.become({ asked: null });
  }

  /** The person goes to another item. */
  turns(): void {
    if (!this.state.doing) this.become({ asked: null, last: null });
  }

  /** Has it written. To be called on the person's own yes to what `ask` put before them, and by nothing
   * else. */
  readonly give = async (): Promise<void> => {
    const { asked, doing, paper } = this.state;
    if (!asked || doing) return;
    this.become({ doing: "writing" });
    // The engine holds it to the item and its answer. That the paper is as they saw it is found here.
    const now = await PaperText.of(this.#given, this.root);
    // By then the item can be known to be another.
    if (this.state.asked === asked) {
      if (!(paper instanceof PaperText) || isAs(paper, now)) await this.#writes(asked);
      else {
        this.#takes(now);
        this.#isOther(asked, now);
        void this.#names();
      }
    }
    this.become({ doing: null });
  };

  async #writes(asked: Asked): Promise<void> {
    const which = whichOf(asked);
    const { done, old } = await this.says("run", COMMAND, valuesOf(asked));
    const written = isGiven(done.outcome) ? checklistsOf(done.outcome) : null;
    if (written) {
      const isFirst = listAt(this.state.told, which.list)?.state === "not-started";
      this.become({ told: joined(this.state.told, written), failed: null, old, asked: null });
      // The file of the answers has a row for each item from the first on, and each item is another then.
      if (isFirst) {
        this.become({ doing: "answered" });
        this.shows((await this.read("run")).now, "run");
      }
      return this.#isWritten(asked);
    }
    this.become({ doing: "answered", asked: null });
    const { now } = await this.read("run");
    this.shows(now, "run");
    const item = now.told ? itemAt(now.told, which.list, which.item) : null;
    const canBe = isUnanswered(done.outcome) || isGiven(done.outcome);
    if (canBe && item && isSo(item, asked.answer)) return this.#isWritten(asked);
    if (item && item.fingerprint !== asked.fingerprint) {
      return this.become({ last: { ...which, how: "changed", of: "item" } });
    }
    this.become({ last: { ...which, how: canBe && !item ? "not-known" : "not", ...done } });
    if (asked.answer.kind === "quote") this.#keeps({ ...this.typedFor(which), isPlaced: true });
  }

  #isWritten(asked: Asked): void {
    const which = whichOf(asked);
    const left = without(this.typedFor(which), asked.answer);
    this.become({
      typed: [...this.#but(which), ...(left.words || left.reason ? [left] : [])],
      last: { ...which, how: "written", kind: asked.answer.kind },
    });
  }

  /** Has the engine get this guideline from its publisher, and the list of its items out of that. To be
   * called on the person's own yes, and by nothing else. */
  readonly fetch = async (list: string): Promise<void> => {
    if (this.state.doing) return;
    this.become({ doing: "fetching", fetched: null });
    const values = { [KNOWN.guideline]: list };
    let { done } = await this.says("run", FETCH, values, true);
    const isThere = isGiven(done.outcome);
    if (isThere) {
      this.become({ doing: "building" });
      ({ done } = await this.says("run", BUILD, values, true));
    }
    this.become({ doing: "answered" });
    this.shows((await this.read("run")).now, "run");
    const its = listAt(this.state.told, list);
    const how = isThere ? "not-built" : "not-fetched";
    const doubt = isGiven(done.outcome) ? null : done.said;
    const isIn = isThere && its !== null && its.state !== "not-retrieved";
    this.become({
      doing: null,
      fetched: isIn ? { list, how: "here", doubt } : { list, how, ...done },
    });
  };

  protected override shows(now: Partial<ChecklistState>, whose: Whose): void {
    super.shows(now, whose);
    const { asked, told } = this.state;
    if (now.told && asked) {
      const item = itemAt(told, asked.list, asked.item);
      if (item?.fingerprint !== asked.fingerprint) {
        this.become({ asked: null, last: { ...whichOf(asked), how: "changed", of: "item" } });
      }
    }
    if (this.#isOpen) void this.#readsPaper();
  }

  protected async read(whose: Whose): Promise<Read<ChecklistState>> {
    const { done, old } = await this.says(whose, COMMAND, { [KNOWN.json]: true });
    if (done.outcome.kind === "stopped") return { now: {}, gaveWay: true };
    const told = checklistsOf(done.outcome);
    return { now: told ? { told, failed: null, old } : { failed: done }, gaveWay: false };
  }
}

/** Whether these are the same paper, both of which could be read. */
const isAs = (one: ChecklistState["paper"], other: PaperText | NotGiven): boolean =>
  one instanceof PaperText && other instanceof PaperText && other.isAs(one);

const whichOf = ({ list, item }: Which): Which => ({ list, item });

/** What they typed, as the engine is given it. */
export const plain = (words: string): string => words.trim().toWellFormed();

/** What they typed for an item that this was not: what is in the other field, or was typed since. */
function without(typed: Typed, answer: Answer): Typed {
  if (answer.kind === "quote" && plain(typed.words) === answer.quote) {
    return { ...typed, words: "", where: "", isPlaced: false };
  }
  return answer.kind === "reason" && plain(typed.reason) === answer.reason
    ? { ...typed, reason: "" }
    : typed;
}

function valuesOf({ list, item, fingerprint, answer }: Asked): Record<string, unknown> {
  const at = { [KNOWN.json]: true, [KNOWN.guideline]: list, [KNOWN.item]: item };
  const values = { ...at, [KNOWN.agreed]: fingerprint };
  if (answer.kind === "back") return { ...values, [KNOWN.back]: true };
  if (answer.kind === "reason") return { ...values, [KNOWN.reason]: answer.reason };
  const where = answer.where === null ? {} : { [KNOWN.where]: answer.where };
  return { ...values, [KNOWN.quote]: answer.quote, ...where };
}

/** All there is, with the one item that was written as it is now. */
function joined(told: Checklists | null, { all: [list] }: Checklists): Checklists | null {
  if (!told || !list) return told;
  const isNow = (each: Item) => list.items.find(({ id }) => id === each.id) ?? each;
  const all = told.all.map((one) =>
    one.name === list.name ? { ...list, items: one.items.map(isNow) } : one,
  );
  return { ...told, all };
}

/** Whether this is what the paper answers now. */
function isSo(now: Said, answer: Answer): boolean {
  if (answer.kind === "back") return !hasSaid(now);
  const [has, is] =
    answer.kind === "quote" ? [now.quote, answer.quote] : [now.not_applicable, answer.reason];
  return has !== null && folded(has) === folded(is);
}

/** The engine writes lines of its own. */
const folded = (words: string): string => words.trim().split(/\s+/u).join(" ");

/** Where the line stands. */
export type Standing =
  /** `none`: the paper names no guideline. */
  | { kind: "reading" | "unknown" | "none" | "done" }
  /** The items that have no answer that the checks take, the guidelines whose items are not here, and those
   * that cannot be read. */
  | { kind: "left"; items: number; away: number; unread: number };

export function standingOf({ told, failed }: ChecklistState): Standing {
  if (failed) return { kind: "unknown" };
  // It is read for as long as somebody is there to see it.
  if (!told) return { kind: "reading" };
  if (told.all.length === 0) return { kind: "none" };
  if (told.all.every(isDone)) return { kind: "done" };
  const items = told.all.flatMap((one) => leftOf(one)).length;
  const those = (state: Checklist["state"]) => told.all.filter((one) => one.state === state).length;
  return { kind: "left", items, away: those("not-retrieved"), unread: those("unreadable") };
}

/** Whether the engine can say what each guideline asks, and write one answer. */
export function canAnswer({ commands }: Capabilities): boolean {
  const taken = (name: string) => {
    const command = commands.find((one) => one.name === name);
    return command ? fieldsOf(command).map((one) => one.name) : [];
  };
  const isTaken = (one: string) => taken(COMMAND).includes(one);
  return (
    Object.values(KNOWN).every(isTaken) &&
    [FETCH, BUILD].every((one) => taken(one).includes(KNOWN.guideline))
  );
}

export class ChecklistsOfPapers {
  readonly #engine: Engine;
  readonly #given: ForText;
  #all: readonly ChecklistsOf[] = [];

  constructor(engine: Engine, given: ForText) {
    this.#engine = engine;
    this.#given = given;
  }

  /** Those of the paper in this folder, the same as long as the app runs. */
  of(root: string): ChecklistsOf {
    const known = this.#all.find((one) => samePath(one.root, root));
    if (known) return known;
    const made = new ChecklistsOf(this.#engine, root, this.#given);
    this.#all = [...this.#all, made];
    return made;
  }
}
