// A paper that another program works in, as the pinned engine marks it: an AI agent's tool, which a job
// waits for, or a command that the person started in another window, beside which a job is refused.

import { once } from "node:events";
import { startPython } from "../../scripts/pinned-engine.ts";

const HOLDS = `
import asyncio, sys
from pathlib import Path
from manuscript_guard import hold
from manuscript_guard.serve import jobs
async def main(folder, command, who):
    async with hold.of(jobs.folder_key(Path(folder).resolve()), command, who):
        print("held", flush=True)
        await asyncio.to_thread(sys.stdin.read)
asyncio.run(main(*sys.argv[1:]))
`;

/** Holds this paper's folder for `command` until what it gives is called. */
export async function inUse(
  folder: string,
  { command, by }: { command: string; by: "agent" | "person" },
): Promise<() => Promise<void>> {
  const python = startPython(["-X", "utf8", "-c", HOLDS, folder, command, by]);
  python.stderr.pipe(process.stderr);
  const ended = once(python, "exit");
  const first = await Promise.race([once(python.stdout, "data"), ended.then(() => null)]);
  if (first === null) throw new Error("the paper could not be held");
  return async () => {
    python.stdin.end();
    await ended;
  };
}
