// The pack that a journal receives, made from the project by the engine's `submit`, and where the page's
// line on it stands. How it went, and why there is none, is what `submit --json` says (`told.ts`). Which
// one is there now is what the engine finds in its folder (`there.ts`).

import { hasWritten } from "../build/build.ts";
import type { Desk, Run } from "../commands/desk.ts";
import type { Command } from "../engine/capabilities.ts";
import type { Project } from "../project/project.ts";
import { foundOf, type Pack, type PackOf, type Put, type ThereState } from "./there.ts";
import { readPacked, type Told } from "./told.ts";

/** The arguments of the engine's `submit` this page knows by name. */
export const KNOWN = { json: "json", offline: "offline" } as const;

/** The steps of it that a build has not. The words for the others are the build's. */
export const STEPS = ["check", "marked-up", "pack"] as const;

export const givenFor = (live: boolean): Record<string, unknown> => ({
  [KNOWN.json]: true,
  ...(!live && { [KNOWN.offline]: true }),
});

/** Has it made, and then asks which one is there. The page offers none that is made without its checks:
 * it is not one to send. */
export async function make(
  desk: Pick<Desk, "run" | "of">,
  project: Pick<Project, "built">,
  there: Pick<PackOf, "renew">,
  command: Command,
  folder: string,
  live: boolean,
): Promise<void> {
  await desk.run(command, { folder, values: {}, more: givenFor(live) });
  there.renew();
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

/** `held` is one that was made and is not to be sent. Of none that was made, `kept` is where the one of
 * before is still there, and `gone` where it was taken away first. */
export type Went = "made" | "held" | "not" | "kept" | "gone" | "unread";

export function wentHow(run: Run): Went | null {
  if (run.kind !== "ended" || run.outcome.kind !== "done") return null;
  const told = toldOf(run);
  if (!told) return "unread";
  if (!told.pack) return told.isEmptied ? "gone" : told.earlier === null ? "not" : "kept";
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
 * (src-tauri/src/documents.rs), and none that is gone. */
export const paperOf = (pack: Pack | null): string | null =>
  pack?.files.find(
    ({ name, since }) => since !== "missing" && /^manuscript\.(docx|pdf)$/i.test(name),
  )?.path ?? null;

/** The names of the files that this became of since the pack was made. */
export const those = (pack: Pack, since: Put["since"]): string[] =>
  pack.files.filter((one) => one.since === since).map((one) => one.name);

/** Where the line of the pack stands. */
export type Standing =
  | { kind: "making" }
  /** The engine is asked which one is there. */
  | { kind: "looking" }
  /** It could not say. */
  | { kind: "unsure" }
  | { kind: "none" }
  /** One that was not finished. */
  | { kind: "part" }
  /** One that does not say what it is of. */
  | { kind: "unread" }
  /** The one the journal has, from before its answer. */
  | { kind: "sent" }
  /** Nothing says that its checks passed. */
  | { kind: "unchecked" }
  /** The engine says not to send it: as the app had it made, or now. */
  | { kind: "held" }
  /** It is of an earlier version of the paper. `all` says of which parts. */
  | { kind: "old"; all: string[] }
  /** Files of it are gone. */
  | { kind: "lacking"; all: string[] }
  /** Nobody can say whether these parts of the paper have changed since. */
  | { kind: "untold"; all: string[] }
  /** Its checks passed, and the engine finds no change in the paper since. */
  | { kind: "done" };

export function standing(run: Run | null, there: ThereState): Standing {
  const { told, failed, isOld, doing } = there;
  if (run?.kind === "running") return { kind: "making" };
  if (isOld || doing) return { kind: "looking" };
  if (failed) return { kind: "unsure" };
  if (!told) return { kind: "looking" };
  if (told.state !== "made") return { kind: told.state };
  if (!told.pack) return { kind: "unread" };
  const isHeld = (run && wentHow(run) === "held") || foundOf(told).some(isFailing);
  return ofPack(told.pack, isHeld);
}

const isFailing = ({ severity }: { severity: string }): boolean => severity === "fail";

/** What is most against it comes first. */
function ofPack(pack: Pack, isHeld: boolean): Standing {
  if (!pack.this_submission) return { kind: "sent" };
  if (pack.checked !== true) return { kind: "unchecked" };
  if (isHeld) return { kind: "held" };
  if (pack.version === "earlier") return { kind: "old", all: pack.changed };
  const gone = those(pack, "missing");
  if (gone.length > 0) return { kind: "lacking", all: gone };
  if (pack.version !== "current") return { kind: "untold", all: pack.not_compared };
  return { kind: "done" };
}
