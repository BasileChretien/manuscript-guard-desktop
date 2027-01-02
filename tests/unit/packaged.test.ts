// What is read of the engine's answer on the file with the data and the code: all of it, or nothing.

import { expect, test } from "vitest";
import { packagedOf, readPackaged } from "../../src/send/packaged.ts";
import { done } from "../support/ai-use.ts";
import {
  AGES,
  ARCHIVE,
  halted,
  held,
  made,
  NO_LICENCE_FILE,
  NO_LOCK,
  planned,
  says,
} from "../support/data-code.ts";

test("what goes in, what stays out and what the project says are read", () => {
  const told = packagedOf(says(planned()));
  expect(told).toMatchObject({
    ...{ isOk: true, isWritten: false, isChecked: true, archive: ARCHIVE },
    ...{ licence: ["MIT"], request: "Ask the register.", doi: null, error: null },
    withheld: [{ path: "literature/sources/", why: "stored copies of cited works" }],
  });
  expect(told?.files.map(({ path }) => path)).toEqual(["README.md", "analysis/01_main.py"]);
  expect(told?.inputs[0]).toEqual({
    ...{ path: "data/ages.csv", isIn: false, code: "not-shared", why: "not declared shareable" },
    ...{ isAskable: true, isShared: false, bytes: 1500 },
  });
});

test("what keeps it from being made is told from what there is to look at", () => {
  const told = packagedOf(says(held(NO_LOCK, NO_LICENCE_FILE)));
  expect(told?.stops.map(({ code }) => code)).toEqual(["package-licence-missing"]);
  expect(told?.others.map(({ code }) => code)).toEqual(["package-no-lockfile"]);
});

test("why it stopped before it looked is read", () => {
  expect(packagedOf(says(halted("there is no project here")))).toMatchObject({
    ...{ isOk: false, isChecked: null, error: "there is no project here", stops: [] },
  });
});

test.each<[string, object]>([
  ["a file whose reason is missing", { files: [{ path: "a.py", bytes: 1 }] }],
  ["a file with no size", { files: [{ path: "a.py", why: "a script" }] }],
  ["something withheld with no reason", { withheld: [{ path: "a.csv" }] }],
  ["an input of which it is not said who decides", { inputs: [{ ...AGES, shareable: undefined }] }],
  ["an input of which it is not said whether it is listed", { inputs: [{ ...AGES, shared: 1 }] }],
  ["an input of which it is not said whether it goes", { inputs: [{ ...AGES, included: null }] }],
  ["an input whose size is a word", { inputs: [{ ...AGES, bytes: "big" }] }],
  ["no list of inputs", { inputs: null }],
  ["a licence that is no word", { licence: [7] }],
  ["a request that is no word", { request: 7 }],
  ["no word on a DOI", { doi: undefined }],
  ["a finding with no message", { findings: [{ ...NO_LOCK, message: undefined }] }],
  ["an error with no reason", { ok: false, error: { code: "project" } }],
  ["no word on whether it was written", { written: undefined }],
  ["no word on whether the checks were made", { checked: undefined }],
  ["no place for the file", { archive: "" }],
  ["one that is not to be made, with no reason", { ok: false }],
])("an answer with %s is not read in part", (_, otherwise) => {
  expect(readPackaged(planned(otherwise))).toBeNull();
});

test("nothing is read of a run that gave no answer, or ended as no answer does", () => {
  expect(packagedOf({ kind: "late" })).toBeNull();
  expect(packagedOf(done(null))).toBeNull();
  expect(packagedOf(done(made(), 3))).toBeNull();
});
