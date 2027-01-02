// Whose job goes first. The engine runs one job at a time in a paper, and the app starts some by
// itself, when a file of the project changes. What the person starts stops the app's own, and goes
// once the engine has said that it ended. The app's own waits until nothing of the person's runs, nor
// one of its own that is still being stopped. What a page reads as the person comes to it is short, and
// a page can read several things: they go one after the other, and what the person then starts in the same
// paper goes after them, where the engine would refuse it. A reading can itself wait for an agent's tool,
// with no limit: what comes behind it in the same paper is told so, the app's own too, and what the person
// starts in another paper does not wait.

import { isWithin } from "../commands/paths.ts";
import type { EngineClient, Job, JobEvent, Outcome, RunningJob } from "../engine/client.ts";

type Engine = Pick<EngineClient, "run">;
type On = (event: JobEvent) => void;

/** A job that others can wait for. */
interface Before extends RunningJob {
  job: Job;
  /** Tells this whenever the job waits for an agent's tool, and when it no longer does. */
  tells: (on: On) => void;
}

export class Turns {
  readonly #engine: Engine;
  /** The app's own job, once it runs. */
  #own: Before | null = null;
  /** What the person started, running or waiting for its turn. */
  readonly #theirs = new Set<Before>();
  /** What of it is read for a page, in order. */
  readonly #looks = new Set<Before>();

  constructor(engine: Engine) {
    this.#engine = engine;
  }

  /** Runs what the person started. */
  readonly run = (job: Job, on: On): RunningJob =>
    this.#first(job, on, () => this.#looksIn(job).at(-1));

  /** Reads what a page shows, since the person came to it or asked. */
  readonly look = (job: Job, on: On): RunningJob => {
    const before = this.#looksIn(job);
    const look = this.#first(job, on, () => before.findLast((one) => this.#looks.has(one)));
    this.#looks.add(look);
    void look.ended.then(() => this.#looks.delete(look));
    return look;
  };

  /** What is read of the paper this is of. */
  #looksIn(job: Job): Before[] {
    return [...this.#looks].filter((one) => isOfPaper(job, one.job));
  }

  /** Runs it in the place of the app's own, once there is nothing else it waits for. `last` is the last
   * reading it goes after, which itself goes after those before. */
  #first(job: Job, on: On, last: () => Before | undefined): Before {
    this.#own?.stop();
    const told = new Waits();
    const hears = (event: JobEvent) => {
      told.hear(event);
      on(event);
    };
    const running = inTurn(
      (isWaiting) =>
        this.#own?.ended ??
        after([last()], (event) => {
          if (isWaiting()) hears(event);
        }),
      () => this.#engine.run(job, hears),
    );
    const one: Before = { ...running, job, tells: told.tells };
    this.#theirs.add(one);
    void running.ended.then(() => {
      this.#theirs.delete(one);
      told.end();
    });
    return one;
  }

  /** Runs what the app starts by itself, one at a time, and tells when it begins: once more where it
   * then waited for an agent's tool. Where what it goes after in the same paper waits for one, it is told
   * so before it begins. It can end as stopped with nobody having asked for that. */
  readonly own = (job: Job, on: On, begun: () => void): RunningJob =>
    inTurn(
      (isWaiting) =>
        after(this.#theirs.size > 0 ? [...this.#theirs] : [this.#own ?? undefined], (event, of) => {
          if (isWaiting() && isOfPaper(job, of)) on(event);
        }),
      () => {
        begun();
        const told = new Waits();
        const running = this.#engine.run(job, (event) => {
          if (event.kind === "begun") begun();
          told.hear(event);
          on(event);
        });
        this.#own = { ...running, job, tells: told.tells };
        void running.ended.then(() => {
          this.#own = null;
          told.end();
        });
        return running;
      },
    );
}

/** Whether a job is of the paper that the other is of. A folder in a paper's own is of that paper to the
 * engine. */
const isOfPaper = ({ folder }: Job, other: Job): boolean =>
  folder !== undefined && other.folder !== undefined && isWithin(folder, other.folder);

/** Waits for all of these, and is told which tool of an agent each waits for. */
function after(
  all: readonly (Before | undefined)[],
  on: (event: JobEvent, of: Job) => void,
): Promise<unknown> | null {
  const before = all.filter((one) => one !== undefined);
  for (const { job, tells } of before) tells((event) => on(event, job));
  return before.length > 0 ? Promise.all(before.map(({ ended }) => ended)) : null;
}

/** Whether a job waits for an agent's tool, as others are told who wait for the job. */
class Waits {
  readonly #told: On[] = [];
  #waiting: JobEvent | null = null;

  readonly hear = (event: JobEvent): void => {
    if (event.kind !== "waiting" && event.kind !== "begun") return;
    this.#waiting = event.kind === "waiting" ? event : null;
    for (const on of this.#told) on(event);
  };

  readonly tells = (on: On): void => {
    const waiting = this.#waiting;
    this.#told.push(on);
    // Not before who asks has its job in hand.
    if (waiting) queueMicrotask(() => on(waiting));
  };

  /** It can end without having begun. */
  end(): void {
    if (this.#waiting) this.hear({ kind: "begun" });
  }
}

/** A job that starts once there is nothing to wait for, and can be stopped before it does. */
function inTurn(
  wait: (isWaiting: () => boolean) => Promise<unknown> | null,
  start: () => RunningJob,
): RunningJob {
  const { promise: ended, resolve } = Promise.withResolvers<Outcome>();
  let job: RunningJob | null = null;
  let stopped = false;
  const isWaiting = () => !stopped && job === null;
  const go = () => {
    if (stopped) return;
    // Asked again each time: something else may have begun meanwhile.
    const first = wait(isWaiting);
    if (first) {
      void first.then(go);
      return;
    }
    job = start();
    resolve(job.ended);
  };
  go();
  return {
    ended,
    stop: () => {
      if (job) return job.stop();
      stopped = true;
      resolve({ kind: "stopped", isUnbegun: true });
    },
  };
}
