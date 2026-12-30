// The assistant of the project that is open: which model, what would be sent and the person's yes to it,
// and the conversation. It is held in memory alone, here and in the engine, and goes on while the person
// looks at another page. It goes when the project is closed. Only the person's own yes begins one, and
// only what they say asks the model anything. The changes it proposes are in `proposals.ts`.

import {
  AssistantCalls,
  type Ended,
  type Got,
  isUnsent,
  type Letter,
  roundsOf,
  type Sending,
  type To,
  type TurnEvent,
  toolsOf,
} from "../engine/assistant.ts";
import { Proposing } from "../engine/proposed.ts";
import type { Session } from "../engine/session.ts";
import { Models } from "../panel/models.ts";
import type { Project } from "../project/project.ts";
import type { Turns } from "../project/turns.ts";
import type { Providers } from "../settings/providers.ts";
import { Store } from "../settings/store.ts";
import { Proposals } from "./proposals.ts";
import { begun, type Ending, heard, resumed, type Turn, waits } from "./turns.ts";

export type NotGiven = Exclude<Got<unknown>, { kind: "given" }>;

export type Step =
  | { kind: "choosing" }
  /** The engine works out what would be sent, and sends nothing. */
  | { kind: "asking"; model: string }
  /** `busy`: something of it is asked of the engine, and there is no yes to it meanwhile. */
  | { kind: "asked"; sending: Sending; busy: boolean }
  | { kind: "talking" };

export type Trouble = (
  | /** The engine did not do what was asked, and nothing was sent. */
  { kind: "not-given"; got: NotGiven }
  /** It would not send what the person said. `reason` is its word for why. */
  | { kind: "refused"; reason: string; why: string }
) & {
  /** Whether what the person said is back in its field. */
  isBack?: boolean;
};

export interface Talk {
  /** The engine's name for it. */
  name: string;
  /** What the person said yes to. */
  sending: Sending;
  turns: readonly Turn[];
  doing: "answering" | "stopping" | null;
  /** The question about the journal's letter of each round there is, or null where the engine did not
   * say what rounds there are. */
  letters: readonly Letter[] | null;
  /** Whether the engine that held it is gone. */
  over: boolean;
}

export interface AssistantState {
  folder: string | null;
  step: Step;
  talk: Talk | null;
  /** What the person types. */
  draft: string;
  trouble: Trouble | null;
  /** Each letter the person let the assistant read, with who is sent it and what stands for that yes. */
  agreed: readonly Letter[];
}

const NONE: AssistantState = {
  folder: null,
  step: { kind: "choosing" },
  talk: null,
  draft: "",
  trouble: null,
  agreed: [],
};

export class Assistant extends Store<AssistantState> {
  /** The models that read the paper's review panel, which are offered here. */
  readonly models: Models;
  /** The changes it proposed to the text. */
  readonly proposals: Proposals;
  readonly #engine: Pick<Session, "state" | "subscribe">;
  readonly #calls: AssistantCalls;
  readonly #turns: Pick<Turns, "own">;
  readonly #providers: Providers;
  /** Counts what was asked for, so that what an earlier one gives is not taken for the last. */
  #asked = 0;
  #here = false;

  constructor(
    engine: Pick<Session, "state" | "subscribe" | "talk">,
    turns: Pick<Turns, "run" | "own">,
    providers: Providers,
  ) {
    super(NONE);
    this.#engine = engine;
    this.#calls = new AssistantCalls(engine);
    this.#turns = turns;
    this.#providers = providers;
    this.models = new Models(turns, () => {});
    this.proposals = new Proposals(new Proposing(engine));
  }

