// The assistant's page, as the person comes to it in a project, with an engine that a test answers for.

import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AssistantScreen } from "../../src/assistant/AssistantScreen.tsx";
import { Assistant } from "../../src/assistant/assistant.ts";
import type { NotTaken } from "../../src/assistant/proposals.ts";
import type { Letter, Sending } from "../../src/engine/assistant.ts";
import type { Job, Outcome, Talked } from "../../src/engine/client.ts";
import type { Accepted } from "../../src/engine/proposed.ts";
import type { Reader } from "../../src/engine/providers.ts";
import type { ReadText } from "../../src/engine/texts.ts";
import { i18n } from "../../src/i18n/index.ts";
import { CLOSED, type ProjectState } from "../../src/project/project.ts";
import { Providers } from "../../src/settings/providers.ts";
import { Store } from "../../src/settings/store.ts";
import type { Led } from "../../src/write/open-text.ts";
import { ASSISTANT, SENDING, StandInEngine, settled } from "./assistant.ts";
import { MISTRAL, PROVIDERS, StandInKeys } from "./keys.ts";

export const FOLDER = "C:/papers/論文";
const KEY = "MISTRAL_API_KEY https://api.mistral.ai/v1";
export const LARGE: Reader = {
  reader: "mistral/large",
  provider: "mistral",
  model: "large",
  goes: "third-party",
  where: "a third party",
  terms: MISTRAL.terms,
};

export class StandInProject extends Store<ProjectState> {
  open(folder: string | null): void {
    this.become({ ...CLOSED, folder });
  }
}

/** The paper's text, with what a test says was typed and not saved. */
class StandInText extends Store<{ unsaved: string[]; fails: boolean }> {
  saves = 0;
  led = 0;

  constructor() {
    super({ unsaved: [], fails: false });
  }

  get unsaved(): string[] {
    return this.state.unsaved;
  }

  types(fails = false): void {
    this.become({ unsaved: ["manuscript/main.md"], fails });
  }

  save = async (): Promise<boolean> => {
    this.saves += 1;
    if (!this.state.fails) this.become({ unsaved: [] });
    return !this.state.fails;
  };

  toUnsaved = (): void => {
    this.led += 1;
  };

  readonly root = FOLDER;
  /** The words the person was led to, each with its file, and what they would take the place of. */
  readonly shows: [file: string, words: string, passage?: string][] = [];
  /** The changes that were made, to which they were led. */
  readonly made: [file: string, words: string][] = [];
  /** Whether it is known where they are. */
  knows: Led = "led";
  /** Why no change can go in the text now. */
  instead: NotTaken | null = null;

  lead = async (...words: [file: string, words: string, passage?: string]): Promise<Led> => {
    this.shows.push(words);
    return this.knows;
  };

  leadToMade = async (file: string, words: string): Promise<Led> => {
    this.made.push([file, words]);
    return this.knows;
  };

  take = async (_file: string, write: (typed: ReadText) => Promise<Accepted>) => {
    if (this.instead) return this.instead;
    const got = await write({ text: "We counted.", digest: "1" });
    if (got.kind === "taken") this.become({ unsaved: [] });
    return got;
  };
}

export const words = (key: string, given = {}) => i18n.t(`assistant.${key}` as "name", given);
const TOOLS = new Map(ASSISTANT.tools.map((one) => [one.name, one.title]));

interface Given {
  keys?: string[];
  /** The rounds of review the paper has. */
  rounds?: number[] | null;
  models?: Reader[];
  /** What the engine answers when it is asked for the models, where it does not say them. */
  unread?: Outcome;
}

export async function opened({ keys = [KEY], rounds = [], models = [LARGE], unread }: Given = {}) {
  const engine = new StandInEngine();
  const documents: Record<string, object | null> = {
    respond: rounds && {
      schema: "manuscript-guard/respond/1",
      rounds: rounds.map((round) => ({ round })),
    },
    review: { ...PROVIDERS, project: FOLDER, models },
  };
  const run = ({ command }: Job) => {
    const json = documents[command] ?? null;
    const done: Outcome = { kind: "done", exit: 0, line: [], json };
    const outcome = command === "review" && unread ? unread : done;
    return { ended: Promise.resolve(outcome), stop: () => {} };
  };
  const shell = new StandInKeys();
  for (const one of keys) shell.kept.set(one, "invented");
  const providers = new Providers({ run }, shell);
  const assistant = new Assistant(engine, { run, own: run }, providers);
  const project = new StandInProject(CLOSED);
  assistant.follow(project);
  project.open(FOLDER);
  const user = userEvent.setup();
  const went = { back: 0, write: 0 };
  const text = new StandInText();
  const page = (
    <AssistantScreen
      assistant={assistant}
      providers={providers}
      tools={TOOLS}
      text={text}
      write={() => {
        went.write += 1;
      }}
      back={() => {
        went.back += 1;
      }}
    />
  );
  const { unmount, container } = render(page);
  await act(settled);
  const press = async (name: string | RegExp) =>
    user.click(await screen.findByRole("button", { name }));
  const gives = (kind: string, value: unknown) => act(() => engine.gives(kind, value));
  const answers = (kind: string, answer: Talked) => act(() => engine.answers(kind, answer));
  /** The person chooses the paper's model, and the engine says what would be sent. */
  const asks = async (change: Partial<Sending> = {}) => {
    await press(words("choose.use_for", { model: LARGE.reader }));
    await gives("ask", { ...SENDING, ...change });
  };
  /** And they say yes. */
  const begins = async (change: Partial<Sending> = {}, letters: readonly Letter[] = []) => {
    await asks(change);
    await press(words("question.yes"));
    await gives("begin", { conversation: "5f0c" });
    for (const [at, value] of letters.entries()) {
      await act(async () => {
        engine.of("ask-letter")[at]?.answer({ kind: "given", value });
        await settled();
      });
    }
  };
  const field = () =>
    screen.getByRole<HTMLTextAreaElement>("textbox", { name: words("talk.message") });
  const says = async (text: string) => {
    await user.type(field(), text);
    await press(words("talk.send"));
  };
  const tells = (
    ...events: Parameters<NonNullable<ReturnType<typeof engine.of>[0]>["tell"]>[0][]
  ) =>
    act(async () => {
      for (const one of events) engine.of("turn").at(-1)?.tell(one);
    });
  const comes = () => render(page);
  return {
    ...{
      assistant,
      engine,
      project,
      shell,
      providers,
      user,
      went,
      text,
      container,
      unmount,
      comes,
    },
    ...{ press, gives, answers, asks, begins, field, says, tells },
  };
}
