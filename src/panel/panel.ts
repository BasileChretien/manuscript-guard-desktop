// A round of the review panel: the engine is asked what it would send, the person is shown that, and
// on their yes it sends that and nothing else. It goes on when the person looks at another page.

import { PRINTED_KEPT, type Step } from "../commands/desk.ts";
import { samePath } from "../commands/paths.ts";
import {
  type EngineClient,
  type JobEvent,
  type Outcome,
  type Place,
  type RunningJob,
  waitsAfter,
} from "../engine/client.ts";
import {
  askedOf,
  keyOf,
  placesOf,
  type Recipient,
  type Sending,
  sendingOf,
} from "../engine/sending.ts";
import type { Turns } from "../project/turns.ts";
import type { ProjectStore } from "../respond/kept-text.ts";
import type { Providers } from "../settings/providers.ts";
import { Store } from "../settings/store.ts";
import { Answers } from "./answers.ts";
import { Models } from "./models.ts";
import { type ForReading, Readings } from "./readings.ts";
import { WhoReads } from "./who.ts";
import { type ForWordings, Wordings } from "./wordings.ts";
import { Wrote } from "./wrote.ts";

interface Printed {
  printed: string;
  /** Whether it printed more than is kept. */
  cut: boolean;
}

interface Runs {
  folder: string;
  /** The command of an AI agent that it waits for, or `null` once it runs. */
  waitsFor: string | null;
}

export type Phase =
  | { kind: "none" }
  /** The engine makes the requests, and sends none. */
  | ({ kind: "looking" } & Runs)
  /** `asked` is the round that the person asked about, where they named one. */
  | { kind: "shown"; folder: string; sending: Sending; asked: number | undefined }
  /** The engine could not say what it would send. `said` is why, in its words. */
  | { kind: "unshown"; folder: string; outcome: Outcome; said: string }
  | ({ kind: "sending"; step: Step | null; stopping: boolean } & Runs & Printed)
  | ({ kind: "ended"; folder: string; outcome: Outcome } & Printed);

interface Given {
  /** Where what is typed for the points is kept until it is saved. */
  answers: ProjectStore;
  reading: ForReading;
  wordings: ForWordings;
}

export interface PanelState {
  /** Whether the analysis plan is read, and not the paper. */
  design: boolean;
  /** Whether each reviewer is read by one model, and not by every one. */
  oneEach: boolean;
  phase: Phase;
}

export class Panel extends Store<PanelState> {
  /** Who reads. Another list makes other requests. */
  readonly models: Models;
  /** What the readers wrote. */
  readonly wrote: Wrote;
  /** What the authors answer to that. */
  readonly answers: Answers;
  /** The wordings they ask for, which are taken or refused in the text. */
  readonly wordings: Wordings;
  /** The reviewers of the round to come, and who reads as each. */
  readonly who: WhoReads;
  /** What people have read themselves and not finished. */
  readonly readings: Readings;
  readonly #engine: Pick<EngineClient, "run">;
  readonly #providers: Providers;
  #job: RunningJob | undefined;

  constructor(engine: Pick<Turns, "run" | "own">, providers: Providers, given: Given) {
    super({ design: false, oneEach: false, phase: { kind: "none" } });
    this.#engine = engine;
    this.#providers = providers;
    this.models = new Models(engine, () => this.choose({}));
    this.wrote = new Wrote(engine, {
      isHeld: () => this.answers.busy || this.wordings.busy,
      enters: (folder) => this.answers.enter(folder),
      heard: (folder, told) => {
        this.answers.heard(folder, told);
        this.readings.heard(folder, told);
        this.wordings.heard(folder, told);
      },
    });
    const isHeld = () => this.held;
    this.answers = new Answers(engine, this.wrote, isHeld, given.answers);
    this.wordings = new Wordings({
      ...{ ...given.wordings, isHeld },
      begins: () => void this.wrote.pause(),
      ended: (folder) => void this.wrote.again(folder),
    });
    this.readings = new Readings(engine, given.reading, {
      isHeld,
      filed: (folder) => {
        this.choose({});
        return this.#isRead(folder);
      },
    });
    this.who = new WhoReads(engine, {
      isHeld,
      enters: (folder) => this.#enters(folder),
      changed: () => this.choose({}),
      begun: (folder) => this.readings.begunIn(folder).map((one) => one.reviewer),
      isUnread: (folder) => this.readings.onDisk(folder).unread !== null,
    });
  }

  get busy(): boolean {
    const { kind } = this.state.phase;
    return kind === "looking" || kind === "sending";
  }

  /** Whether the engine does something for the page, so that nothing else can begin. */
  get held(): boolean {
    const { models, who, wrote, answers, wordings, readings } = this;
    const parts = [models, who, wrote, answers, wordings, readings];
    return this.busy || parts.some((one) => one.busy);
  }

