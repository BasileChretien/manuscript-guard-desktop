// A model reads the journal's pages and proposes its rules. The engine is asked what it would send, the
// person is shown that, and on their yes it sends that and nothing else. What comes back holds the paper to
// nothing until a person takes it. It goes on while the person looks at another page.

import {
  type EngineClient,
  type JobEvent,
  type Outcome,
  type Place,
  type RunningJob,
  waitsAfter,
} from "../engine/client.ts";
import { keyOf, placesOf } from "../engine/sending.ts";
import { Models, type NotDone } from "../panel/models.ts";
import type { Providers } from "../settings/providers.ts";
import { Store } from "../settings/store.ts";
import { JOURNAL, KNOWN } from "./command.ts";
import { recipientOf, type Sending, sendingOf } from "./sending.ts";
import { isRead, type Journal, journalOf } from "./told.ts";

export type Phase =
  | { kind: "none" }
  /** The engine makes the request, and sends nothing. */
  | { kind: "looking"; waitsFor: string | null }
  | { kind: "shown"; sending: Sending }
  /** The engine could not say what it would send. */
  | ({ kind: "unshown" } & NotDone)
  | { kind: "sending"; sending: Sending; isStopping: boolean; waitsFor: string | null }
  /** What the model answered is kept. */
  | { kind: "kept" }
  /** The same had been answered by then, so that nothing was sent again. */
  | { kind: "had" }
  /** The engine says why nothing is kept. `isSent` is whether the model was asked all the same, and `null`
   * where that is not known. */
  | { kind: "unkept"; isSent: boolean | null; says: string }
  | ({ kind: "not" } & NotDone);

export interface AskingState {
  /** As provider/model. It is chosen for one run, and no setting is written. */
  model: string | null;
  /** The type of article, as the person typed it for each journal. */
  types: Readonly<Record<string, string>>;
  phase: Phase;
}

interface Given {
  root: string;
  providers: Providers;
  /** The last the engine said of the journal. */
  told: () => Journal | null;
  /** Whether the engine does something else for the page. */
  isHeld: () => boolean;
  /** The engine said the rules again, with what the model proposes. */
  heard: (told: Journal) => void;
  /** Reads the rules again, where the engine did not say them. */
  again: () => void;
}

/** Why the engine stops before it asks a model. A file that cannot be written and a fault of its own can come
 * after that too. */
const BEFORE = [
  ...["options", "project", "no-journal", "profile", "page"],
  ...["refused", "model", "article-type", "not-sent"],
];
const wasSent = (code: string): boolean | null => {
  if (BEFORE.includes(code)) return false;
  return code === "no-answer" ? true : null;
};

export class Asking extends Store<AskingState> {
  /** The models the paper has for its review panel, which are offered here. */
  readonly models: Models;
  readonly #engine: Pick<EngineClient, "run">;
  readonly #given: Given;
  #job: RunningJob | undefined;
  /** Counts what the person asks for, so that an answer to what they changed since is not shown. */
  #asked = 0;

  constructor(engine: Pick<EngineClient, "run">, given: Given) {
    super({ model: null, types: {}, phase: { kind: "none" } });
    this.#engine = engine;
    this.#given = given;
    this.models = new Models(engine, () => {});
  }

  get isBusy(): boolean {
    const { kind } = this.state.phase;
    return kind === "looking" || kind === "sending" || this.models.busy;
  }

  /** The type of article that is asked about: what the person typed, or else what the rules are for. */
  get articleType(): string {
    const profile = this.#given.told()?.profile;
    return (profile && this.state.types[profile.slug]) ?? profile?.articleType ?? "";
  }

  readonly choose = (model: string): void => this.#changes({ model });

  readonly type = (words: string): void => {
    const slug = this.#given.told()?.profile?.slug;
    if (slug !== undefined) this.#changes({ types: { ...this.state.types, [slug]: words } });
  };

