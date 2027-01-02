// What the engine says of how AI was used in a paper, in the shape of its schema `ai-use` at 0.2.580,
// and an engine that says it when the test lets it.

import type { AiUse, Declaration, OnRecord } from "../../src/ai-use/told.ts";
import type { Command } from "../../src/engine/capabilities.ts";
import type { Job, JobEvent, Outcome } from "../../src/engine/client.ts";
import type { ProjectState } from "../../src/project/project.ts";
import { command } from "./shell.ts";

export const ROOT = "C:/papers/論文";

/** The engine's `declare`, with the arguments its effect is about. */
export const DECLARES: Command = {
  ...command("declare", "record an author's word for which AI tools were used"),
  effects: [
    {
      kind: "act",
      says: "Records an author's word for which AI tools were used, in their name. Only that person can say so.",
      when: [],
      unless: [],
      yes: null,
    },
  ],
  undeclared: [],
};

export const READING: OnRecord = {
  provider: "mistral",
  model: "large-latest",
  reported: "large-2611",
  record: "review/round-1/methods.mistral.yaml",
  number: 1,
  on: "2026-12-01",
  taken: 2,
};

const kind = (name: string, title: string, records: OnRecord[] = []) => ({
  kind: name,
  title,
  did: `did what ${name} says`,
  records,
});

/** The kinds the engine has, one of them with a record. */
export const KINDS = [
  kind("manuscript-reading", "Readings of the manuscript", [READING]),
  kind("plan-reading", "Readings of the analysis plan"),
  kind("figure-reading", "Readings of a figure"),
];

export const PURPOSES = [
  { purpose: "drafting", says: "drafting the text" },
  { purpose: "editing", says: "editing the text" },
  { purpose: "other", says: "something else" },
];

export const CHAT = {
  tool: "A chat, version 5",
  provider: "Its maker",
  purpose: "editing",
  what: "suggested shorter wording, which we checked",
};
export const HELPER = {
  tool: "A code assistant",
  provider: null,
  purpose: "other",
  what: "wrote a script, which we ran again",
};

export const DECLARED: Declaration = {
  declared_by: "Ada Example",
  declared_on: "2026-12-20",
  reviewed: false,
  uses: [CHAT, HELPER],
};

const print = (digit: string) => digit.repeat(64);

/** A paper with one record, and nothing declared. */
export const NOTHING_SAID: AiUse = {
  project: ROOT,
  kinds: KINDS,
  declaration: null,
  unread: [],
  authors: ["Ada Example", "Blaise Sample"],
  purposes: PURPOSES,
  statement: {
    text: null,
    why: "authors.yaml declares nothing under `ai_use`: nothing is stated for the authors",
    written: "{{statement.ai_use}}",
    placed_in: [],
  },
  fingerprint: print("a"),
};
export const STATEMENT = "A chat, version 5 (Its maker) was used for editing the text.";
/** The same once two uses are declared. */
export const ALL_SAID: AiUse = {
  ...NOTHING_SAID,
  declaration: DECLARED,
  statement: { ...NOTHING_SAID.statement, text: STATEMENT, why: null },
  fingerprint: print("b"),
};

export const done = (json: unknown = null, exit = 0): Outcome => ({
  kind: "done",
  exit,
  line: [],
  json,
});
export const says = (told: AiUse) => done({ schema: "manuscript-guard/ai-use/1", ...told });

/** Lets what waits for a promise go on. */
export const settled = () => new Promise((resolve) => setTimeout(resolve));

/** An engine that holds each job until the test ends it. */
export function engine() {
  const jobs: {
    job: Job;
    own: boolean;
    /** Whether it was asked to stop, which it does when the test ends it so. */
    isStopped: boolean;
    say: (event: JobEvent) => void;
    end: (how: Outcome, said?: string) => void;
  }[] = [];
  const start = (own: boolean) => (job: Job, on: (event: JobEvent) => void) => {
    const { promise, resolve } = Promise.withResolvers<Outcome>();
    const end = (how: Outcome, said = "") => {
      if (said) on({ kind: "output", stream: "stderr", text: said });
      resolve(how);
    };
    const begun = { job, own, isStopped: false, say: on, end };
    jobs.push(begun);
    return {
      ended: promise,
      stop: () => {
        begun.isStopped = true;
      },
    };
  };
  /** Ends the last one begun. */
  const ends = (how: Outcome, said?: string) => {
    jobs.at(-1)?.end(how, said);
    return settled();
  };
  return { jobs, ends, turns: { run: start(false), own: start(true) } };
}

/** The project that is open, whose files change when the test says so. */
export function project() {
  const watchers = new Set<() => void>();
  let state = { changes: 0, changing: false } as ProjectState;
  return {
    get state() {
      return state;
    },
    get watched() {
      return watchers.size;
    },
    subscribe: (told: () => void) => {
      watchers.add(told);
      return () => watchers.delete(told);
    },
    becomes(change: Partial<ProjectState>) {
      state = { ...state, ...change };
      for (const told of watchers) told();
      return settled();
    },
  };
}
