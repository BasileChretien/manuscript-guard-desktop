import { expect, test } from "vitest";
import { readDiagnostic } from "../../src/findings/findings.ts";
import { Lines } from "../../src/findings/lines.ts";
import { numbersIn } from "../support/live.ts";

const TEXT = "Of 😀 45.";
const PATH = "C:\\papers\\one\\manuscript\\main.md";
const [RAW = {}] = numbersIn(TEXT);
const read = (one: unknown) => readDiagnostic(one, PATH, new Lines(TEXT));
const data = { gate: "G2", key: "a" };

test("what the language server says is read as a finding of a check", () => {
  expect(read(RAW)).toEqual({
    ...{ gate: "G2", code: "unclassified-number", severity: "fail", path: PATH },
    message: "'45' is not bound to any source",
    hint: "bind it to a result",
    key: expect.stringMatching(/^G2\|unclassified-number\|45/),
    place: { kind: "line", line: 1, first: 6, last: 7 },
    ...{ context: null, section: null, question: false, mark: null, parts: [], route: null },
  });
});

test("its grade is by its number, and what it does not say is not made up", () => {
  expect(read({ ...RAW, severity: 2 })?.severity).toBe("warn");
  for (const severity of [3, 4, undefined]) {
    expect(read({ ...RAW, severity })?.severity).toBe("info");
  }
  expect(read({ ...RAW, message: "one line" })).toMatchObject({ message: "one line", hint: null });
  expect(read({ ...RAW, data })?.route).toBeUndefined();
  const route = { skill: null, command: ["bind"], who: "agent" };
  expect(read({ ...RAW, data: { ...data, route } })?.route).toEqual(route);
});

test.each([
  ["nothing", null],
  ["no words", { ...RAW, message: "" }],
  ["no place", { ...RAW, range: null }],
  ["half a place", { ...RAW, range: { start: { line: 0 }, end: {} } }],
  ["no code", { ...RAW, code: 7 }],
  ["no gate", { ...RAW, data: { key: "a" } }],
  ["no key", { ...RAW, data: { gate: "G2" } }],
  ["nothing beside", { ...RAW, data: undefined }],
])("one with %s cannot be read", (_what, one) => expect(read(one)).toBeNull());
