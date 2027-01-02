// Whose job goes first. The engine runs one job at a time in a paper, and the app starts some by
// itself, when a file of the project changes. What the person starts stops the app's own, and goes
// once the engine has said that it ended. The app's own waits until nothing of the person's runs, nor
// one of its own that is still being stopped.

import type { EngineClient, Job, JobEvent, Outcome, RunningJob } from "../engine/client.ts";

type Engine = Pick<EngineClient, "run">;
type On = (event: JobEvent) => void;

export class Turns {
  readonly #engine: Engine;
  /** The app's own job, once it runs. */
  #own: RunningJob | null = null;
  /** What the person started, running or waiting for its turn. */
  readonly #theirs = new Set<Promise<Outcome>>();

  constructor(engine: Engine) {
    this.#engine = engine;
  }

  /** Runs what the person started. */
  readonly run = (job: Job, on: On): RunningJob => {
    this.#own?.stop();
    const running = inTurn(
      () => this.#own?.ended ?? null,
      () => this.#engine.run(job, on),
    );
    this.#theirs.add(running.ended);
    void running.ended.then(() => this.#theirs.delete(running.ended));
    return running;
  };

  /** Runs what the person started and can take an hour, as a model's reading does. Nothing waits for it, and
   * nothing is stopped for it: the engine runs it beside what is done in another paper. */
  readonly beside = (job: Job, on: On): RunningJob => this.#engine.run(job, on);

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

/** A job that starts once there is nothing to wait for, and can be stopped before it does. */
function inTurn(wait: () => Promise<unknown> | null, start: () => RunningJob): RunningJob {
  const { promise: ended, resolve } = Promise.withResolvers<Outcome>();
  let job: RunningJob | null = null;
  let stopped = false;
  const go = () => {
    if (stopped) return;
    // Asked again each time: something else may have begun meanwhile.
    const first = wait();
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
      resolve({ kind: "stopped" });
    },
  };
}
