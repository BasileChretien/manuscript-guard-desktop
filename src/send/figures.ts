// The figures of each paper whose page was opened since the app began: where the reading of each stands,
// as the engine says it, which follows the paper's files, and what a person sees in one as they look at it.
// That is kept on this computer until they say that they have finished. Then the engine files it whole, on
// that word of theirs and on nothing else.

import { fieldsOf } from "../commands/form.ts";
import { samePath } from "../commands/paths.ts";
import type { Capabilities } from "../engine/capabilities.ts";
import type { EngineClient } from "../engine/client.ts";
import { type Filed, type Filing, type Finished, finish } from "../engine/figure-reading.ts";
import type { Here, Kept } from "../panel/kept.ts";
import type { NotDone } from "../panel/models.ts";
import {
  type Engine,
  type Followed,
  OfPaperNow,
  type Read,
  type Reads,
  type Whose,
} from "../project/of-paper.ts";
import type { ProjectStore } from "../respond/kept-text.ts";
import { type Answer, type Begun, type Found, keptFigures, type Shown } from "./kept-figures.ts";
import {
  type Figure,
  type Figures,
  figuresOf,
  isDone,
  isLookedAt,
  type Question,
} from "./told-figures.ts";

const COMMAND = "review";
/** The arguments that the page gives by name. */
export const KNOWN = { figures: "figures", json: "json" } as const;

/** One that a person looks at. `again` is what changed since they began, so that they are asked again. */
export interface Looking extends Begun {
  again: "picture" | "words" | null;
}

/** What the engine said last of what a person saw: where it would be filed, or why it was not. */
export interface Last {
  /** The figure's file. */
  file: string;
  isLook: boolean;
  said: Filing;
}

export interface FiguresState extends Reads {
  /** The last the engine said. It stays on the page until it says another. */
  told: Figures | null;
  /** Why it could not be read the last time, where it could not. */
  failed: NotDone | null;
  /** Whether what was told can be from before a change of the paper's files. It is read again then. */
  old: boolean;
  doing: "reading" | "looking" | "filing" | null;
  begun: readonly Looking[];
  last: Last | null;
  /** The last that was filed, of this figure. */
  filed: (Filed & { figure: string }) | null;
}

/** What is missing before it can be filed: of the questions by their names, of the rest by their keys. */
export interface Missing {
  who: boolean;
  verdict: boolean;
  ok: readonly string[];
  note: readonly string[];
  severity: readonly number[];
  words: readonly number[];
}

export const answerTo = ({ answers }: Begun, id: string): Answer =>
  answers[id] ?? { ok: null, note: "" };

export function missingOf(one: Begun, questions: readonly Question[]): Missing {
  const of = (isMissing: (answer: Answer) => boolean) =>
    questions.map(({ id }) => id).filter((id) => isMissing(answerTo(one, id)));
  const keys = (isMissing: (found: Found) => boolean) =>
    one.found.filter(isMissing).map(({ key }) => key);
  return {
    who: one.who.trim() === "",
    verdict: one.verdict === null,
    ok: of(({ ok }) => ok === null),
    note: of(({ note }) => note.trim() === ""),
    severity: keys(({ severity }) => severity === null),
    words: keys(({ words }) => words.trim() === ""),
  };
}

export const isWhole = ({ who, verdict, ok, note, severity, words }: Missing): boolean =>
  !who && !verdict && [ok, note, severity, words].every((each) => each.length === 0);

export const figureAt = (told: Figures | null, file: string): Figure | null =>
  told?.figures.find((one) => one.file === file) ?? null;

const named = (told: Figures | null, file: string): readonly Figure[] =>
  told?.figures.filter((one) => one.file === file) ?? [];

/** Why its name does not lead to its picture: it is outside the paper's folder, or another has its name.
 * Nobody looks at one from the app then, and nothing is filed for it. */
export function hiddenBy(told: Figures, { file, outside }: Figure): "outside" | "same_name" | null {
  if (outside) return "outside";
  return named(told, file).length === 1 ? null : "same_name";
}

