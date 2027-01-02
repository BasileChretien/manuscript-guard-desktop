// The data and the code of each paper whose page was opened since the app began: what the one file to
// deposit would hold, as the engine says it, which follows the paper's files; what the authors say of it,
// which the engine writes in `paper.yaml` on the person's press; and the file, which is made on another.
// The app deposits nothing.

import type { Desk, Run } from "../commands/desk.ts";
import { fieldsOf } from "../commands/form.ts";
import { samePath } from "../commands/paths.ts";
import type { Capabilities, Command } from "../engine/capabilities.ts";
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
import { followed, type Since } from "../project/since.ts";
import { type Input, type Packaged, packagedOf } from "./packaged.ts";

export const PACKAGE = "package";
export const SET = "set";
/** The arguments that the page gives by name. */
export const KNOWN = { plan: "dry_run", json: "json" } as const;

/** What the authors say of it, each written by itself. */
export const SETTINGS = ["share", "request", "licence", "doi"] as const;
export type Setting = (typeof SETTINGS)[number];

/** Those the file is made from. The DOI comes once it is deposited. */
const IN_FILE: readonly Setting[] = ["share", "request", "licence"];

/** As the engine's `set` names it. */
export const keyOf = (setting: Setting): string => `package.${setting}`;

/** What was filled in and is not written yet. What the person left alone is not here: it is what the
 * project says, whatever that becomes. */
export interface Drafts {
  /** By the input's path. */
  share: Readonly<Record<string, boolean>>;
  /** By the place of the field. */
  licence: Readonly<Record<number, string>>;
  request: string | null;
  doi: string | null;
}
const NOTHING: Drafts = { share: {}, licence: {}, request: null, doi: null };

/** How the last press went, and for which of them. */
export type Last = { of: Setting } & (
  | { kind: "written" }
  /** The engine refused it. */
  | ({ kind: "not" } & NotDone)
  /** No answer came, so it can have been written. What the project says since tells. */
  | ({ kind: "no-answer" } & NotDone)
  /** What is there could not be read first, so nothing was asked. */
  | { kind: "unread" }
);

export interface DataCodeState extends Reads {
  /** The last the engine said of what the file would hold. It stays until it says another. */
  told: Packaged | null;
  /** Why it could not be read the last time, where it could not. */
  failed: NotDone | null;
  doing: "reading" | "writing" | "answered" | null;
  drafts: Drafts;
  last: Last | null;
  /** Whether what was just saved is waited for, before the file is made. */
  isWaiting: boolean;
  /** Whether the project has changed since the file was made. */
  since: Since;
}

/** Those of which a part is as the project has it, so that they are written from what it says now. */
const IN_PART: readonly Setting[] = ["share", "licence"];
/** Why the engine lets no list hold an input. */
const NEVER = ["restricted", "outside", "same-file"];

/** Whether it stands in the list though the engine lets none hold it: it goes from there once the person
 * writes their choice. */
export const isToGo = ({ isShared, isAskable, code }: Input): boolean =>
  isShared && !isAskable && NEVER.includes(code);

/** Whether an input is to go in, as the person chose or as the project has it. */
export const isChosen = ({ path, isShared }: Input, { share }: Drafts): boolean =>
  share[path] ?? isShared;

/** The fields of the licences: one at least, and what is typed in the place of what is there. */
export function licencesOf(told: Packaged, { licence }: Drafts): string[] {
  const places = [1, told.licence.length, ...Object.keys(licence).map((at) => Number(at) + 1)];
  return Array.from(
    { length: Math.max(...places) },
    (_, at) => licence[at] ?? told.licence[at] ?? "",
  );
}

/** What is given to the engine to write. */
function valuesOf(setting: Setting, told: Packaged, drafts: Drafts): string[] {
  switch (setting) {
    case "share":
      // It takes the place of the whole list, so what the person is not asked about stays in it.
      return told.inputs
        .filter((one) => (one.isAskable ? isChosen(one, drafts) : one.isShared && !isToGo(one)))
        .map(({ path }) => path);
    case "licence":
      return licencesOf(told, drafts)
        .map((one) => one.trim())
        .filter((one) => one !== "");
    default:
      // `paper.yaml` has it on one line.
      return [(drafts[setting] ?? told[setting] ?? "").replaceAll(/\s+/g, " ").trim()];
  }
}

/** What the project says of it, to tell one answer from another. */
const saysOf = (setting: Setting, told: Packaged | null): string =>
  JSON.stringify(
    told &&
      (setting === "share"
        ? told.inputs.filter((one) => one.isShared).map((one) => one.path)
        : told[setting]),
  );

/** Whether there is nothing in any of the fields. None of the three that have words can be taken out again:
 * the engine takes no empty one. */
export const isEmpty = (setting: Setting, told: Packaged, drafts: Drafts): boolean =>
  setting !== "share" && valuesOf(setting, told, drafts).every((one) => one === "");

