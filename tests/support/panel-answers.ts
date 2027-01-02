// The panel's store in a test, with an engine whose jobs the test ends, and what it keeps of the answers.

import type { Job, JobEvent, Outcome } from "../../src/engine/client.ts";
import { Panel } from "../../src/panel/panel.ts";
import { type Answer, type Point, pointsOf, type Told } from "../../src/panel/told.ts";
import { Turns } from "../../src/project/turns.ts";
import type { ProjectStore } from "../../src/respond/kept-text.ts";
import { Providers } from "../../src/settings/providers.ts";
import { StandInKeys } from "./keys.ts";
import { StandInStore } from "./letters.ts";
import { panelParts } from "./panel-parts.ts";
import { digest, TOLD } from "./panel-rounds.ts";

export const FOLDER = "C:/papers/論文";
export const FILE = "review/round-2/statistics.yaml";
export const done = (json: unknown, exit = 0): Outcome => ({ kind: "done", exit, line: [], json });
export const settled = () => new Promise((then) => setTimeout(then));

export const ANSWER: Answer = {
  resolution: "Two of us counted.",
  resolved_on: "2026-12-31",
  overridden: null,
  overridden_by: null,
};
export const written = (given: object = {}) => ({
  schema: "manuscript-guard/review-answer/1",
  ...{ file: FILE, digest: digest("c"), id: "s1", place: 1, changed: true },
  ...{ answer: ANSWER, instead: null },
  ...given,
});
export const AUTHORS = {
  schema: "manuscript-guard/approve/1",
  authors: [
    { name: "Ada Example", as: "0000-0002-1825-0097" },
    { name: "Li Wei", as: null },
  ],
};

/** An engine whose jobs the test ends, one by one, and one job at a time. */
export function engine() {
  const jobs: (Job & { say: (text: string) => void; end: (outcome: Outcome) => void })[] = [];
  const run = (job: Job, on: (event: JobEvent) => void) => {
    const { promise: ended, resolve: end } = Promise.withResolvers<Outcome>();
    const say = (text: string) => on({ kind: "output", stream: "stderr", text } as JobEvent);
    jobs.push({ ...job, say, end });
    return { ended, stop: () => end({ kind: "stopped" }) };
  };
  const last = () => {
    const job = jobs.at(-1);
    if (!job) throw new Error("nothing was run");
    return job;
  };
  /** Ends the last job, once it is there. */
  const ends = async (outcome: Outcome, said = "") => {
    await settled();
    if (said !== "") last().say(said);
    last().end(outcome);
    await settled();
  };
  return { run, jobs, last, ends };
}

/** The panel of an engine, with no key and nothing kept but what `store` has. */
export const panelOf = (
  turns: Pick<Turns, "run" | "own">,
  store: ProjectStore = new StandInStore(),
): Panel =>
  new Panel(turns, new Providers(turns, new StandInKeys()), panelParts({ answers: store }));

/** A page that has told what the readers wrote. */
export async function page(
  told: Told = TOLD,
  store: ProjectStore = new StandInStore(),
  /** Whether the test ends what the page asks for first. */
  { isWaiting = false } = {},
) {
  const stand = engine();
  const turns = new Turns(stand);
  const panel = panelOf(turns, store);
  const { answers, wrote } = panel;
  const looked = wrote.look(FOLDER);
  if (!isWaiting) {
    await stand.ends(done(told));
    await looked;
  }
  const point = (id: string, round = 1): Point => {
    const all = wrote.state.told?.rounds.flatMap((one) => pointsOf(one)) ?? [];
    const its = all.filter(({ raised, record }) =>
      record.file.includes(`round-${round + 1}/`) ? raised.id === id : false,
    );
    if (!its[0]) throw new Error(`no ${id}`);
    return its[0];
  };
  return { ...stand, panel, answers, wrote, looked, point };
}
