import { afterAll, beforeAll, expect, test } from "vitest";
import pinned from "../../engine/app-map.json" with { type: "json" };
import { type PinnedEngine, startPinnedEngine } from "../../scripts/pinned-engine.ts";
import { accept } from "../../src/engine/capabilities.ts";

let engine: PinnedEngine;
let document: unknown;

beforeAll(async () => {
  engine = startPinnedEngine();
  document = await engine.client.capabilities();
});
afterAll(() => engine.stop());

test("the app takes the pinned engine's document", () => {
  const taken = accept(document);
  expect(taken.kind).toBe("accepted");
  if (taken.kind === "accepted") {
    expect(taken.capabilities.engine).toBe(pinned.engine);
    expect(taken.capabilities.commands.map((one) => one.name)).toContain("audit");
  }
});

test("the same document under a number the app does not know is refused", () => {
  const next = { ...(document as object), version: 2 };
  expect(accept(next)).toEqual({ kind: "unknown-version", engine: pinned.engine, version: 2 });
});
