// When what the readers wrote is read by itself: after a run that can have filed something of theirs,
// and never while something else of the page runs.

import { expect, test } from "vitest";
import type { Job, JobEvent, Outcome } from "../../src/engine/client.ts";
import { Panel } from "../../src/panel/panel.ts";
import { Wrote } from "../../src/panel/wrote.ts";
import { Turns } from "../../src/project/turns.ts";
import { Providers } from "../../src/settings/providers.ts";
import { StandInKeys } from "../support/keys.ts";
import { StandInStore } from "../support/letters.ts";
import { TOLD } from "../support/panel-rounds.ts";
import { SENDING } from "../support/sending.ts";

const FOLDER = "C:/papers/論文";
const done = (json: unknown, exit = 0): Outcome => ({ kind: "done", exit, line: [], json });

/** An engine that ends each job as `ends` says. */
function engine(ends: (values: Job["values"]) => Outcome, said = "") {
  const jobs: Job["values"][] = [];
  const run = (job: Job, on: (event: JobEvent) => void) => {
    jobs.push(job.values);
    if (said !== "") on({ kind: "output", stream: "stderr", text: said } as JobEvent);
    return { ended: Promise.resolve(ends(job.values)), stop: () => {} };
  };
  return { jobs, run };
}

/** A panel that was shown what it would send, with nothing in the way of it, and has the yes. */
async function sent(ending: Outcome, design = false, asked?: number) {
  const sending = { ...SENDING, design, to: [], stops: [] };
  const { jobs, run } = engine((values) => {
    if (values.dry_run) return done(sending);
    return values.yes ? ending : done(TOLD);
  });
  const panel = new Panel(
    new Turns({ run }),
    new Providers({ run }, new StandInKeys()),
    new StandInStore(),
  );
  panel.choose({ design });
  await panel.look(FOLDER, asked);
  await panel.send();
  return { panel, jobs };
}
const READ = { json: true };

test.each<Outcome>([done(null), done(null, 1), { kind: "stopped" }, { kind: "late" }])(
  "what they wrote is read once a run has ended as %j",
  async (ending) => {
    const { panel, jobs } = await sent(ending);
    expect(jobs.at(-1)).toEqual(READ);
    expect(panel.wrote.state).toMatchObject({ folder: FOLDER, failed: null });
    expect(panel.wrote.state.told?.rounds).toHaveLength(2);
  },
);

test.each<Outcome>([
  { kind: "lost" },
  { kind: "busy", command: "check", isElsewhere: false },
  // It waited for an agent's tool, and was stopped before it began.
  { kind: "stopped", isUnbegun: true },
  { kind: "refused", said: "no" },
])("it is not where nothing was sent, or nobody is there to say it: %j", async (ending) => {
  const { jobs } = await sent(ending);
  expect(jobs.at(-1)).toMatchObject({ yes: true });
});

test("nor once a plan was read, whose rounds are not among them", async () => {
  const { jobs } = await sent(done(null), true);
  expect(jobs.at(-1)).toMatchObject({ yes: true, design: true });
});

test("a round is named only where the person asked about one", async () => {
  expect((await sent(done(null))).jobs[0]).not.toHaveProperty("round");
  expect((await sent(done(null), false, 2)).jobs[0]).toMatchObject({ dry_run: true, round: 2 });
});

test("it is read once at a time, and while it is, nothing is asked for or sent", async () => {
  const { jobs, run } = engine((values) => done(values.dry_run ? { ...SENDING, to: [] } : TOLD));
  const panel = new Panel(
    new Turns({ run }),
    new Providers({ run }, new StandInKeys()),
    new StandInStore(),
  );
  await panel.look(FOLDER);
  const first = panel.wrote.look(FOLDER);
  expect(panel.held).toBe(true);
  await Promise.all([panel.wrote.look(FOLDER), panel.look(FOLDER), panel.send()]);
  await first;
  expect(jobs).toHaveLength(2);
  expect(panel.held).toBe(false);
});

test("why it could not be read is kept, in the engine's words", async () => {
  const { run } = engine(() => done(null, 2), "no paper is here\n");
  const wrote = new Wrote(new Turns({ run }), {
    isHeld: () => false,
    enters: async () => {},
    heard: () => {},
  });
  await wrote.look(FOLDER);
  expect(wrote.state).toMatchObject({ told: null, failed: { said: "no paper is here\n" } });
});