  /** Follows the project that is open, whose conversation goes as it is closed, and the engine, with which
   * it goes too. */
  follow(project: Pick<Project, "state" | "subscribe">): () => void {
    const hear = () => {
      const { folder, next } = project.state;
      if (folder !== this.state.folder) this.#open(folder);
      // Only a paper's own folder has a text that a change can have been left in.
      const root = folder !== null && next?.kind === "project" ? next.root : null;
      if (root !== null && root !== this.proposals.state.root) this.proposals.open(root);
    };
    let isReady = this.#isReady;
    hear();
    const left = [
      project.subscribe(hear),
      this.#engine.subscribe(() => {
        if (isReady === this.#isReady) return;
        isReady = this.#isReady;
        if (isReady) {
          void this.proposals.look();
          return;
        }
        this.#talks({ over: true });
        this.proposals.lost();
      }),
    ];
    return () => {
      for (const leave of left) leave();
    };
  }

  /** Whether there is an engine, and it has all that the assistant needs. */
  get #isReady(): boolean {
    const { state } = this.#engine;
    return state.kind === "ready" && toolsOf(state.capabilities) !== null;
  }

  #open(folder: string | null): void {
    this.#asked += 1;
    this.#end();
    this.proposals.open(null);
    this.become({ ...NONE, folder });
  }

  /** Whether the person is at the page, or was as the engine stopped. */
  get here(): boolean {
    return this.#here;
  }

  /** The person leaves the page, or it goes with the engine and comes back with the next one. */
  readonly leave = (): void => {
    if (this.#engine.state.kind === "ready") this.#here = false;
  };

  /** The person comes to the page. */
  readonly enter = (): void => {
    const { folder, talk } = this.state;
    if (folder === null) return;
    this.#here = true;
    const { list } = this.models.state;
    if (list.kind !== "read" || list.folder !== folder) void this.models.look(folder);
    void this.#providers.lookForOllama();
    if (talk && !talk.over) void this.#lookForLetters();
  };

  /** Asks what a conversation with this model would send. */
  readonly choose = (model: string): Promise<void> => this.#ask(model, []);

  /** Leaves a kind of thing out, or takes it in again, which is another thing to say yes to. */
  async leaveOut(kind: string, out: boolean): Promise<void> {
    const { step } = this.state;
    if (step.kind !== "asked" || step.busy) return;
    const others = leftOut(step.sending).filter((one) => one !== kind);
    await this.#ask(step.sending.model, out ? [...others, kind] : others);
  }

  /** Asks anew, for the same model with the same left out, since something of it changed. */
  readonly again = async (): Promise<void> => {
    const { step, talk } = this.state;
    const sending = step.kind === "asked" ? step.sending : talk?.sending;
    if (sending) await this.#ask(sending.model, leftOut(sending));
  };

  /** Leads to the choice of a model. */
  readonly another = (): void => {
    if (this.state.talk?.doing) return;
    this.#asked += 1;
    this.become({ step: { kind: "choosing" }, trouble: null });
  };

  /** Goes back to the conversation there is. */
  readonly back = (): void => {
    if (!this.state.talk) return;
    this.#asked += 1;
    this.become({ step: { kind: "talking" }, trouble: null });
  };

  async #ask(model: string, leave_out: readonly string[]): Promise<void> {
    const { folder, step, talk } = this.state;
    if (folder === null || talk?.doing) return;
    this.#asked += 1;
    const asked = this.#asked;
    const isShown = step.kind === "asked" && step.sending.model === model;
    // What is shown stays while the same is asked anew.
    this.become({
      step: isShown ? { ...step, busy: true } : { kind: "asking", model },
      trouble: null,
    });
    const got = await this.#calls.ask(folder, model, leave_out);
    if (asked !== this.#asked) return;
    if (got.kind !== "given") {
      this.become({ step: { kind: "choosing" }, trouble: { kind: "not-given", got } });
      return;
    }
    this.become({ step: { kind: "asked", sending: got.value, busy: false } });
    await this.#providers.lookForKeys(placesOf(got.value));
  }

  /** Whether the provider's key is still to be given. */
  isKeyless = ({ to }: Sending): boolean =>
    placesOf({ to }).some((place) => !this.#providers.keyAt(place).held);

  /** Whether there is something here to say yes to. */
  isReady = (sending: Sending): boolean =>
    sending.stops.length === 0 && sending.fingerprint !== null && !this.isKeyless(sending);

  /** Begins the conversation, or goes on with the one there is under what is shown. To be called on the
   * person's own yes to it, and by nothing else. */
  async yes(): Promise<void> {
    const { folder, step, talk } = this.state;
    if (folder === null || step.kind !== "asked" || step.busy || !this.isReady(step.sending))
      return;
    const { sending } = step;
    if (talk && !talk.over) {
      const letters = this.#lettersFor(sending, talk);
      this.become({ step: { kind: "talking" }, talk: { ...talk, sending, letters } });
      await this.#lookForLetters();
      return;
    }
    this.#asked += 1;
    const asked = this.#asked;
    this.become({ step: { ...step, busy: true }, trouble: null });
    const got = await this.#calls.begin(folder, sending.model);
    if (asked !== this.#asked) {
      if (got.kind === "given") this.#calls.end(got.value);
      return;
    }
    if (got.kind !== "given") {
      this.become({ step: { ...step, busy: false }, trouble: { kind: "not-given", got } });
      return;
    }
    const more = { turns: [], doing: null, letters: this.#lettersFor(sending), over: false };
    this.become({
      step: { kind: "talking" },
      talk: { name: got.value, sending, ...more },
    });
    await this.#lookForLetters();
  }

  type(draft: string): void {
    this.become({ draft });
  }

  /** Sends what the person typed. */
  readonly say = async (): Promise<void> => {
    const said = this.state.draft.trim();
    if (said !== "") await this.#turn(said);
  };

  /** Has the model go on from where the last turn ended. */
  readonly goOn = async (): Promise<void> => {
    const last = this.state.talk?.turns.at(-1);
    if (last && waits(last)) await this.#turn(null);
  };

  async #turn(said: string | null): Promise<void> {
    const { talk, step, draft } = this.state;
    if (!talk || step.kind !== "talking" || talk.doing || talk.over) return;
    const { name, sending, turns: before } = talk;
    const last = before.at(-1);
    const turns =
      said === null && last
        ? [...before.slice(0, -1), resumed(last, sending.model)]
        : [...before, begun(said ?? "", sending.model)];
    this.proposals.goesOn();
    this.become({
      talk: { ...talk, turns, doing: "answering" },
      draft: said === null ? draft : "",
      trouble: null,
    });
    const asked = {
      conversation: name,
      model: sending.model,
      said,
      agreed: sending.fingerprint ?? "",
      leave_out: leftOut(sending),
      letters: this.#agreedLetters(talk),
      keys: placesOf(sending),
    };
    const got = await this.#calls.turn(asked, (event) => this.#hear(name, event));
    this.proposals.shown();
    if (this.state.talk?.name !== name) return;
    const trouble = troubleOf(got);
    if (trouble) {
      // Nothing was sent, so nothing was said. It is there to be sent again, before what was typed since.
      const typed = [said, this.state.draft].filter((one) => one).join("\n\n");
      this.#talks({ turns: before, doing: null });
      this.become({ trouble: { ...trouble, isBack: said !== null }, draft: typed });
      return;
    }
    this.#talks({
      turns: this.#lastTurn((turn) => ({ ...turn, ended: endingOf(got) })),
      doing: null,
    });
  }

  readonly stop = (): void => {
    const { talk } = this.state;
    if (talk?.doing !== "answering") return;
    this.#talks({ doing: "stopping" });
    this.#calls.stop(talk.name);
  };

  /** Ends the conversation and asks what another one, with the same model, would send. */
  readonly fresh = async (): Promise<void> => {
    const { talk } = this.state;
    if (!talk || talk.doing) return;
    this.#end();
    this.become({ talk: null });
    await this.#ask(talk.sending.model, leftOut(talk.sending));
  };

  /** Lets the assistant read a letter. To be called on the person's own yes to it, and by nothing else. */
  yesToLetter(letter: Letter): void {
    if (letter.fingerprint !== null) this.become({ agreed: [...this.state.agreed, letter] });
  }

  /** Whether the person let the assistant read this letter. */
  isAgreed({ fingerprint }: Letter): boolean {
    return fingerprint !== null && this.state.agreed.some((one) => one.fingerprint === fingerprint);
  }

  /** The letters as they are known before the engine has said them for this model: those of the
   * conversation there is, or else those the person agreed to. A yes to one is for whoever is sent it, on
   * their terms, whichever of their models reads it. A turn that begins before the engine has said more
   * would go without a letter that the conversation has read, and be refused for it. */
  #lettersFor({ to, model }: Sending, talk?: Talk): Letter[] {
    const isSent = (one: { to: To }) => JSON.stringify(one.to) === JSON.stringify(to);
    const known = talk && isSent(talk.sending) ? talk.letters : null;
    return (known ?? this.state.agreed.filter(isSent)).map((one) => ({ ...one, model }));
  }

  #agreedLetters({ letters }: Talk): { round: number; agreed: string }[] {
    return (letters ?? []).flatMap((one) =>
      one.fingerprint !== null && this.isAgreed(one)
        ? [{ round: one.round, agreed: one.fingerprint }]
        : [],
    );
  }

  /** Reads which rounds of review there are, and what the person is asked about the letter of each. A yes
   * given to one holds as long as what stands for it is the same. Where the engine does not say, what was
   * known before holds. */
  async #lookForLetters(): Promise<void> {
    const { folder, talk } = this.state;
    if (folder === null || !talk) return;
    const { name, sending } = talk;
    const job = { command: "respond", values: { json: true }, folder };
    const outcome = await this.#turns.own(
      job,
      () => {},
      () => {},
    ).ended;
    const rounds = outcome.kind === "done" ? roundsOf(outcome.json) : null;
    const got = await Promise.all(
      (rounds ?? []).map((round) => this.#calls.askLetter(folder, sending.model, round)),
    );
    const now = this.state.talk;
    if (now?.name !== name || now.sending !== sending) return;
    const letters = got.flatMap((one) => (one.kind === "given" ? [one.value] : []));
    const isSaid = rounds?.length === letters.length;
    const before = now.letters?.length ? now.letters : null;
    this.#talks({ letters: isSaid ? letters : before });
  }

  #hear(name: string, event: TurnEvent): void {
    if (this.state.talk?.name !== name) return;
    const proposal = event.event === "tool-answered" ? event.proposal : null;
    if (proposal !== null && proposal !== "unreadable") this.proposals.comes(name, proposal);
    this.#talks({ turns: this.#lastTurn((turn) => heard(turn, event)) });
  }

  #lastTurn(change: (turn: Turn) => Turn): Turn[] {
    const turns = this.state.talk?.turns ?? [];
    return turns.map((one, at) => (at === turns.length - 1 ? change(one) : one));
  }

  #talks(change: Partial<Talk>): void {
    const { talk } = this.state;
    if (talk) this.become({ talk: { ...talk, ...change } });
  }

  /** Has the engine forget the conversation, where there is one that it holds. */
  #end(): void {
    const { talk } = this.state;
    if (!talk) return;
    this.proposals.forget(talk.name);
    if (!talk.over) this.#calls.end(talk.name);
  }
}

/** What the person left out. What the custodian keeps back is not theirs to say. */
const leftOut = ({ left_out }: Sending): string[] =>
  left_out.filter((one) => one.by === "person").map((one) => one.kind);

/** Where the key is kept of whoever is sent it. */
const placesOf = ({ to: { key, base_url } }: Pick<Sending, "to">) =>
  key ? [{ variable: key.variable, address: base_url }] : [];

/** Why nothing was sent, where nothing was. */
function troubleOf(got: Got<Ended>): Trouble | null {
  if (got.kind !== "given") return isUnsent(got) ? { kind: "not-given", got } : null;
  const { how, kind, why } = got.value;
  return how === "refused" ? { kind: "refused", reason: kind, why } : null;
}

function endingOf(got: Got<Ended>): Ending {
  if (got.kind === "given") return got.value;
  if (got.kind === "lost") return { how: "lost" };
  return { how: "not-known", why: got.kind === "refused" ? got.said : "" };
}