/** Whether something is filled in that the project does not say. */
export const isTyped = (setting: Setting, told: Packaged, drafts: Drafts): boolean => {
  const [typed, there] = [drafts, NOTHING].map((one) => valuesOf(setting, told, one));
  return JSON.stringify(typed) !== JSON.stringify(there);
};

/** Whether something is filled in that the file would not hold: it is made from what is written. */
export const isUnwritten = (told: Packaged, drafts: Drafts): boolean =>
  IN_FILE.some((one) => isTyped(one, told, drafts));

/** How long the folder is waited for, in milliseconds. It is still for two seconds before it says that it
 * is. */
const HEARD_IN = 10_000;

export class DataCodeOf extends OfPaper<DataCodeState> {
  #project: Followed | null = null;
  /** How often the folder had changed as what `told` says began to be read. */
  #readAt: number | null = null;
  /** What was written, until the engine has said what the project says since. */
  #written: { of: Setting; draft: Drafts[Setting] } | null = null;
  /** Follows the project no longer for the file that was made of it. */
  #leaves = () => {};

  constructor(engine: Engine, root: string) {
    super(engine, root, {
      ...{ told: null, failed: null, doing: null, waitsFor: null, last: null, drafts: NOTHING },
      ...{ isWaiting: false, since: "unsure" },
    });
  }

  override enter(project: Followed): () => void {
    this.#project = project;
    this.#readAt = null;
    // How something went is not said again to who comes back.
    this.become({ last: null });
    return super.enter(project);
  }

  /** It is read as the app's own. The engine takes as long over it as over a check, and what the person
   * presses in another line meanwhile goes first. */
  protected override comes(): void {
    this.again();
  }

  /** What the person fills in. */
  readonly fill = <One extends Setting>(setting: One, draft: Drafts[One]): void => {
    this.become({ drafts: { ...this.state.drafts, [setting]: draft } });
  };

  /** Has the engine write one of them. To be called on the person's own press, and by nothing else. */
  readonly write = async (setting: Setting): Promise<void> => {
    if (this.state.doing || !this.state.told) return;
    this.become({ doing: "writing", last: null });
    if (IN_PART.includes(setting) && this.#isBehind()) {
      this.become(this.#with((await this.read("run")).now));
    }
    const { told, failed, drafts } = this.state;
    if (!told || (failed && IN_PART.includes(setting))) {
      return this.become({ doing: null, last: { of: setting, kind: "unread" } });
    }
    const values = { key: keyOf(setting), value: valuesOf(setting, told, drafts) };
    const done = await this.runs("run", SET, values);
    const isWritten = done.outcome.kind === "done" && done.outcome.exit === 0;
    if (isWritten) this.#written = { of: setting, draft: drafts[setting] };
    this.become({ doing: "answered" });
    const now = this.#with((await this.read("run")).now);
    this.become({ ...now, doing: null, last: { of: setting, ...wentHow(done, isWritten) } });
  };

  /** Has the file made. To be called on the person's own press, once what they typed is saved: `saved` is
   * how often the folder had changed before that, or `null` where there was nothing to save. */
  readonly make = async (
    desk: Pick<Desk, "run">,
    command: Command,
    saved: number | null,
  ): Promise<void> => {
    const project = this.#project;
    if (this.state.doing || this.state.isWaiting || !project) return;
    // What changed before the file is made would be taken for a change after it.
    this.become({ isWaiting: true });
    await isStill(project, saved);
    this.become({ isWaiting: false });
    // It is followed off the page too.
    this.#leaves();
    this.#leaves = followed(project, (since) => this.become({ since }));
    await desk.run(command, { folder: this.root, values: {}, more: { [KNOWN.json]: true } });
  };

  /** How often the folder has changed, or `null` while it does. */
  #changes(): number | null {
    const now = this.#project?.state;
    return now && !now.changing ? now.changes : null;
  }

  /** Whether the project can say something else by now than the engine said of it. Of one that is not
   * watched, nobody says that it changed. */
  #isBehind(): boolean {
    const isWatched = this.#project?.state.unwatched === null;
    return !isWatched || this.#readAt === null || this.#changes() !== this.#readAt;
  }

  protected override shows(now: Partial<DataCodeState>, whose: Whose): void {
    const { last, told, failed } = this.state;
    const isOther =
      last?.kind === "written" &&
      failed === null &&
      now.told &&
      saysOf(last.of, now.told) !== saysOf(last.of, told);
    super.shows({ ...this.#with(now), last: whose === "run" || isOther ? null : last }, whose);
  }

  /** What was written is no longer only filled in, once the engine has said what the project says. What was
   * typed since the press stays. */
  #with(now: Partial<DataCodeState>): Partial<DataCodeState> {
    const written = this.#written;
    if (!now.told || !written) return now;
    this.#written = null;
    const { drafts } = this.state;
    return { ...now, drafts: { ...drafts, ...without(written.of, drafts, written.draft) } };
  }

  protected async read(whose: Whose): Promise<Read<DataCodeState>> {
    const at = this.#changes();
    const done = await this.runs(whose, PACKAGE, { [KNOWN.json]: true, [KNOWN.plan]: true });
    if (done.outcome.kind === "stopped" && whose === "own") return { now: {}, gaveWay: true };
    const told = packagedOf(done.outcome);
    this.#readAt = told && at;
    return { now: told ? { told, failed: null } : { failed: done }, gaveWay: false };
  }
}

