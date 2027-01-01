// A paper whose analysis read data of each kind: two inputs that it says nothing of, one that it declares
// invented and one that it declares restricted. All of them are invented.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { python, readyPaper } from "./ready-paper.ts";

const SCRIPT = `from manuscript_guard.emit import Emitter

em = Emitter(__file__)
em.add_input("data/ages.csv")
em.add_input("data/codes.txt")
em.add_input("data/made-up.csv", synthetic=True)
em.add_input("data/register.csv", restricted=True)
with em.step("mean"):
    mean = 63.42
em.value("age.mean", mean, digits=1, unit="years")
em.write()
`;
const DATA = ["ages.csv", "codes.txt", "made-up.csv", "register.csv"];

/** Makes such a paper in this folder. It has no licence file, without which no file is made of it. */
export async function paperWithData(folder: string): Promise<void> {
  await readyPaper(folder);
  mkdirSync(join(folder, "data"), { recursive: true });
  for (const name of DATA) writeFileSync(join(folder, "data", name), `age\n63\n# ${name}\n`);
  const script = join(folder, "analysis", "01_main.py");
  writeFileSync(script, SCRIPT);
  await python([script]);
}
