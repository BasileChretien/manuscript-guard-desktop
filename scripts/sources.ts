// `npm run sources`: puts in release/source the exact source of pandoc and poppler, which are under
// the GPL. All of it is published beside each release that carries them.

import { copyFileSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { archiveOf, pinsOf } from "./programs.ts";

const ROOT = join(import.meta.dirname, "..");
const TO = join(ROOT, "release", "source");

const pins = pinsOf(readFileSync(join(ROOT, "engine", "programs.json"), "utf-8"));
rmSync(TO, { recursive: true, force: true });
mkdirSync(TO, { recursive: true });
for (const { source = [] } of Object.values(pins)) {
  for (const one of source) {
    copyFileSync(await archiveOf(one, join(ROOT, "engine", "cache")), join(TO, one.name));
    console.log(join(TO, one.name));
  }
}
