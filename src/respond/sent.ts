// What the journal received, given to a round of review: as the round is opened, or later to one that has
// no copy of it. The engine makes the copy and writes the round's file, and says how the rounds stand
// then.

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
  | { kind: "give"; round: number; sent: string };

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

  /** Has the engine do it, unless it is at work already, and gives whether it did. */
  async start(command: Command, root: string, act: Act): Promise<boolean> {
    if (this.desk.of(command).run?.kind === "running") return false;
    this.#act = act;
    const isSaved = this.#hearing.saving(root);
    await this.desk.run(command, { folder: root, values: {}, more: valuesOf(act) });
    const { run } = this.desk.of(command);
    if (run?.kind !== "ended") return false;
    const how = wentHow(run);
    if (how !== "not") isSaved();
    const told = run.outcome.kind === "done" ? readRounds(run.outcome.json) : null;
    if (told) this.#hearing.take(root, told);
    else this.#hearing.look();
    return how === "done";
  }
}

export const valuesOf = (act: Act): Record<string, unknown> => ({
  json: true,
  ...(act.kind === "open" && { open: true }),
  ...(act.sent !== null && { sent: act.sent }),
});

/** Whether it was done, was not, or may have been: one that was cut short can have written all the same.
 * `null` while it is at work. */
export function wentHow(run: Run): "done" | "not" | "unsure" | null {
  if (run.kind !== "ended") return null;
  const { outcome } = run;
  if (outcome.kind === "done") return outcome.exit === 0 ? "done" : "not";
  return ["stopped", "late", "lost"].includes(outcome.kind) ? "unsure" : "not";
}

/** The round that was opened, as the engine says it. */
export function openedIn(run: Run): number | null {
  if (run.kind !== "ended" || run.outcome.kind !== "done") return null;
  return readRounds(run.outcome.json)?.rounds.at(-1)?.round ?? null;
}