/** What is in the picture of this name in a project's folder (src-tauri/src/pictures.rs). */
export type ReadPicture = (project: string, file: string) => Promise<ArrayBuffer>;

interface Given {
  text: EngineClient["text"];
  picture: ReadPicture;
  /** What is begun, of each project. */
  store: ProjectStore;
}
type Taken = Omit<Given, "store"> & { kept: Kept<Begun> };

export class FiguresOf extends OfPaperNow<FiguresState> {
  readonly #text: EngineClient["text"];
  readonly #picture: ReadPicture;
  readonly #kept: Kept<Begun>;
  /** Who looked last. It is proposed for the next figure. */
  #who = "";

  constructor(engine: Engine, root: string, { text, picture, kept }: Taken) {
    super(engine, root, {
      ...{ told: null, failed: null, old: false, doing: null, waitsFor: null },
      ...{ begun: [], last: null, filed: null },
    });
    this.#text = text;
    this.#picture = picture;
    this.#kept = kept;
  }

  /** What is in this file of a figure, as it is now. */
  readonly picture = (file: string): Promise<ArrayBuffer> => this.#picture(this.root, file);

  override enter(project: Followed): () => void {
    // How the last one went is not said again to who comes back. One that is being filed still is.
    if (this.state.doing !== "filing") this.become({ last: null, filed: null });
    void this.#comesBack();
    return super.enter(project);
  }

  /** What was begun before the app was closed is there again. What was typed since stands before it. */
  async #comesBack(): Promise<void> {
    const kept = await this.#kept.read(this.root);
    const back = kept.filter(({ file }) => !this.#at(file)).map((one) => ({ ...one, again: null }));
    if (back.length === 0) return;
    this.#who ||= back.at(-1)?.who ?? "";
    this.#becomes([...this.state.begun, ...back]);
    this.#settles(this.state.told);
  }

  /** What is on this computer of what was begun, and is not as it is to be. */
  get onDisk(): Here {
    return this.#kept.seenFrom(this.root);
  }

  /** The person wants none of what could not be read. */
  discard(): void {
    this.#kept.discard(this.root);
  }

  /** Something about what is kept went wrong, or no longer does. */
  tell(): void {
    this.become({});
  }

