import { spawnSync } from "node:child_process";
import { join } from "node:path";

/** The one that `npm run package` puts in the package. */
const LAID_OUT = join(import.meta.dirname, "../../engine/runtime/pandoc/pandoc.exe");

/** Whether this computer has the program the engine makes a Word file with. The package brings its own,
 * and GitHub's computers have none. */
export const HAS_PANDOC = spawnSync("pandoc", ["--version"]).status === 0;

/** Whether the app that a test drives can make a Word file. The one that is installed can on any computer. */
export const APP_HAS_PANDOC = Boolean(process.env.APP_PROGRAM) || HAS_PANDOC;

/** Makes a Word file for a test, where the computer may have no pandoc but the package's. */
export function makeWordFile(path: string, markdown: string): void {
  const pandoc = HAS_PANDOC ? "pandoc" : LAID_OUT;
  const asked = ["-f", "markdown", "-o", path];
  const { status, stderr, error } = spawnSync(pandoc, asked, {
    input: markdown,
    encoding: "utf-8",
  });
  if (status !== 0) throw error ?? new Error(`pandoc made no Word file: ${stderr}`);
}
