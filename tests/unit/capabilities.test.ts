import { expect, test } from "vitest";
import { accept, KNOWN_VERSION } from "../../src/engine/capabilities.ts";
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