  #at(file: string): Looking | null {
    return this.state.begun.find((one) => one.file === file) ?? null;
  }

  /** What the person has seen in this figure so far. */
  lookingAt(figure: Figure): Looking {
    return (
      this.#at(figure.file) ?? {
        ...{ file: figure.file, shown: shownOf(figure), who: this.#who },
        ...{ answers: {}, found: [], verdict: null, again: null },
      }
    );
  }

  /** The person says something of it. What the engine said before is not of what it is now. */
  type(
    figure: Figure,
    change: Partial<Pick<Begun, "who" | "answers" | "found" | "verdict">>,
  ): void {
    // What is being filed is what the engine is given.
    if (this.state.doing === "filing") return;
    const now = { ...this.lookingAt(figure), ...change };
    this.#who = now.who;
    this.become({ last: null, filed: null });
    this.#becomes([...this.#but(figure.file), now]);
  }

  /** The person throws all of it away. */
  drop(file: string): void {
    if (this.state.doing === "filing") return;
    this.become({ last: null });
    this.#becomes(this.#but(file));
  }

  #but(file: string): readonly Looking[] {
    return this.state.begun.filter((one) => one.file !== file);
  }

  /** It is now this, here and on this computer. */
  #becomes(begun: readonly Looking[]): void {
    this.become({ begun });
    this.#kept.keep(
      this.root,
      begun.filter(hasWords).map(({ again: _again, ...one }) => one),
    );
  }

  /** Asks where it would be filed, and files nothing. */
  readonly propose = async (file: string): Promise<void> => {
    const one = this.#at(file);
    const finished = this.#finished(one);
    if (!finished || this.state.doing) return;
    this.become({ doing: "looking", last: null });
    const said = await finish(this.#text, this.root, finished, true);
    this.become({ doing: null });
    // They can have typed on while the engine looked, or the figure can be another by now.
    if (this.#at(file) === one) this.become({ last: { file, isLook: true, said } });
    if (said.kind === "changed") this.again();
  };

  /** The person goes on looking, and files nothing now. */
  notYet(): void {
    this.become({ last: null });
  }

  /** Has it filed. To be called on the person's own yes to what `propose` said, and by nothing else. */
  readonly give = async (file: string): Promise<void> => {
    const { last, doing } = this.state;
    const finished = this.#finished(this.#at(file));
    if (!finished || doing || last?.file !== file || last.said.kind !== "given") return;
    this.become({ doing: "filing" });
    // The engine holds it to the picture alone. Another caption, and what somebody else filed meanwhile,
    // are found here: `shows` then says that what was shown has changed.
    const { now } = await this.read("run");
    this.shows(now, "run");
    if (!now.told) this.become({ last: { file, isLook: true, said: { kind: "unread" } } });
    if (this.state.last === last) await this.#files(file, finished);
    this.become({ doing: null });
  };

  async #files(file: string, finished: Finished): Promise<void> {
    const said = await finish(this.#text, this.root, finished, false);
    if (said.kind === "given") {
      this.become({ last: null, filed: { figure: file, ...said.value } });
      this.#becomes(this.#but(file));
    } else this.become({ last: { file, isLook: false, said } });
    this.shows((await this.read("run")).now, "run");
  }

  #finished(one: Looking | null): Finished | null {
    const { told } = this.state;
    const figure = one && figureAt(told, one.file);
    if (!told || !figure || hiddenBy(told, figure) !== null) return null;
    return finishedOf(one, told.questions);
  }

  protected override shows(now: Partial<FiguresState>, whose: Whose): void {
    const before = this.state.told;
    super.shows(now, whose);
    if (now.told) this.#settles(before);
  }

  /** What was begun, beside how the paper is now: what is filed after all is no longer begun, and of what
   * is another by now the person is asked again. */
  #settles(before: Figures | null): void {
    const { told, last, begun, doing, filed: theirs } = this.state;
    if (!told) return;
    const now = theirs && figureAt(told, theirs.figure);
    // What they filed is of an earlier picture by then.
    if (theirs && doing !== "filing" && !(now && isLookedAt(now))) this.become({ filed: null });
    const isFiled = (one: Looking) => isIn(figureAt(told, one.file)?.reading ?? null, one);
    const filed = begun.find((one) => one.file === last?.file && isFiled(one));
    if (filed) {
      const { review_file, earlier } = figureAt(told, filed.file) ?? {
        review_file: "",
        earlier: [],
      };
      const at = { file: review_file, earlier: earlier[0]?.file ?? null };
      this.become({ last: null, filed: { figure: filed.file, ...at } });
    } else if (last?.said.kind === "given" && !isSame(before, told, last.file)) {
      this.become({ last: { ...last, said: { kind: "changed" } } });
    }
    const left = begun
      .filter((one) => !isFiled(one))
      .map((one) => askedAgain(one, figureAt(told, one.file)));
    if (left.length !== begun.length || left.some((one, at) => one !== begun[at]))
      this.#becomes(left);
  }

  protected async read(whose: Whose): Promise<Read<FiguresState>> {
    const values = { [KNOWN.figures]: true, [KNOWN.json]: true };
    const { done, old } = await this.says(whose, COMMAND, values);
    if (done.outcome.kind === "stopped") return { now: {}, gaveWay: true };
    const told = figuresOf(done.outcome);
    return { now: told ? { told, failed: null, old } : { failed: done }, gaveWay: false };
  }
}

const shownOf = ({ content_sha256: digest, legend, alt }: Figure): Shown => ({
  ...{ digest, legend: legend?.text ?? null, alt },
});

/** What they wrote stays, and each question is open again. */
function askedAgain(one: Looking, figure: Figure | null): Looking {
  const shown = figure && shownOf(figure);
  if (!shown || JSON.stringify(shown) === JSON.stringify(one.shown)) return one;
  const answers = Object.entries(one.answers).map(([id, { note }]) => [id, { ok: null, note }]);
  const again = shown.digest !== one.shown.digest || one.again === "picture" ? "picture" : "words";
  return { ...one, shown, again, answers: Object.fromEntries(answers), verdict: null };
}

