// `npm run sources`: says whether the exact source of pandoc and poppler, which are under the GPL, is
// published. Where it is not, it puts the files in release/source, beside what their page is to say, and
// prints the commands that publish them. It publishes nothing: docs/licences.md says whose that is.

import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { archiveOf, pinsOf } from "./programs.ts";
import { commandsOf, notesOf, pageOf, sourcesOf, unpublished } from "./published-source.ts";

const ROOT = join(import.meta.dirname, "..");
const TO = join(ROOT, "release", "source");

const pins = pinsOf(readFileSync(join(ROOT, "engine", "programs.json"), "utf-8"));
// Asked first: where all is published, nothing has to be fetched to say so.
const missing = await unpublished(pins);
if (missing.length === 0) {
  console.log(`All published, to the byte: ${pageOf(pins)}`);
} else {
  rmSync(TO, { recursive: true, force: true });
  mkdirSync(TO, { recursive: true });
  for (const one of sourcesOf(pins)) {
    copyFileSync(await archiveOf(one, join(ROOT, "engine", "cache")), join(TO, one.name));
    console.log(join(TO, one.name));
  }
  writeFileSync(join(ROOT, "release", "source.md"), notesOf(pins));
  const [draft, open] = commandsOf(pins);
  console.log(`\nNot published yet, on ${pageOf(pins)}:\n  ${missing.join("\n  ")}`);
  console.log(`\nTo make that page as a draft, which only you see:\n\n${draft}`);
  console.log(`\nTo open it to everyone:\n\n${open}`);
}
