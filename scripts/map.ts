// `npm run map`: adds to engine/app-map.json what the pinned engine has and the map does not list,
// and says what a person has to decide.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { accept } from "../src/engine/capabilities.ts";
import { type AppMap, KINDS } from "../src/engine/map.ts";
import { updated, written } from "./map-update.ts";
import { startPinnedEngine } from "./pinned-engine.ts";

const FILE = join(import.meta.dirname, "../engine/app-map.json");
const EMPTY = { engine: "", ...Object.fromEntries(KINDS.map((kind) => [kind, []])) } as AppMap;

const map: AppMap = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf-8")) : EMPTY;
const engine = startPinnedEngine();
try {
  const taken = accept(await engine.client.capabilities());
  if (taken.kind !== "accepted") {
    throw new Error(`the app cannot read this engine's document: ${JSON.stringify(taken)}`);
  }
  const { missing, unknown } = await engine.client.parity(map);
  writeFileSync(FILE, written(updated(map, missing, taken.capabilities.engine)));
  for (const { kind, name } of missing) console.log(`added as generic: ${kind} ${name}`);
  for (const { kind, name } of unknown) {
    console.log(`gone from the engine, to take out by hand: ${kind} ${name}`);
  }
  console.log(`${missing.length} added, ${unknown.length} gone`);
} finally {
  await engine.stop();
}
