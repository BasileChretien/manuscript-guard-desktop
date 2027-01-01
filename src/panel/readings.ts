// A person reads the paper for the panel, as one of its reviewers: what they find is kept on this computer
// (kept-readings.ts) until they say that they have finished. Then the engine files it whole and seals it,
// on that word of theirs and on nothing else, and nobody can change it after.

import { samePath } from "../commands/paths.ts";
import type { EngineClient, RunningJob } from "../engine/client.ts";
import { type Filed, type Filing, type Finished, finish } from "../engine/finished.ts";
import type { Turns } from "../project/turns.ts";
import type { ProjectStore } from "../respond/kept-text.ts";
import { Store } from "../settings/store.ts";
import type { Edit } from "../write/open-text.ts";
import type { Here, Kept } from "./kept.ts";
import { type Begun, type Finding, keptReadings } from "./kept-readings.ts";
import { type About, type NotRead, PaperToRead, usableIn } from "./paper-to-read.ts";
import type { Raised, Told } from "./told.ts";
import type { Reviewer } from "./who.ts";

/** What a person's reading needs beside the engine's commands. */
export interface ForReading {
  text: EngineClient["text"];
  edit: Edit;
  store: ProjectStore;
}

/** Which reading it is: one of each reviewer in a round. */
export interface Which {
  folder: string;
  round: number;
  reviewer: string;
}

export interface Reading extends Begun {
  folder: string;
  /** Whether it was begun before the app was last closed. */
  isBack: boolean;
}

/** What is missing before it can be filed. The points are named by their keys. */
export interface Missing {
  who: boolean;
  verdict: boolean;
  severity: readonly number[];
  words: readonly number[];
}

export function missingOf({ who, verdict, found }: Begun): Missing {
  const keys = (isMissing: (one: Finding) => boolean) =>
    found.filter(isMissing).map(({ key }) => key);
  return {
    who: who.trim() === "",
    verdict: verdict === null,
    severity: keys((one) => one.severity === null),
    words: keys((one) => one.words.trim() === ""),
  };
}

const isWhole = ({ who, verdict, severity, words }: Missing): boolean =>
  !who && !verdict && severity.length === 0 && words.length === 0;

export interface ReadingsState {
  begun: readonly Reading[];
  /** The one on the screen. */
  at: Which | null;
  /** The paper it is of: `null` before it is asked for, and "reading" until it is there. */
  paper: PaperToRead | NotRead | "reading" | null;
  /** Counts what is shown of the paper, for who draws it. */
  shown: number;
  doing: "looking" | "filing" | null;
  /** What the engine said last of the reading as it is now: what would become of it, or why it was not
   * filed. */
  last: { of: Which; said: Filing; isLook: boolean } | null;
  /** The last that was filed, for the panel's page to say. */
  filed: (Which & Pick<Filed, "file">) | null;
}

export class Readings extends Store<ReadingsState> {
  readonly #engine: Pick<Turns, "run" | "own">;
  readonly #given: ForReading;
  readonly #hearing: Hearing;
  readonly #kept: Kept<Begun>;
  /** What the engine was asked for the paper on the screen. */
  #job: RunningJob | null = null;

  constructor(engine: Pick<Turns, "run" | "own">, given: ForReading, hearing: Hearing) {
    super({
      ...{ begun: [], at: null, paper: null, shown: 0 },
      ...{ doing: null, last: null, filed: null },
    });
    this.#engine = engine;
    this.#given = given;
    this.#hearing = hearing;
    this.#kept = keptReadings(given.store, () => this.become({}));
  }

  get busy(): boolean {
    return this.state.doing !== null || this.state.paper === "reading";
  }

  /** What was begun for this paper before the app was closed is there again. */
  async enter(folder: string): Promise<void> {
    const kept = await this.#kept.read(folder);
    const back = kept
      .map((one) => ({ ...one, folder, isBack: true }))
      // What was written since stands before what was kept. One with nothing in it was not begun.
      .filter((one) => !this.state.begun.some((has) => isOf(one)(has) && hasWords(has)));
    if (back.length === 0) return;
    const others = this.state.begun.filter((one) => !back.some((its) => isOf(its)(one)));
    this.become({ begun: [...others, ...back] });
    this.#keeps(folder);
  }

  /** What is on this computer of what was begun for this paper, and of the others what could not go yet. */
  onDisk(folder: string): Here {
    return this.#kept.seenFrom(folder);
  }

  /** The person wants none of what could not be read. */
  discard(folder: string): void {
    this.#kept.discard(folder);
  }

  keepNow(): Promise<void> {
    return this.#kept.now();
  }

