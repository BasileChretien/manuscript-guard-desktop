// What the person has the engine's `respond` write. What the journal received is given to a round of
// review: as the round is opened, or later to one that has no copy of it. The engine makes the copy and
// writes the round's file, and says how the rounds stand then. And the response letter is made of them.

import type { Marked } from "../build/build.ts";
import { Desk, type Run } from "../commands/desk.ts";
import type { Command } from "../engine/capabilities.ts";
import type { Turns } from "../project/turns.ts";
import { readRounds, type Told } from "./told.ts";

/** What the person asks for. `sent` is the folder of the project as it was sent, or `null` where the
 * project is still as it was. */
export type Act =
  | { kind: "open"; sent: string | null }
  /** `round` is where they asked. The engine gives the copy to each round that was opened for that
   * text. */
  | { kind: "give"; round: number; sent: string }
  /** The response letter, or a draft of it while a point is not ready. What it says is `letter.ts`.
   * `copy` is the copy of the paper with its changes marked that is to follow it, if any. */
  | { kind: "letter"; draft: boolean; copy: Marked | null };

/** What hears of the rounds. */
interface Hearing {
  /** That a file of the project in this folder is about to be written (`Project.saving`). */
  saving: (root: string) => () => void;
  take: (root: string, told: Told) => void;
  look: () => void;
}

export class Sent {
  readonly desk: Desk;
  readonly #hearing: Hearing;
  #act: Act | null = null;

  constructor(engine: Pick<Turns, "run">, hearing: Hearing) {
    // What it prints for a program to read is on the page already.
    this.desk = new Desk({
      run: (job, on) =>
        engine.run(job, (event) => {
          if (event.kind !== "output" || event.stream !== "stdout") on(event);
        }),
    });
    this.#hearing = hearing;
  }

  /** What was asked for last. */
  get act(): Act | null {
    return this.#act;
  }

  /** Forgets how it went, once it has ended. A letter stays: it is there to be opened. */
  forget(command: Command): void {
    if (this.#act?.kind !== "letter") this.desk.forget(command);
  }

  /** Has the engine do it, unless it is at work already, and gives whether it did. */
  async start(command: Command, root: string, act: Act): Promise<boolean> {
    if (this.desk.of(command).run?.kind === "running") return false;
    this.#act = act;
    const asked = { folder: root, values: {}, more: valuesOf(act) };
    if (act.kind === "letter") {
      // It goes where what is built goes, which is none of the project's own files.
      await this.desk.run(command, asked);
      return isDone(this.desk.of(command).run);
    }
    const isSaved = this.#hearing.saving(root);
    await this.desk.run(command, asked);
    const { run } = this.desk.of(command);
    if (run?.kind !== "ended") return false;
    const how = wentHow(run);
    if (how !== "not") isSaved();
    const told = toldBy(run);
    if (told) this.#hearing.take(root, told);
    else this.#hearing.look();
    return how === "done";
  }
}

export function valuesOf(act: Act): Record<string, unknown> {
  if (act.kind === "letter") {
    // One that is to be sent is not written while anything stands against it.
    return { json: true, word: true, ...(!act.draft && { submission: true }) };
  }
  return {
    json: true,
    ...(act.kind === "open" && { open: true }),
    ...(act.sent !== null && { sent: [act.sent] }),
  };
}

const isDone = (run: Run | null): boolean => run !== null && wentHow(run) === "done";

/** What it said of the rounds once it had ended, if anything. */
const toldBy = (run: Run): Told | null =>
  run.kind === "ended" && run.outcome.kind === "done" ? readRounds(run.outcome.json) : null;

/** Whether it was done, was not, or may have been: one that was cut short can have written all the same,
 * unless it had not begun.
 * `null` while it is at work. */
export function wentHow(run: Run): "done" | "not" | "unsure" | null {
  if (run.kind !== "ended") return null;
  const { outcome } = run;
  if (outcome.kind === "done" && outcome.exit === 0) return "done";
  // A refusal comes with the rounds. An engine that stops on an error of its own gives none, and can have
  // written the round before that.
  if (outcome.kind === "done") return toldBy(run) ? "not" : "unsure";
  if (outcome.kind === "stopped" && outcome.isUnbegun) return "not";
  return ["stopped", "late", "lost"].includes(outcome.kind) ? "unsure" : "not";
}

/** The round that was opened, as the engine says it. */
export const openedIn = (run: Run): number | null => toldBy(run)?.rounds.at(-1)?.round ?? null;

/** Whether this round has a copy of what was sent, as the engine says it, or `null` where it did not. It
 * gives the copy to the rounds that were opened for that text, which can be others alone. */
export const isKeptIn = (run: Run, round: number): boolean | null =>
  toldBy(run)?.rounds.find((one) => one.round === round)?.sent.isKept ?? null;
