// An analysis of nobody's data, and the works a paper cites, for a paper of the tests' own: its results
// are written by the pinned engine's own emitter, as those of a real paper are.

import { once } from "node:events";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { startPython } from "../../scripts/pinned-engine.ts";

const SCRIPT = `
from manuscript_guard.emit import Emitter

em = Emitter(__file__, ci_level="95%")
with em.step("model"):
    mean = 63.42
em.value("age.mean", mean, digits=1, unit="years")
em.interval("ror", 3.8439, 2.1032, 7.0210, digits=2)
em.table("baseline", ["Group", "n"], [["All", em.cell("{}", 120)]], caption="Who took part")
em.write()
`;
const REFERENCES = `@article{smith2020,
  author = {Smith, Ann and Ito, Ken}, title = {On visits}, year = {2020}, journal = {Invented}
}
@article{tanaka2021,
  author = {M{\\"u}ller, Bo and Tanaka, Aki and Doe, Jo}, title = {On ages}, year = {2021}
}
@article{doi:10.1016/S0140-6736(20)30183-5,
  author = {Huang, Wei}, title = {On features}, year = {2020}
}
`;

/** Gives the paper in this folder results and references. */
export async function analysed(paper: string): Promise<void> {
  for (const folder of ["analysis", "literature"]) {
    mkdirSync(join(paper, folder), { recursive: true });
  }
  writeFileSync(join(paper, "literature", "references.bib"), REFERENCES);
  const script = join(paper, "analysis", "01_main.py");
  writeFileSync(script, SCRIPT);
  const analysis = startPython([script]);
  analysis.stderr.pipe(process.stderr);
  const [status] = await once(analysis, "exit");
  if (status !== 0) throw new Error(`the analysis ended with ${status}`);
}