  of(which: Which): Reading | null {
    return this.state.begun.find(isOf(which)) ?? null;
  }

  begunIn(folder: string): readonly Reading[] {
    return this.state.begun.filter((one) => samePath(one.folder, folder));
  }

  /** The person reads as this reviewer, and goes on where they began before. */
  async open(folder: string, round: number, reviewer: Reviewer, who: string): Promise<void> {
    if (this.#hearing.isHeld()) return;
    const { id, role, remit } = reviewer;
    const which = { folder, round, reviewer: id };
    const known = this.of(which);
    const begun = { ...which, role, remit, who, digest: null, found: [], verdict: null };
    // What the reviewer looks at can have been changed since.
    if (known) this.#becomes(which, { ...known, role, remit });
    else this.#becomes(which, { ...begun, summary: "", isBack: false });
    await this.goOn(which);
  }

  /** The person goes on with one that they began. */
  async goOn(which: Which): Promise<void> {
    if (this.#hearing.isHeld()) return;
    this.become({ at: which, last: null, filed: null });
    await this.show();
  }

  /** Shows the paper as it is now. */
  async show(): Promise<void> {
    const { at } = this.state;
    if (!at || this.#hearing.isHeld()) return;
    this.#ends();
    this.become({ paper: "reading", last: null });
    const run: Turns["run"] = (job, on) => {
      this.#job = this.#engine.run(job, on);
      return this.#job;
    };
    const paper = await PaperToRead.read({ run, ...this.#given }, at.folder);
    // They went back meanwhile, and can have come to another since.
    if (this.state.at !== at) return;
    this.#job = null;
    if (!(paper instanceof PaperToRead)) return this.become({ paper });
    const begun = this.of(at);
    if (begun?.digest === null) this.#becomes(at, { ...begun, digest: paper.digest });
    this.become({ paper });
    const usable = await usableIn(this.#engine, at.folder);
    if (this.state.paper !== paper) return;
    paper.use(usable);
    this.become({ shown: this.state.shown + 1 });
  }

  /** The page has said that it is filed. */
  seen(): void {
    if (this.state.filed) this.become({ filed: null });
  }

  /** Whether the paper on the screen is another than the one they began to read. */
  get isOther(): boolean {
    const { at, paper } = this.state;
    const digest = at && this.of(at)?.digest;
    return paper instanceof PaperToRead && digest !== null && digest !== paper.digest;
  }

  /** The person says that they have read what changed, and that this is the paper their reading is of. */
  accept(): void {
    const { at, paper } = this.state;
    if (paper instanceof PaperToRead) this.#change(at, () => ({ digest: paper.digest }));
  }

  /** The person goes back to the panel. What they typed stays. */
  leave(given: Partial<Pick<ReadingsState, "filed">> = {}): void {
    const { at } = this.state;
    const begun = at && this.of(at);
    this.#job?.stop();
    this.#job = null;
    this.#ends();
    this.become({ at: null, paper: null, last: null, ...given });
    // One with nothing in it was not begun.
    if (begun && !hasWords(begun)) this.#becomes(begun, null);
  }

  #ends(): void {
    const { paper } = this.state;
    if (paper instanceof PaperToRead) paper.end();
  }

  type(change: Partial<Pick<Begun, "who" | "verdict" | "summary">>): void {
    this.#change(this.state.at, () => change);
  }

  /** Adds a point about these words, or about none, and gives its key. */
  add(about: About | null): number {
    let key = 0;
    this.#change(this.state.at, ({ found }) => {
      key = 1 + Math.max(0, ...found.map((one) => one.key));
      return { found: [...found, { key, severity: null, words: "", about }] };
    });
    return key;
  }

  typeOf(key: number, change: Partial<Omit<Finding, "key">>): void {
    this.#change(this.state.at, ({ found }) => ({
      found: found.map((one) => (one.key === key ? { ...one, ...change } : one)),
    }));
  }

  takeOut(key: number): void {
    this.#change(this.state.at, ({ found }) => ({ found: found.filter((one) => one.key !== key) }));
  }

  /** The person throws all of it away. */
  drop(which: Which): void {
    if (this.state.doing !== null) return;
    this.#becomes(which, null);
    const { at } = this.state;
    if (at && isOf(which)(at)) this.leave();
  }

