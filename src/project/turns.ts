// Whose job goes first. The engine runs one job at a time in a paper, and the app starts some by
// itself, when a file of the project changes. What the person starts stops the app's own, and goes
// once the engine has said that it ended. The app's own waits until nothing of the person's runs, nor
// one of its own that is still being stopped. What a page reads as the person comes to it is short, and
// a page can read several things: they go one after the other, and what the person then starts in the same
// paper goes after them, where the engine would refuse it. A reading can itself wait for an agent's tool,
// with no limit: what the person starts behind it is told so, and in another paper it does not wait.

import { isWithin } from "../commands/paths.ts";
import type { EngineClient, Job, JobEvent, Outcome, RunningJob } from "../engine/client.ts";

type Engine = Pick<EngineClient, "run">;
type On = (event: JobEvent) => void;

/** Something that is read for a page. */
interface Look {
  job: Job;
  ended: Promise<Outcome>;
  /** Tells this whenever the reading waits for an agent's tool, and when it no longer does. */
  tells: (on: On) => void;
}

export class Turns {
  readonly #engine: Engine;
  /** The app's own job, once it runs. */
  #own: RunningJob | null = null;
  /** What the person started, running or waiting for its turn. */
  readonly #theirs = new Set<Promise<Outcome>>();
  /** What is read for a page, in order. */
  readonly #looks = new Set<Look>();

  constructor(engine: Engine) {
    this.#engine = engine;
  }

  /** Runs what the person started. */
  readonly run = (job: Job, on: On): RunningJob =>
    this.#first(job, on, () => this.#looksIn(job).at(-1));

  /** Reads what a page shows, since the person came to it or asked. */
  readonly look = (job: Job, on: On): RunningJob => {
    const before = this.#looksIn(job);
    const told = new Waits();
    const running = this.#first(
      job,
      (event) => {
        told.hear(event);
        on(event);
      },
      () => before.findLast((one) => this.#looks.has(one)),
    );
    const look: Look = { job, ended: running.ended, tells: told.tells };
    this.#looks.add(look);
    void running.ended.then(() => {
      this.#looks.delete(look);
      told.end();
    });
    return running;
  };

  /** What is read of the paper this is of. A folder in a paper's own is of that paper to the engine. */
  #looksIn({ folder }: Job): Look[] {
    return [...this.#looks].filter(
      ({ job }) => folder !== undefined && job.folder !== undefined && isWithin(folder, job.folder),
    );
  }

  /** Runs it in the place of the app's own, once there is nothing else it waits for. `last` is the last
   * reading it goes after, which itself goes after those before. */
  #first(job: Job, on: On, last: () => Look | undefined): RunningJob {
    this.#own?.stop();
    const running = inTurn(
      (isWaiting) =>
        this.#own?.ended ??
        after(last(), (event) => {
          if (isWaiting()) on(event);
        }),
      () => this.#engine.run(job, on),
    );
    this.#theirs.add(running.ended);
    void running.ended.then(() => this.#theirs.delete(running.ended));
    return running;
  }

  /** Runs what the app starts by itself, one at a time, and tells when it begins: once more where it
   * then waited for an agent's tool. It can end as stopped with nobody having asked for that. */
  readonly own = (job: Job, on: On, begun: () => void): RunningJob =>
    inTurn(
      () => (this.#theirs.size > 0 ? Promise.all(this.#theirs) : (this.#own?.ended ?? null)),
      () => {
        begun();
        const running = this.#engine.run(job, (event) => {
          if (event.kind === "begun") begun();
          on(event);
        });
        this.#own = running;
        void running.ended.then(() => {
          this.#own = null;
        });
        return running;
      },
    );
}

/** Waits for what is read, and is told which tool of an agent that waits for. */
function after(look: Look | undefined, on: On): Promise<unknown> | null {
  look?.tells(on);
  return look?.ended ?? null;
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
