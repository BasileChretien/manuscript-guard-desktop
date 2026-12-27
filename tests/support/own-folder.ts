// Where the app a test drives keeps what is its own: the text that was not saved, for one.

import { readdirSync } from "node:fs";
import { join } from "node:path";
import { TESTERS } from "../../scripts/package-manifest.ts";
import app from "../../src-tauri/tauri.conf.json" with { type: "json" };

/** The build for the tests keeps it in the folder it is given in MANUSCRIPT_GUARD_SETTINGS. The app
 * that is installed takes no folder from anyone, and Windows puts what it writes under AppData in the
 * private folder of its package. */
export function ownFolder(given: string): string {
  if (process.env.APP_PROGRAM === undefined) return given;
  const packages = join(process.env.LOCALAPPDATA ?? "", "Packages");
  const installed = readdirSync(packages).find((one) => one.startsWith(`${TESTERS.name}_`));
  if (installed === undefined) throw new Error(`no package ${TESTERS.name} in ${packages}`);
  return join(packages, installed, "LocalCache", "Local", app.identifier);
}