  /** What the engine said of it before is not of what it is now. */
  #change(at: Which | null, change: (one: Reading) => Partial<Begun>): void {
    const begun = at && this.of(at);
    // What is being filed is what the engine was given.
    if (!at || !begun || this.state.doing === "filing") return;
    this.become({ last: null });
    this.#becomes(at, { ...begun, ...change(begun) });
  }

  /** It is now this, here and on this computer. */
  #becomes(which: Which, begun: Reading | null): void {
    const isIt = isOf(which);
    const others = this.state.begun.filter((one) => !isIt(one));
    this.become({ begun: begun ? [...others, begun] : others });
    this.#keeps(which.folder);
  }

  #keeps(folder: string): void {
    const its = this.begunIn(folder).filter(hasWords);
    this.#kept.keep(
      folder,
      its.map(({ folder: _folder, isBack: _isBack, ...one }) => one),
    );
  }

  /** Asks what would become of it, and files nothing. */
  look(): Promise<void> {
    return this.#finishes(true);
  }

  /** The person goes on reading, and files nothing now. */
  notYet(): void {
    this.become({ last: null });
  }

  /** Has it filed and sealed. To be called on the person's own yes to what `look` said, and by nothing
   * else. */
  file(): Promise<void> {
    const { last } = this.state;
    return last?.said.kind === "given" ? this.#finishes(false) : Promise.resolve();
  }

  async #finishes(isLook: boolean): Promise<void> {
    const { at } = this.state;
    const begun = at && this.of(at);
    const finished = begun && finishedOf(begun);
    if (!at || !finished || this.isOther || this.#hearing.isHeld()) return;
    this.become({ doing: isLook ? "looking" : "filing", last: null });
    const said = await finish({ text: this.#given.text }, at.folder, finished, isLook);
    this.become({ doing: null });
    if (isLook || said.kind !== "given") {
      // They can have typed on while the engine looked.
      if (this.of(at) === begun) this.become({ last: { of: at, said, isLook } });
      return;
    }
    this.#becomes(at, null);
    const filed = { ...at, file: said.value.file };
    // The page of the panel, which comes then, says so.
    if (this.state.at === at) this.leave({ filed });
    else this.become({ filed });
    await this.#hearing.filed(at.folder);
  }

  /** The records of this folder were read again. One that was filed as the app was closed, or as the
   * engine stopped, is no longer begun. */
  heard(folder: string, told: Told): void {
    if (this.state.doing !== null) return;
    for (const one of this.begunIn(folder)) {
      const { at } = this.state;
      const isHere = at !== null && isOf(one)(at);
      if (!isHere && isIn(told, one)) this.#becomes(one, null);
    }
  }
}

interface Hearing {
  /** Whether the engine does something for the page. */
  isHeld: () => boolean;
  /** A reading is in the project. */
  filed: (folder: string) => Promise<void>;
}

const isOf =
  ({ folder, round, reviewer }: Which) =>
  (one: Which): boolean =>
    one.round === round && one.reviewer === reviewer && samePath(one.folder, folder);

/** Whether anything of it is the person's: who reads is asked again. */
const hasWords = ({ found, verdict, summary }: Begun): boolean =>
  found.length > 0 || verdict !== null || summary.trim() !== "";

/** The whole reading, or `null` where something is missing. */
function finishedOf(begun: Begun): Finished | null {
  const { round, reviewer, remit, digest, verdict, found } = begun;
  if (!isWhole(missingOf(begun)) || digest === null || verdict === null) return null;
  const summary = begun.summary.trim().toWellFormed();
  return {
    ...{ round, reviewer, remit, verdict, manuscript_sha256: digest },
    reader: begun.who.trim().toWellFormed(),
    ...(summary && { summary }),
    findings: found.map(({ severity, words, about }) => ({
      severity: severity ?? "comment",
      finding: words.trim().toWellFormed(),
      ...(about && { quote: about.quote }),
    })),
  };
}

/** Whether the paper has this very reading, as this reviewer in this round. */
function isIn(told: Told, { round, reviewer, who, found, verdict, summary }: Begun): boolean {
  const readings = told.rounds
    .filter((one) => one.round === round)
    .flatMap(({ reviewers }) => reviewers.filter((one) => one.id === reviewer))
    .flatMap((one) => one.readings);
  return readings.some(
    (one) =>
      one.who === who.trim() &&
      one.verdict === verdict &&
      isSame(one.summary, summary) &&
      one.raised.length === found.length &&
      one.raised.every((point, at) => isPoint(point, found[at])),
  );
}

const isPoint = ({ severity, finding, quote }: Raised, one: Finding | undefined): boolean =>
  one !== undefined &&
  severity === one.severity &&
  isSame(finding, one.words) &&
  isSame(quote, one.about?.quote ?? null);

/** The engine writes lines of its own. */
const isSame = (words: string | null, those: string | null): boolean =>
  folded(words ?? "") === folded(those ?? "");

const folded = (words: string): string => words.trim().split(/\s+/u).join(" ");