/** Whether all that the page shows of this figure is as it was. */
const isSame = (before: Figures | null, now: Figures, file: string): boolean =>
  JSON.stringify([before?.questions, named(before, file)]) ===
  JSON.stringify([now.questions, named(now, file)]);

/** Whether anything of it is the person's: who looks is asked again. */
export const hasWords = ({ answers, found, verdict }: Begun): boolean =>
  found.length > 0 ||
  verdict !== null ||
  Object.values(answers).some(({ ok, note }) => ok !== null || note.trim() !== "");

/** The whole reading, or `null` where something is missing. */
function finishedOf(one: Begun, questions: readonly Question[]): Finished | null {
  if (!isWhole(missingOf(one, questions)) || one.verdict === null) return null;
  const plain = (words: string) => words.trim().toWellFormed();
  return {
    ...{ figure: one.file, content_sha256: one.shown.digest, verdict: one.verdict },
    reader: plain(one.who),
    checks: questions.map(({ id }) => {
      const { ok, note } = answerTo(one, id);
      return { id, ok: ok === true, note: plain(note) };
    }),
    findings: one.found.map(({ severity, words, where }) => ({
      ...{ severity: severity ?? "info", message: plain(words) },
      ...(plain(where) && { where: plain(where) }),
    })),
  };
}

/** Whether this is that very reading, which the engine has filed. */
function isIn(filed: Figure["reading"], one: Begun): boolean {
  if (!filed || filed.content_sha256 !== one.shown.digest || filed.verdict !== one.verdict)
    return false;
  const isSaid = (words: string | null, those: string) => folded(words ?? "") === folded(those);
  return (
    isSaid(filed.by, one.who) &&
    filed.checks.every(({ id, ok, note }) => {
      const answer = answerTo(one, id);
      return answer.ok === ok && isSaid(note, answer.note);
    }) &&
    filed.raised.length === one.found.length &&
    one.found.every(({ severity, words, where }, at) => {
      const raised = filed.raised[at];
      return (
        raised?.severity === severity &&
        isSaid(raised.message, words) &&
        isSaid(raised.where, where)
      );
    })
  );
}

/** The engine writes lines of its own. */
const folded = (words: string): string => words.trim().split(/\s+/u).join(" ");

/** Where the line stands. */
export type Standing =
  { kind: "reading" | "unknown" | "none" } | { kind: "done" | "left"; count: number; left: number };

export function standingOf({ told, failed }: FiguresState): Standing {
  if (failed) return { kind: "unknown" };
  // It is read for as long as somebody is there to see it.
  if (!told) return { kind: "reading" };
  const count = told.figures.length;
  if (count === 0) return { kind: "none" };
  const left = told.figures.filter((one) => !isDone(one)).length;
  return { kind: left === 0 ? "done" : "left", count, left };
}

/** Whether the engine can say which figures there are and where each stands. One that can also files what
 * a person saw in one. */
export function canLook({ commands }: Capabilities): boolean {
  const command = commands.find(({ name }) => name === COMMAND);
  const taken = command ? fieldsOf(command).map(({ name }) => name) : [];
  return Object.values(KNOWN).every((one) => taken.includes(one));
}

export class FiguresOfPapers {
  readonly #engine: Engine;
  readonly #taken: Taken;
  #all: readonly FiguresOf[] = [];

  constructor(engine: Engine, { store, ...given }: Given) {
    this.#engine = engine;
    const kept = keptFigures(store, () => {
      for (const one of this.#all) one.tell();
    });
    this.#taken = { ...given, kept };
  }

  /** Those of the paper in this folder, the same as long as the app runs. */
  of(root: string): FiguresOf {
    const known = this.#all.find((one) => samePath(one.root, root));
    if (known) return known;
    const made = new FiguresOf(this.#engine, root, this.#taken);
    this.#all = [...this.#all, made];
    return made;
  }

  /** Has what is begun kept on this computer at once, as the app closes. */
  keepNow(): Promise<void> {
    return this.#taken.kept.now();
  }
}
