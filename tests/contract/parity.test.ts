// The app follows the engine: this fails when an engine release has something the app's map does not
// list, or no longer has something the map names. The rule is the engine's (`parity`, docs/serve.md).

import { afterAll, beforeAll, expect, test } from "vitest";
import pinned from "../../engine/app-map.json" with { type: "json" };
import { type PinnedEngine, startPinnedEngine } from "../../scripts/pinned-engine.ts";
import { type AppMap, KINDS } from "../../src/engine/map.ts";

const map = pinned as AppMap;
let engine: PinnedEngine;

beforeAll(() => {
  engine = startPinnedEngine();
});
afterAll(() => engine.stop());

test("the map lists what the pinned engine has, and nothing it has not", async () => {
  expect(await engine.client.parity(map)).toEqual({ missing: [], unknown: [] });
});

test("a map that lacks one name of each kind fails, and says which", async () => {
  // `check` is also a feature's name, which stays in the map.
  const taken = { commands: "check", gates: "G2", features: "editor", codes: "no-review" };
  const lacking = { ...map };
  for (const [kind, name] of Object.entries(taken) as [keyof typeof taken, string][]) {
    lacking[kind] = map[kind].filter((one) => one.name !== name);
    expect(lacking[kind]).toHaveLength(map[kind].length - 1);
  }
  lacking.code_prefixes = [];
  const { missing, unknown } = await engine.client.parity(lacking);
  expect(missing.map((one) => one.name).sort()).toEqual(
    [...Object.values(taken), "design-"].sort(),
  );
  expect(unknown).toEqual([]);
});

test("a map that names what no engine has fails, in each kind", async () => {
  const invented = Object.fromEntries(
    KINDS.map((kind) => [kind, [...map[kind], { name: `no-such-${kind}`, shows: "screen" }]]),
  ) as unknown as AppMap;
  const { missing, unknown } = await engine.client.parity(invented);
  expect(missing).toEqual([]);
  expect(unknown.map((one) => one.name).sort()).toEqual(
    KINDS.map((kind) => `no-such-${kind}`).sort(),
  );
});
