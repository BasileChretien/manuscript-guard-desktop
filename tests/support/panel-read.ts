// A paper that a model of the lab's own has read, as the engine files it.

import { join } from "node:path";
import type { PinnedEngine } from "../../scripts/pinned-engine.ts";
import { Panel } from "../../src/panel/panel.ts";
import { Turns } from "../../src/project/turns.ts";
import { Providers } from "../../src/settings/providers.ts";
import { StandInKeys } from "./keys.ts";
import { type Lab, VARIABLE } from "./lab.ts";
import { StandInStore } from "./letters.ts";

const KEY = "invented-key-of-nobody";

/** Has the paper read by the model that its panel names, and gives the file of the reading. */
export async function readPaper(
  lab: Lab,
  { client }: PinnedEngine,
): Promise<{ turns: Turns; file: string }> {
  lab.panel("lab/a-model");
  const keys = new StandInKeys();
  await keys.keep({ variable: VARIABLE, address: lab.address }, KEY);
  const run: PinnedEngine["client"]["run"] = (job, on) => {
    const given = job.keys?.map((one) => ({ ...one, key: KEY }));
    return client.run({ ...job, ...(given && { keys: given }) }, on);
  };
  const turns = new Turns({ run });
  const panel = new Panel(turns, new Providers(turns, keys), new StandInStore());
  await panel.look(lab.folder);
  await panel.send();
  const [round] = panel.wrote.state.told?.rounds ?? [];
  const file = round?.reviewers[0]?.readings[0]?.file;
  if (file === undefined) throw new Error("the paper was not read");
  return { turns, file: join(lab.folder, file) };
}
