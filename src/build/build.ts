// The paper built from its project: a Word file, or a PDF of one written in LaTeX. What it made,
// whether that can be sent and why not is what the engine's `build --json` says (`told.ts`).

import type { Desk, Run } from "../commands/desk.ts";
import { askedOf } from "../commands/effects.ts";
import type { Command } from "../engine/capabilities.ts";
import type { Project } from "../project/project.ts";
import { readTold, type Told } from "./told.ts";

/** The arguments of the engine's `build` this screen knows by name. */
export const KNOWN = {
  ...{ json: "json", offline: "offline", unchecked: "skip_checks" },
  ...{ marked: "marked_up", inColour: "highlight" },
} as const;
/** The one that is a file. */
export const SINCE = "since";

/** The steps of a build the app has words for. */
export const STEPS = ["check", "write", "supplement", "look-over"] as const;

/** A copy of the paper that shows what changed since it was sent. */
export interface Marked {
  /** The Word file that was sent, or `null` where the last round of review keeps it. */
  since: string | null;
  /** Whether the changes are shown in colour, and not as Word's tracked changes. */
  inColour: boolean;
}

export interface Wanted {
  /** Whether the citations stay linked to Zotero, or are plain text. */
  live: boolean;
  /** Whether it is built though checks fail. The engine then puts that in its name. */
  unchecked: boolean;
  /** The copy that is made beside it, if any. */
  marked?: Marked;
}

/** What the shell does with a file that was built (src-tauri/src/documents.rs). */
export interface Documents {
  /** Opens it in the program Windows opens such a file with. */
  open: (path: string) => Promise<void>;
  /** Shows it in its folder. */
  show: (path: string) => Promise<void>;
}

const givenFor = ({ live, unchecked, marked }: Wanted) => ({
  [KNOWN.json]: true,
  ...(!live && { [KNOWN.offline]: true }),
  ...(unchecked && { [KNOWN.unchecked]: true }),
  ...(marked && { [KNOWN.marked]: true }),
  ...(marked?.inColour && { [KNOWN.inColour]: true }),
  ...(marked && marked.since !== null && { [SINCE]: marked.since }),
});

/** The copy that a build was asked for, by what it was given. */
function markedIn({ [SINCE]: since, ...more }: Run["more"]): Pick<Wanted, "marked"> {
  if (!(KNOWN.marked in more)) return {};
  return {
    marked: { since: typeof since === "string" ? since : null, inColour: KNOWN.inColour in more },
  };
}

/** What the engine says that such a build may do on the web. */
export const onTheWeb = (command: Command, wanted: Wanted): string[] =>
  askedOf(command, givenFor(wanted))?.effects.map(({ says }) => says) ?? [];

/** What the engine said of a build that ran to its end, or `null` where the app cannot read it, with
 * what its checks found. */
export function toldOf(run: Run): Told | null {
  if (run.kind !== "ended" || run.outcome.kind !== "done") return null;
  const told = readTold(run.outcome.json);
  return told?.isChecked && !run.report ? null : told;
}

export type Went = "sendable" | "held" | "not" | "unread";

/** How a build went that ran to its end. */
export function wentHow(run: Run): Went | null {
  if (run.kind !== "ended" || run.outcome.kind !== "done") return null;
  const told = toldOf(run);
  if (!told) return "unread";
  if (told.sendable) return "sendable";
  return told.built.some((one) => one.kind === "manuscript") ? "held" : "not";
}

/** Whether a build came to where it writes. The engine says each step, and checks the project first. */
export const hasWritten = ({ step, printed }: Run): boolean =>
  step === null ? printed !== "" : step.step !== "check";

/** Whether a build ended before its end, when it may have replaced a document already. The engine then
 * says nothing of what it made. */
export const isUnfinished = (run: Run): boolean =>
  run.kind === "ended" && run.outcome.kind !== "done" && hasWritten(run);

/** The run as the page shows it. Of what the engine says and the app cannot read whole it shows no
 * part: what was printed then says how the build went. */
export const asShown = (run: Run): Run =>
  run.kind === "ended" && run.outcome.kind === "done" && !toldOf(run)
    ? { ...run, report: null, outcome: { ...run.outcome, json: null } }
    : run;

/** Whether something stands against the paper that no finding says, such as an error of LaTeX. */
export const isApart = (run: Run): boolean =>
  toldOf(run)?.sendable === false &&
  !(run.kind === "ended" && run.report?.findings.some((one) => one.severity === "fail"));

export interface Way {
  /** A draft though checks fail, or the citations as plain text. */
  how: "draft" | "plain";
  /** What it is good for, in the engine's words. */
  says: string;
  wanted: Wanted;
}

/** What can be built where the engine stopped, by what it says would work, in all else as it was asked
 * for then. */
export function insteadOf(run: Run): Way[] {
  const was = {
    ...{ live: !(KNOWN.offline in run.more), unchecked: KNOWN.unchecked in run.more },
    ...markedIn(run.more),
  };
  return (toldOf(run)?.instead ?? []).flatMap(({ says, values }): Way[] => {
    if (Object.keys(values).length !== 1) return [];
    if (values[KNOWN.unchecked] === true)
      return [{ how: "draft", says, wanted: { ...was, unchecked: true } }];
    if (values[KNOWN.offline] === true)
      return [{ how: "plain", says, wanted: { ...was, live: false } }];
    return [];
  });
}

export class Builds {
  readonly desk: Desk;
  readonly documents: Documents;
  readonly #project: Pick<Project, "built">;

  constructor(desk: Desk, documents: Documents, project: Pick<Project, "built">) {
    this.desk = desk;
    this.documents = documents;
    this.#project = project;
  }

  async start(command: Command, folder: string, wanted: Wanted): Promise<void> {
    await this.desk.run(command, { folder, values: {}, more: givenFor(wanted) });
    const { run } = this.desk.of(command);
    if (run && hasWritten(run)) this.#project.built(folder);
  }
}
