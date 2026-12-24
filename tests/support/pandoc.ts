import { spawnSync } from "node:child_process";

/** Whether this computer has the program the engine makes a Word file with. The package brings its own,
 * and GitHub's computers have none. */
export const HAS_PANDOC = spawnSync("pandoc", ["--version"]).status === 0;