function wentHow(done: NotDone, isWritten: boolean) {
  if (isWritten) return { kind: "written" } as const;
  return { kind: isUnanswered(done.outcome) ? "no-answer" : "not", ...done } as const;
}

/** One of the drafts, without what was written of it. */
function without(of: Setting, drafts: Drafts, written: Drafts[Setting]): Partial<Drafts> {
  const now = drafts[of];
  if (typeof now !== "object" || now === null || typeof written !== "object" || written === null) {
    return now === written ? { [of]: NOTHING[of] } : {};
  }
  const was = new Map(Object.entries(written));
  return {
    [of]: Object.fromEntries(Object.entries(now).filter(([at, one]) => was.get(at) !== one)),
  };
}

/** Ends once the files are still, and once the folder has said that it changed where something was `saved` in
 * it, which it does a moment after. It does not where it is not watched. */
function isStill(project: Followed, saved: number | null): Promise<void> {
  const { promise, resolve } = Promise.withResolvers<void>();
  const look = () => {
    const { changes, changing, unwatched } = project.state;
    if (unwatched !== null || (changes !== saved && !changing)) resolve();
  };
  const leave = project.subscribe(look);
  const late = setTimeout(resolve, HEARD_IN);
  look();
  return promise.finally(() => {
    leave();
    clearTimeout(late);
  });
}

/** How a run that was to make the file went. `held` is one that was made and is not to be deposited. */
export type Went = "made" | "held" | "not" | "unread";

export function wentWith(run: Run): { went: Went; told: Packaged | null } | null {
  if (run.kind !== "ended" || run.outcome.kind !== "done") return null;
  const told = packagedOf(run.outcome);
  if (!told) return { went: "unread", told };
  if (!told.isWritten) return { went: "not", told };
  return { went: told.isOk && told.isChecked ? "made" : "held", told };
}

/** Where the line stands. That the file was deposited is not known to the app, and no standing says so. */
export type Standing =
  | { kind: "reading" | "unknown" | "stopped" | "ready" }
  /** So many things keep it from being made. */
  | { kind: "left"; count: number }
  | { kind: "making" | "made" | "old" | "unsure" | "held" | "unread" }
  /** It was begun and did not come to its end. */
  | { kind: "part" };

const MADE = { same: "made", changed: "old", unsure: "unsure" } as const;

export function standingOf({ told, failed, since }: DataCodeState, run: Run | null): Standing {
  if (run?.kind === "running") return { kind: "making" };
  const went = run && wentWith(run)?.went;
  if (went === "made") return { kind: MADE[since] };
  if (went === "held" || went === "unread") return { kind: went };
  if (run?.kind === "ended" && isUnanswered(run.outcome) && !isUnbegun(run))
    return { kind: "part" };
  if (failed) return { kind: "unknown" };
  // It is read for as long as somebody is there to see it.
  if (!told) return { kind: "reading" };
  if (told.isOk) return { kind: "ready" };
  return told.stops.length > 0 ? { kind: "left", count: told.stops.length } : { kind: "stopped" };
}

const isUnbegun = ({ outcome }: Extract<Run, { kind: "ended" }>): boolean =>
  outcome.kind === "stopped" && outcome.isUnbegun === true;

/** The engine's two commands for it, or `null` where it cannot say what the file would hold or write what
 * the authors say. */
export function commandsFor({ commands }: Capabilities): { make: Command; set: Command } | null {
  const make = commands.find(({ name }) => name === PACKAGE);
  const set = commands.find(({ name }) => name === SET);
  if (!make || !set) return null;
  const taken = fieldsOf(make).map(({ name }) => name);
  const keys = set.arguments.properties.key?.enum ?? [];
  const isWhole =
    Object.values(KNOWN).every((one) => taken.includes(one)) &&
    SETTINGS.every((one) => keys.includes(keyOf(one)));
  return isWhole ? { make, set } : null;
}

export class DataAndCode {
  readonly #engine: Engine;
  #all: readonly DataCodeOf[] = [];

  constructor(engine: Engine) {
    this.#engine = engine;
  }

  /** That of the paper in this folder, the same as long as the app runs. */
  of(root: string): DataCodeOf {
    const known = this.#all.find((one) => samePath(one.root, root));
    if (known) return known;
    const made = new DataCodeOf(this.#engine, root);
    this.#all = [...this.#all, made];
    return made;
  }
}
