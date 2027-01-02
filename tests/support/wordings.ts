// The wordings that a round of the panel asks for, as the engine gives them (its
// `review-suggestions-offered.schema.json`), with invented words. They are of the second round of
// `panel-rounds.ts`, and go in the text of `writing.ts`.

import type { Talked } from "../../src/engine/client.ts";
import { type ForWordings, Wordings } from "../../src/panel/wordings.ts";
import { Writing } from "../../src/write/writing.ts";
import { PROPOSAL } from "./proposed.ts";
import { editors, MAIN, noChecks, StandInFolder, StandInTexts } from "./writing.ts";

export const RECORD = "review/round-2/statistics.yaml";
export const PARAGRAPH = "At first we read all of it. We counted the reports, and then the cases.";
export const TEXT = `# Methods\n\n${PARAGRAPH}\n\nNothing else was done.\n`;

/** A wording of the point s1, whose old words stand in the text. */
export const ASKED = {
  ...{ file: RECORD, reviewer: "statistics", reader: "mistral/large", author: "a model" },
  ...{ id: "s1", place: 1, severity: "minor", finding: "Say how the reports were counted." },
  ...{ answered: false, edit: 1, of: 1, old: "We counted", new: "Two of us counted" },
  ...{ state: "stands", passage: "We counted", why: null, findings: [] as object[] },
  places: [{ file: MAIN, line: 3, col: 29, last_col: 38, section: "Methods" }] as object[],
};

/** What would be written of it, with two differences. */
export const CHANGE = {
  ...PROPOSAL,
  proposal: "a1b2c3d4e5f60718",
  passage: "We counted",
  words: "Two of us counted",
  parts: [
    { was: "We", now: "Two of us" },
    { was: " counted", now: " counted" },
  ] as object[],
  why: ASKED.finding,
};

interface Given {
  suggestions?: object[];
  left_out?: object[];
  proposals?: object[];
  round?: number | null;
}

/** What the engine answers: the one wording, which can be put in, unless the test gives others. */
export const offering = ({
  suggestions = [ASKED],
  left_out = [],
  proposals = [{ suggestion: 1, change: CHANGE }],
  round = 2,
}: Given = {}) => ({
  suggestions: { schema: "manuscript-guard/review-suggestions/1", round, suggestions, left_out },
  proposals,
});

/** The same, where the wording cannot be put in. */
export const noPlace = (given: object = {}) =>
  offering({
    suggestions: [
      {
        ...ASKED,
        ...{ state: "no-place", places: [], passage: null },
        why: { code: "not-in-text", says: "The text has these words nowhere." },
        ...given,
      },
    ],
    proposals: [],
  });

export const given = (value: unknown): Talked => ({ kind: "given", value });
export const not = (code: number, data: unknown = null): Talked => ({
  ...{ kind: "refused", code, said: "the engine says why", data },
});

const later = () => new Promise<void>((then) => setTimeout(then));

/** An engine that is asked for wordings and given the answers to them, one request at a time. */
export class StandInOffers {
  readonly asked: { request: string; params: Record<string, unknown> }[] = [];
  readonly #waiting: ((answer: Talked) => void)[] = [];

  readonly talk = (request: string, params: object): Promise<Talked> => {
    this.asked.push({ request, params: { ...params } });
    const { promise, resolve } = Promise.withResolvers<Talked>();
    this.#waiting.push(resolve);
    return promise;
  };

  get names(): string[] {
    return this.asked.map(({ request }) => request);
  }

  /** Answers the last that was asked. */
  async answers(answer: Talked): Promise<void> {
    await later();
    const last = this.#waiting.pop();
    if (!last) throw new Error("nothing was asked");
    last(answer);
    await later();
  }
}

/** A text with the paragraph in it. */
export function wordedText(text = TEXT) {
  const texts = new StandInTexts();
  texts.files.set(MAIN, text);
  const { unsaved, aside } = new StandInFolder();
  const { edit, made } = editors();
  return { texts, made, writing: new Writing(texts, unsaved, aside, noChecks(), edit) };
}

/** What a panel is given for the wordings, over such a text. */
export function wordingParts(text = TEXT) {
  const engine = new StandInOffers();
  const its = wordedText(text);
  const parts: ForWordings = { engine, papers: (folder) => its.writing.of(folder) };
  /** Writes the change that was accepted in the file, and says so, as the engine does. */
  const writes = async (taken: { file: string; text: string; taken: string }) => {
    await later();
    its.texts.files.set(taken.file, taken.text);
    await engine.answers(given(taken));
  };
  return { ...its, engine, parts, writes };
}

/** The store by itself, beside a page that the test can have held. */
export function wordings(text = TEXT) {
  const { parts, ...its } = wordingParts(text);
  const told = { begins: 0, ended: [] as string[], isHeld: false };
  const store = new Wordings({
    ...parts,
    isHeld: () => told.isHeld,
    begins: () => {
      told.begins += 1;
    },
    ended: (folder) => told.ended.push(folder),
  });
  return { ...its, told, store };
}
