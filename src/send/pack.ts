// The pack that a journal receives, made from the project by the engine's `submit`, and where the page's
// line on it stands. What is in it and why there is none is what `submit --json` says (`told.ts`). That
// it is of an earlier version of the paper is what the engine's checks find, whoever made it.

import { hasWritten } from "../build/build.ts";
import type { Desk, Run } from "../commands/desk.ts";
import { folderOf } from "../commands/paths.ts";
import type { Command } from "../engine/capabilities.ts";
import type { Finding, Report } from "../findings/findings.ts";
import type { Project, ProjectState } from "../project/project.ts";
import { type Pack, readPacked, type Told } from "./told.ts";

/** The arguments of the engine's `submit` this page knows by name. */
export const KNOWN = { json: "json", offline: "offline" } as const;

/** What a check finds where the pack in the folder is not of the paper as it is now. */
export const STALE = "pack-stale";

/** The steps of it that a build has not. The words for the others are the build's. */
export const STEPS = ["check", "marked-up", "pack"] as const;

export const givenFor = (live: boolean): Record<string, unknown> => ({
  [KNOWN.json]: true,
  ...(!live && { [KNOWN.offline]: true }),
});

/** Has it made. The page offers none that is made without its checks: it is not one to send. */
export async function make(
  desk: Pick<Desk, "run" | "of">,
  project: Pick<Project, "built">,
  command: Command,
  folder: string,
  live: boolean,
): Promise<void> {
  await desk.run(command, { folder, values: {}, more: givenFor(live) });
  const { run } = desk.of(command);
  if (run && hasWritten(run)) project.built(folder);
}

/** What the engine said of a run that came to its end, or `null` where the app cannot read it, with
 * what its checks found. */
export function toldOf(run: Run): Told | null {
  if (run.kind !== "ended" || run.outcome.kind !== "done") return null;
  const told = readPacked(run.outcome.json);
  return told?.isChecked && !run.report ? null : told;
}

/** `held` is one that was made and is not to be sent. */
export type Went = "made" | "held" | "not" | "unread";

export function wentHow(run: Run): Went | null {
  if (run.kind !== "ended" || run.outcome.kind !== "done") return null;
  const told = toldOf(run);
  if (!told) return "unread";
  if (!told.pack) return "not";
  return told.pack.isChecked && told.isOk && told.error === null ? "made" : "held";
}

/** The run as the page shows it. Of what the engine says and the app cannot read whole it shows no
 * part: what was printed then says how it went. */
export const asShown = (run: Run): Run =>
  wentHow(run) === "unread" && run.kind === "ended" && run.outcome.kind === "done"
    ? { ...run, report: null, outcome: { ...run.outcome, json: null } }
    : run;

/** Whether it stopped for a reason that no finding says, such as a program that is not there. */
export const isApart = (run: Run): boolean =>
  typeof toldOf(run)?.error === "string" &&
  !(run.kind === "ended" && run.report?.findings.some((one) => one.severity === "fail"));

/** Where the engine says that it would work with the citations as plain text, how it says it. */
export const insteadOf = (run: Run): string[] =>
  (toldOf(run)?.instead ?? [])
    .filter(({ values }) => Object.keys(values).length === 1 && values[KNOWN.offline] === true)
    .map(({ says }) => says);

/** The paper of a pack, by which the shell shows the folder. It shows a file of these kinds alone
 * (src-tauri/src/documents.rs). */
export const paperOf = (pack: Pack | null): string | null =>
  pack?.files.find(({ name, kind }) => kind === "manuscript" && /^[^/]+\.(docx|pdf)$/i.test(name))
    ?.path ?? null;

/** Where the line of the pack stands. */
export type Standing =
  /** The last run says nothing of one, and neither does the engine's check. */
  | { kind: "unknown" }
  | { kind: "making" }
  /** The engine's last check finds no change to the paper since the one that was made here. */
  | { kind: "done" }
  /** One was made, and the project is to be looked at again. */
  | { kind: "looking" }
  /** One was made, and the project could not be checked since. */
  | { kind: "unsure" }
  /** It is of an earlier version of the paper. The engine says of which part. */
  | { kind: "old"; says: string; hint: string | null; folder: string | null }
  /** One was made, and it is not to be sent. */
  | { kind: "held" }
  /** None was made, and the one of before is there. */
  | { kind: "kept"; folder: string }
  | { kind: "none" }
  /** It was cut short, or failed, as its folder was filled. */
  | { kind: "part" }
  | { kind: "unread" };

export function standing(run: Run | null, project: ProjectState): Standing {
  if (run?.kind === "running") return { kind: "making" };
  const went = run && wentHow(run);
  if (went === "unread" || went === "held") return { kind: went };
  if (went === "made") return ofOneMade(project);
  if (run && isPart(run)) return { kind: "part" };
  const told = run && toldOf(run);
  const old = oldIn(project.report);
  if (old) return old;
  if (told && typeof told.earlier === "string") return { kind: "kept", folder: told.earlier };
  // Of a project that it could not read, the engine does not know where the packs are.
  return { kind: told?.isChecked ? "none" : "unknown" };
}

/** What was found before the pack was made is of the one it took the place of. The project is old from
 * the moment a document was written, until it is checked again (`Project.built`). */
function ofOneMade({ old, report, failed }: ProjectState): Standing {
  if (old.check || report === null) return { kind: failed ? "unsure" : "looking" };
  return oldIn(report) ?? { kind: "done" };
}

function oldIn(report: Report | null): Standing | null {
  const found = report?.findings.find((one: Finding) => one.code === STALE);
  if (!found) return null;
  // The file it names is the list of what is in the pack.
  return {
    kind: "old",
    says: found.message,
    hint: found.hint,
    folder: found.path === null ? null : folderOf(found.path),
  };
}

/** Whether it ended with no pack as its folder was filled. The engine empties the folder in its last
 * step and writes the list of the files last, so that whatever was there before may be gone too. */
const isPart = (run: Run): boolean =>
  run.kind === "ended" && run.step?.step === "pack" && !toldOf(run)?.pack;
