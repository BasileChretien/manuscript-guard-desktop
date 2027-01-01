// What the person has the engine's `respond` write. What the journal received is given to a round of
// review: as the round is opened, or later to one that has no copy of it. The engine makes the copy and
// writes the round's file, and says how the rounds stand then. One point of a round is answered, or put
// right, and the rest of its file stays as it is. And the response letter is made of them.

import type { Marked } from "../build/build.ts";
import { Desk, type Run } from "../commands/desk.ts";
import type { Command } from "../engine/capabilities.ts";
import type { Turns } from "../project/turns.ts";
import type { Words } from "./drafts.ts";
import { type At, readRounds, type Told } from "./told.ts";

/** What is done to one point. */
export type Change =
  /** Its words are these, and what is not given stays. An empty text takes out what was there. */
  | { kind: "words"; words: Partial<Words> }
  /** One that the round has not. */
  | { kind: "add"; comment: string }
  /** The text now reads these words, which are in this line of this file of it. The engine quotes the whole
   * sentences they stand in. */
  | { kind: "reads"; words: string; file: string; line: number }
  /** The change it claims in this place, counted from 1, is claimed no more. */
  | { kind: "without"; place: number }
  | { kind: "remove" };

/** What the person asks for. */
export type Act =
  /** `sent` is the file that the journal received, with its supplement where that was a file of its own, or
   * the folder of the project as it was sent. It is empty where the project is still as it was. */
  | { kind: "open"; sent: readonly string[] }
  /** `round` is where they asked. The engine gives the copy to each round that was opened for that
   * text. */
  | { kind: "give"; round: number; sent: string }
  /** `digest` is that of the round's file as the page shows it: the engine writes in no other. */
  | { kind: "point"; at: At; reviewer: string; digest: string; change: Change }
  /** This author says that the words are new which the engine could not be sure of. It is another command
   * that writes it, `sign`, beside the round and not in it. */
  | { kind: "word"; finding: string; by: string }
  /** The response letter, or a draft of it while a point is not ready. What it says is `letter.ts`.
   * `copy` is the copy of the paper with its changes marked that is to follow it, if any. */
  | { kind: "letter"; draft: boolean; copy: Marked | null };

/** What hears of the rounds. */
interface Hearing {
  /** That a file of the project in this folder is about to be written (`Project.saving`). */
  saving: (root: string) => () => void;
  /** `act` is what was done, where it was. */
  take: (root: string, told: Told, act: Act | null) => void;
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

  /** Whether any of it is on its way. */
  get isAtWork(): boolean {
    return Object.values(this.desk.state.commands).some(({ run }) => run?.kind === "running");
  }

  /** Forgets how it went, once it has ended. A letter stays: it is there to be opened. */
  forget(command: Command): void {
    if (this.#act?.kind !== "letter") this.desk.forget(command);
  }

  /** Has the engine do it, unless it is at work already, and gives whether it did. */
  async start(command: Command, root: string, act: Act): Promise<boolean> {
    if (this.isAtWork) return false;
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
    if (told) this.#hearing.take(root, told, how === "done" ? act : null);
    else this.#hearing.look();
    return how === "done";
  }
}

export function valuesOf(act: Act): Record<string, unknown> {
  if (act.kind === "letter") {
    // One that is to be sent is not written while anything stands against it.
    return { json: true, word: true, ...(!act.draft && { submission: true }) };
  }
  if (act.kind === "point") {
    const { at, reviewer, digest, change } = act;
    const its = { point: at.id, reviewer, round: at.round, digest };
    return { json: true, ...its, ...valuesOfChange(change) };
  }
  if (act.kind === "word") return { finding: act.finding, as_: act.by };
  if (act.kind === "give") return { json: true, sent: [act.sent] };
  return { json: true, open: true, ...(act.sent.length > 0 && { sent: act.sent }) };
}

function valuesOfChange(change: Change): Record<string, unknown> {
  switch (change.kind) {
    case "words": {
      const { comment, answer: response, why: rebutted } = change.words;
      const its = Object.entries({ comment, response, rebutted });
      // The engine takes no text with half a character in it.
      const given = its.flatMap(([name, text]) =>
        text === undefined ? [] : [[name, text.toWellFormed()]],
      );
      return Object.fromEntries(given);
    }
    case "add":
      return { comment: change.comment.toWellFormed() };
    case "reads": {
      const { words, file, line } = change;
      return { reads: words.toWellFormed(), at: `${file}:${line}` };
    }
    case "without":
      return { without: [change.place] };
    case "remove":
      return { remove: true };
  }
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
  // What the engine does not do to one point, or on one author's word, it says in a sentence, before it
  // writes anything.
  if (outcome.kind === "done" && outcome.exit === 2 && isSaidAlone(run)) return "not";
  // A refusal comes with the rounds. An engine that stops on an error of its own gives none, and can have
  // written the round before that.
  if (outcome.kind === "done") return toldBy(run) ? "not" : "unsure";
  if (outcome.kind === "stopped" && outcome.isUnbegun) return "not";
  return ["stopped", "late", "lost"].includes(outcome.kind) ? "unsure" : "not";
}

const isSaidAlone = ({ more }: Run): boolean => (more.point ?? more.finding) !== undefined;

/** The round that was opened, as the engine says it. */
export const openedIn = (run: Run): number | null => toldBy(run)?.rounds.at(-1)?.round ?? null;

/** Whether this round has a copy of what was sent, as the engine says it, or `null` where it did not. It
 * gives the copy to the rounds that were opened for that text, which can be others alone. */
export const isKeptIn = (run: Run, round: number): boolean | null =>
  toldBy(run)?.rounds.find((one) => one.round === round)?.sent.isKept ?? null;
