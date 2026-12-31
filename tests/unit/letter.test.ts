import { expect, test } from "vitest";
import type { Run } from "../../src/commands/desk.ts";
import type { Outcome } from "../../src/engine/client.ts";
import { letterOf, readLetter, wentHow } from "../../src/respond/letter.ts";
import { kept } from "../support/build.ts";
import { answered, DRAFT, LETTER, letter, withLetter } from "../support/letter.ts";
import { against, ROOT } from "../support/respond.ts";

const ended = (json: unknown, exit = 0, outcome?: Outcome): Run => ({
  ...{ kind: "ended", folder: ROOT, more: {}, printed: "", cut: false, step: null },
  ...{ report: null, before: null },
  outcome: outcome ?? { kind: "done", exit, line: [], json },
});

test("the letter is read as the engine gives it", () => {
  const found = against("author-named", "the letter names an author");
  const all = letter({ unknown: ["doe2020"], kept: [kept("C:\\build")], findings: [found] });
  expect(readLetter(withLetter(all))).toEqual({
    ...{ path: LETTER, isWritten: true, why: null, draft: null, unknown: ["doe2020"] },
    kept: [expect.objectContaining({ path: "C:\\build\\manuscript.edited-2026-12-26.docx" })],
    findings: [expect.objectContaining({ code: "author-named" })],
  });
});

test.each<[string, unknown]>([
  ["nothing", null],
  // An engine that says nothing of the letter.
  ["no letter", answered()],
  ["a letter with no path", withLetter(letter({ path: "" }))],
  ["one that may be written or not", withLetter(letter({ written: undefined }))],
  ["one that is not written, with no reason", withLetter(letter({ written: false }))],
  ["a reason that is no text", withLetter(letter({ why: 1 }))],
  ["a draft with no reason", withLetter(letter({ draft: true }))],
  ["works that are no list", withLetter(letter({ unknown: null }))],
  ["a work with no name", withLetter(letter({ unknown: [1] }))],
  ["a copy that is none", withLetter(letter({ kept: [{}] }))],
  ["a finding that is none", withLetter(letter({ findings: [{}] }))],
])("a letter with a part that cannot be read is not read: %s", (_, json) => {
  expect(readLetter(json)).toBeNull();
});

test("how it went is what the engine says of the letter, and not of the rounds alone", () => {
  expect(wentHow(ended(withLetter()))).toBe("made");
  expect(wentHow(ended(withLetter(DRAFT)))).toBe("draft");
  // The engine ends with 1 for what it found in the letter, such as an author's name.
  expect(wentHow(ended(withLetter(letter()), 1))).toBe("draft");
  const not = letter({ written: false, why: "1 answer prints nothing" });
  expect(wentHow(ended(withLetter(not), 1))).toBe("not");
  expect(wentHow(ended(answered()))).toBe("unread");
  expect(wentHow(ended(null, 2))).toBe("unread");
});

test.each<Outcome["kind"]>(["stopped", "late", "lost"])(
  "one that was cut short (%s) may have replaced the letter that was there",
  (kind) => {
    expect(wentHow(ended(null, 0, { kind } as Outcome))).toBe("unsure");
  },
);

test("one that never began says nothing of a letter", () => {
  expect(
    wentHow(ended(null, 0, { kind: "busy", command: "check", isElsewhere: false })),
  ).toBeNull();
  expect(wentHow({ ...ended(null), kind: "running", stopping: false } as Run)).toBeNull();
  // One that was stopped while it waited for an agent's tool had touched nothing.
  expect(wentHow(ended(null, 0, { kind: "stopped", isUnbegun: true }))).toBeNull();
  expect(letterOf(ended(null, 0, { kind: "stopped" }))).toBeNull();
});
