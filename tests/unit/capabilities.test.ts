import { expect, test } from "vitest";
import {
  accept,
  type Capabilities,
  KNOWN_VERSION,
  routeOf,
} from "../../src/engine/capabilities.ts";
import { DOCUMENT } from "../support/shell.ts";

test("a document of the known number and shape is taken as it is", () => {
  expect(accept(DOCUMENT)).toEqual({ kind: "accepted", capabilities: DOCUMENT });
});

test.each([
  ["another number", { ...DOCUMENT, version: KNOWN_VERSION + 1 }, KNOWN_VERSION + 1],
  ["the number as text", { ...DOCUMENT, version: "1" }, null],
  ["no number", { ...DOCUMENT, version: undefined }, null],
])("%s is refused, before anything else is read", (_, document, version) => {
  const unread = { ...document, commands: "of a shape the app does not know" };
  expect(accept(unread)).toEqual({ kind: "unknown-version", engine: DOCUMENT.engine, version });
});

test.each([null, "text", [DOCUMENT], 1])("%j is no document", (document) => {
  expect(accept(document)).toEqual({ kind: "unknown-version", engine: null, version: null });
});

test.each([
  ["engine", { ...DOCUMENT, engine: 5 }],
  ["commands", { ...DOCUMENT, commands: [{ name: "check" }, {}] }],
  ["gates", { ...DOCUMENT, gates: undefined }],
  ["features", { ...DOCUMENT, features: ["editor"] }],
  ["codes", { ...DOCUMENT, codes: {} }],
  ["code_prefixes", { ...DOCUMENT, code_prefixes: [{ route: null }] }],
  ["work_stages", { ...DOCUMENT, work_stages: [{ title: "Start" }] }],
])("a wrong %s is named", (where, document) => {
  expect(accept(document)).toEqual({ kind: "malformed", where });
});

test("of two beginnings a code has, the longer one says what answers it", () => {
  const route = (skill: string) => ({ skill, command: null });
  const code_prefixes = [
    { prefix: "design-", route: route("wide") },
    { prefix: "design-major-", route: route("near") },
  ];
  const capabilities = { ...DOCUMENT, code_prefixes } as unknown as Capabilities;
  expect(routeOf("design-major-open", capabilities)?.skill).toBe("near");
  expect(routeOf("design-power", capabilities)?.skill).toBe("wide");
  expect(routeOf("no-such", capabilities)).toBeNull();
});