  /** Another choice makes another request, so what was shown of the last is taken away. One that is being
   * made is stopped, and until the engine has ended it nothing else can begin. */
  #changes(change: Partial<AskingState>): void {
    const { kind } = this.state.phase;
    if (kind !== "sending") this.#asked += 1;
    if (kind === "looking") this.#job?.stop();
    const isRunning = kind === "looking" || kind === "sending";
    this.become({ ...change, ...(!isRunning && { phase: { kind: "none" } }) });
  }

  /** The person leaves the page. They have read how it went, and it is not news at their next visit. */
  readonly leave = (): void => {
    const { kind } = this.state.phase;
    if (["kept", "had", "unkept", "not", "unshown"].includes(kind)) {
      this.become({ phase: { kind: "none" } });
    }
  };

  /** Asks the engine what it would send, which sends nothing. */
  readonly look = async (): Promise<void> => {
    const { model } = this.state;
    const words = this.articleType.trim();
    if (this.isBusy || this.#given.isHeld() || model === null || words === "") return;
    this.#asked += 1;
    const asked = this.#asked;
    const isLast = () => asked === this.#asked;
    this.become({ phase: { kind: "looking", waitsFor: null } });
    const values = { [KNOWN.model]: model, [KNOWN.type]: words, [KNOWN.dry]: true };
    const done = await this.#run(values, [], (waitsFor) => {
      if (isLast()) this.become({ phase: { kind: "looking", waitsFor } });
    });
    if (!isLast()) return this.become({ phase: { kind: "none" } });
    const sending = sendingOf(done.outcome);
    if (!sending) {
      const said = journalOf(done.outcome)?.error?.says ?? done.said;
      return this.become({ phase: { kind: "unshown", outcome: done.outcome, said } });
    }
    this.become({ phase: { kind: "shown", sending } });
    // Ollama can have been started or stopped since the page was opened.
    if (sending.to.goes === "not-known") void this.#given.providers.lookForOllama();
    await this.#given.providers.lookForKeys(placesOf([recipientOf(sending)]));
  };

  /** Whether the one that would be asked takes a key and there is none. */
  isKeyless(sending: Sending): boolean {
    const to = recipientOf(sending);
    const key = keyOf(to);
    return key !== null && key.state !== "set" && this.#held(sending).length === 0;
  }

  /** Whether it is of a journal that the paper no longer names. */
  isOfAnother({ journal }: Sending): boolean {
    return journal !== this.#given.told()?.profile?.slug;
  }

  /** Whether a yes would send what is shown. */
  canSend(sending: Sending): boolean {
    const { fingerprint, stops, on_file } = sending;
    const isReady = fingerprint !== null && stops.length === 0 && on_file === null;
    return isReady && !this.isOfAnother(sending) && !this.isKeyless(sending);
  }

  /** Sends what is shown. To be called on the person's own yes to it, and by nothing else. */
  readonly send = async (): Promise<void> => {
    const { phase } = this.state;
    if (phase.kind !== "shown" || this.isBusy || this.#given.isHeld()) return;
    const { sending } = phase;
    if (!this.canSend(sending)) return;
    const { model, article_type, fingerprint: agreed } = sending;
    this.become({ phase: { kind: "sending", sending, isStopping: false, waitsFor: null } });
    const values = {
      ...{ [KNOWN.model]: model, [KNOWN.type]: article_type },
      ...{ [KNOWN.yes]: true, [KNOWN.agreed]: agreed },
    };
    const done = await this.#run(values, this.#held(sending), (waitsFor) => {
      const { phase: now } = this.state;
      if (now.kind === "sending") this.become({ phase: { ...now, waitsFor } });
    });
    this.#ends(done);
  };

  readonly stop = (): void => {
    const { phase } = this.state;
    if (phase.kind !== "sending") return;
    this.become({ phase: { ...phase, isStopping: true } });
    this.#job?.stop();
  };

  #ends(done: NotDone): void {
    const told = journalOf(done.outcome);
    if (!told) {
      this.become({ phase: { kind: "not", ...done } });
      // It can have been kept before the engine could say so.
      this.#given.again();
      return;
    }
    const { error, kept } = told;
    if (error) {
      this.become({ phase: { kind: "unkept", isSent: wasSent(error.code), says: error.says } });
    } else {
      this.become({ phase: { kind: kept === null ? "had" : "kept" } });
    }
    if (isRead(told)) this.#given.heard(told);
  }

  /** The place of its key, where Windows has one there. */
  #held(sending: Sending): Place[] {
    const places = placesOf([recipientOf(sending)]);
    return places.filter((place) => this.#given.providers.keyAt(place).held);
  }

  async #run(
    values: Record<string, unknown>,
    keys: Place[],
    waits: (command: string | null) => void,
  ): Promise<NotDone> {
    let said = "";
    const job = {
      ...{ command: JOURNAL, folder: this.#given.root },
      values: { [KNOWN.propose]: true, [KNOWN.json]: true, ...values },
      ...(keys.length > 0 && { keys }),
    };
    this.#job = this.#engine.run(job, (event: JobEvent) => {
      if (event.kind === "output") said += event.stream === "stderr" ? event.text : "";
      else waits(waitsAfter(event));
    });
    const outcome: Outcome = await this.#job.ended;
    return { outcome, said };
  }
}
