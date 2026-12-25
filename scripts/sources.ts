// `npm run sources`: puts in release/source the exact source of pandoc and poppler, which are under
// the GPL, and beside it what their page is to say. It then says whether that page has them:
// docs/licences.md has the steps.

import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { archiveOf, pinsOf } from "./programs.ts";
import { notesOf, pageOf, sourcesOf, unpublished } from "./published-source.ts";

const ROOT = join(import.meta.dirname, "..");
const TO = join(ROOT, "release", "source");

const pins = pinsOf(readFileSync(join(ROOT, "engine", "programs.json"), "utf-8"));
rmSync(TO, { recursive: true, force: true });
mkdirSync(TO, { recursive: true });
for (const one of sourcesOf(pins)) {
  copyFileSync(await archiveOf(one, join(ROOT, "engine", "cache")), join(TO, one.name));
  console.log(join(TO, one.name));
}
writeFileSync(join(ROOT, "release", "source.md"), notesOf(pins));
const missing = await unpublished(pins);
console.log(
  missing.length > 0
    ? `Not published yet, on ${pageOf(pins)}: ${missing.join(", ")}`
    : `All published, to the byte: ${pageOf(pins)}`,
);