  /** What was begun before the app was closed is there again, less what is in the project since. */
  async #enters(folder: string): Promise<void> {
    await this.readings.enter(folder);
    const { folder: of, told } = this.wrote.state;
    if (told && of !== null && samePath(of, folder)) this.readings.heard(folder, told);
  }

  /** Somebody has read the paper: what they wrote is shown, and that they have. */
  async #isRead(folder: string): Promise<void> {
    await this.wrote.look(folder);
    const { folder: of, told } = this.who.state;
    if (told && of !== null && samePath(of, folder)) await this.who.look(folder);
  }

  /** Another choice makes other requests, so what was shown of the last is taken away. */
  choose(choice: { design?: boolean; oneEach?: boolean }): void {
    if (!this.busy) this.become({ ...choice, phase: { kind: "none" } });
  }

  /** Asks the engine what it would send, which sends nothing. Where no round is `asked` about, it takes
   * the first that waits for somebody, or else the next. */
  async look(folder: string, asked?: number): Promise<void> {
    if (this.held) return;
    const { design, oneEach } = this.state;
    this.become({ phase: { kind: "looking", folder, waitsFor: null } });
    let said = "";
    const of = asked === undefined ? {} : { round: asked };
    const values = { run: true, dry_run: true, json: true, ...of, ...options(design, oneEach) };
    const outcome = await this.#run(folder, values, undefined, (event) => {
      if (event.kind === "output") said += event.stream === "stderr" ? event.text : "";
      else this.become({ phase: { kind: "looking", folder, waitsFor: waitsAfter(event) } });
    });
    const sending = sendingOf(outcome);
    if (!sending) return this.become({ phase: { kind: "unshown", folder, outcome, said } });
    // Before it is shown, so that the page says one thing, and the engine is free for a yes.
    if (this.models.isBehind(folder, sending)) {
      // Ollama can have been started or stopped since. The form to add a model says whether it runs.
      void this.#providers.lookForOllama();
      await this.models.again();
    }
    this.become({ phase: { kind: "shown", folder, sending, asked } });
    await this.#providers.lookForKeys(placesOf(sending.to));
  }

  /** The providers that would be asked and have no key. */
  keyless(sending: Sending): Recipient[] {
    return askedOf(sending).filter((one) => {
      const key = keyOf(one);
      if (key === null || key.state === "set") return false;
      return !placesOf([one]).every((place) => this.#providers.keyAt(place).held);
    });
  }

  /** Whether a yes would send what is shown. */
  sendable(sending: Sending): boolean {
    const { stops, size } = sending;
    return stops.length === 0 && size.calls > 0 && this.keyless(sending).length === 0;
  }

  /** Sends what is shown. To be called on the person's own yes to it, and by nothing else. */
  async send(): Promise<void> {
    const { phase: shown } = this.state;
    if (this.held || shown.kind !== "shown" || !this.sendable(shown.sending)) return;
    const { folder, sending } = shown;
    const { design, one_each, fingerprint: agreed, round } = sending;
    const values = { run: true, yes: true, agreed, round, ...options(design, one_each) };
    const begun = { folder, printed: "", cut: false };
    const phase = { ...begun, step: null, stopping: false, waitsFor: null };
    this.become({ phase: { kind: "sending", ...phase } });
    const outcome = await this.#run(folder, values, this.#held(sending), (event) =>
      this.#hear(event),
    );
    const { printed, cut } = this.#sending ?? begun;
    this.become({ phase: { kind: "ended", folder, outcome, printed, cut } });
    // One that was stopped can have filed some of the readings.
    if (!design && canHaveSent(outcome)) await this.#isRead(folder);
  }

  readonly stop = (): void => {
    if (!this.#sending) return;
    this.become({ phase: { ...this.#sending, stopping: true } });
    this.#job?.stop();
  };

  get #sending() {
    const { phase } = this.state;
    return phase.kind === "sending" ? phase : undefined;
  }

  /** The keys Windows has for those that would be asked. */
  #held(sending: Sending): Place[] {
    return placesOf(askedOf(sending)).filter((place) => this.#providers.keyAt(place).held);
  }

  async #run(
    folder: string,
    values: Record<string, unknown>,
    keys: Place[] | undefined,
    on: (event: JobEvent) => void,
  ): Promise<Outcome> {
    const job = { command: "review", values, folder, ...(keys?.length ? { keys } : {}) };
    this.#job = this.#engine.run(job, on);
    return this.#job.ended;
  }

  #hear(event: JobEvent): void {
    const sending = this.#sending;
    if (!sending) return;
    if (event.kind === "step") {
      const { step, done, total } = event;
      this.become({ phase: { ...sending, step: { step, done, total } } });
      return;
    }
    if (event.kind !== "output") {
      this.become({ phase: { ...sending, waitsFor: waitsAfter(event) } });
      return;
    }
    const all = sending.printed + event.text;
    const cut = sending.cut || all.length > PRINTED_KEPT;
    this.become({ phase: { ...sending, printed: all.slice(-PRINTED_KEPT), cut } });
  }
}

/** Whether a run that ended so can have sent something, where the engine is still there to be asked. One
 * that was stopped while it waited for an agent's tool had not begun. */
const canHaveSent = (outcome: Outcome): boolean =>
  outcome.kind === "stopped" ? !outcome.isUnbegun : ["done", "late"].includes(outcome.kind);

const options = (design: boolean, one_each: boolean) => ({
  ...(design && { design }),
  ...(one_each && { one_each }),
});
