import { expect, test } from "vitest";
import { updated, written } from "../../scripts/map-update.ts";
import type { AppMap } from "../../src/engine/map.ts";

const MAP: AppMap = {
  engine: "1.0.0",
  commands: [{ name: "check", shows: "screen" }],
  gates: [],
  features: [],
  codes: [{ name: "b", shows: "generic" }],
  code_prefixes: [],
};

test("what is missing is added as generic, in order, and a choice made before is kept", () => {
  const missing = [
    { kind: "commands", name: "audit" },
    { kind: "codes", name: "a" },
  ] as const;
  expect(updated(MAP, [...missing], "1.1.0")).toEqual({
    ...MAP,
    engine: "1.1.0",
    commands: [
      { name: "audit", shows: "generic" },
      { name: "check", shows: "screen" },
    ],
    codes: [
      { name: "a", shows: "generic" },
      { name: "b", shows: "generic" },
    ],
  });
  expect(MAP.commands).toHaveLength(1);
});

test("the file has a name to a line, and reads back as the map", () => {
  const text = written(MAP);
  expect(text.split("\n")).toContain('    {"name":"check","shows":"screen"}');
  expect(JSON.parse(text)).toEqual(MAP);
  expect(text.endsWith("}\n")).toBe(true);
});
