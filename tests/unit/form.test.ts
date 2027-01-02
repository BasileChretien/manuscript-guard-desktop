import { expect, test } from "vitest";
import { begin, canBeBare, type Field, fieldsOf, filled } from "../../src/commands/form.ts";
import type { Command } from "../../src/engine/capabilities.ts";

/** A command with one argument of each kind the engine describes. */
const COMMAND: Command = {
  name: "invented",
  group: "Checking & Audit",
  daily: false,
  help: "does nothing",
  description: "Does nothing.",
  arguments: {
    type: "object",
    properties: {
      paper: { type: "string", "x-kind": "path", "x-argv": { position: 0 } },
      latex: { type: "boolean", default: false, "x-argv": { option: "--latex", sets: true } },
      stage: { type: "string", enum: ["design", "draft"], "x-argv": { option: "--stage" } },
      limit: { type: "integer", default: 10, "x-argv": { option: "--limit" } },
      timeout: { type: "string", "x-kind": "seconds", "x-argv": { option: "--timeout" } },
      only: {
        type: "array",
        items: { type: "string", "x-kind": "text" },
        "x-argv": { option: "--only", each: true },
      },
      mark: {
        type: "array",
        items: { type: "string", "x-kind": "text" },
        minItems: 2,
        maxItems: 2,
        "x-argv": { option: "--mark" },
      },
      flagged: {
        type: "string",
        "x-kind": "text",
        "x-const": "",
        "x-argv": { option: "--flagged" },
      },
      steps: {
        type: "array",
        items: { type: "string", "x-kind": "text" },
        "x-argv": { option: "--steps" },
      },
      files: {
        type: "array",
        items: { type: "string", "x-kind": "path" },
        "x-argv": { position: 2 },
      },
      path: {
        type: "string",
        "x-kind": "path",
        "x-default": "the folder the command runs in",
        "x-argv": { position: 1 },
      },
    },
    additionalProperties: false,
    required: ["paper"],
    "x-exclusive": [["mark", "flagged"]],
  },
  output: { json: false, schemas: [] },
  features: [],
};

const fields = fieldsOf(COMMAND);
const field = (name: string) => fields.find((one) => one.name === name) as Field;
const given = (changes: object) =>
  filled(COMMAND, { ...begin(COMMAND), paper: "p.docx", ...changes });

test("each argument is the kind of field its description says, those that must be given first", () => {
  expect(fields.map(({ name, kind }) => [name, kind])).toEqual([
    ["paper", "path"],
    ["latex", "switch"],
    ["stage", "choice"],
    ["limit", "number"],
    ["timeout", "text"],
    ["only", "list"],
    ["mark", "list"],
    ["flagged", "optional-text"],
    // The engine writes an empty list as the option given bare, which a position cannot be.
    ["steps", "optional-list"],
    ["files", "list"],
    ["path", "path"],
  ]);
  expect(field("paper").required).toBe(true);
  expect(field("path").required).toBe(false);
});

test("a field is named as a person would type it at a terminal, or by its own name", () => {
  expect(field("stage").written).toBe("--stage");
  expect(field("paper").written).toBe("paper");
});

test("what is left as it was is left out, so that the engine's own default holds", () => {
  expect(given({})).toEqual({ values: { paper: "p.docx" }, wrong: {} });
});

test("each kind of field gives the value the engine takes", () => {
  const { values, wrong } = given({
    latex: true,
    stage: "draft",
    limit: "25",
    timeout: "90",
    only: ["pandoc", " ", "poppler"],
    path: "C:/論文 one",
  });
  expect(wrong).toEqual({});
  expect(values).toEqual({
    paper: "p.docx",
    latex: true,
    stage: "draft",
    limit: 25,
    timeout: "90",
    only: ["pandoc", "poppler"],
    path: "C:/論文 one",
  });
});

test("a path is read without the quotation marks it was copied with, and a text with its own", () => {
  const { values } = given({
    paper: ' "C:\\papers\\my paper.docx" ',
    files: ['"C:\\papers\\one.csv"', "C:/papers/two.csv"],
    only: ['"odds ratio"'],
  });
  expect(values).toMatchObject({
    paper: "C:\\papers\\my paper.docx",
    files: ["C:\\papers\\one.csv", "C:/papers/two.csv"],
    only: ['"odds ratio"'],
  });
});

test("an option that can be given without its value is given bare, or with it", () => {
  expect(given({ flagged: { on: true, text: "" } }).values).toMatchObject({ flagged: "" });
  expect(given({ flagged: { on: true, text: "a word" } }).values).toMatchObject({
    flagged: "a word",
  });
  expect(given({ flagged: { on: false, text: "a word" } }).values).not.toHaveProperty("flagged");
});

test("a list that can be given bare is given empty, or with its lines", () => {
  expect(given({ steps: { on: true, text: "\n" } }).values).toMatchObject({ steps: [] });
  expect(given({ steps: { on: true, text: "one\n\n two " } }).values).toMatchObject({
    steps: ["one", "two"],
  });
  expect(given({ steps: { on: false, text: "one" } }).values).not.toHaveProperty("steps");
});

test("what the engine would refuse is said beside its field, before anything runs", () => {
  expect(given({ paper: "  " }).wrong).toEqual({ paper: { kind: "missing" } });
  expect(given({ limit: "ten" }).wrong).toEqual({ limit: { kind: "not-a-number" } });
  expect(given({ limit: "2.5" }).wrong).toEqual({ limit: { kind: "not-a-number" } });
  for (const timeout of ["ten", "1.5", "0", "-3"]) {
    expect(given({ timeout }).wrong).toEqual({ timeout: { kind: "not-seconds" } });
  }
  expect(given({ timeout: "90" })).toMatchObject({ values: { timeout: "90" }, wrong: {} });
  expect(given({ mark: ["one"] }).wrong).toEqual({ mark: { kind: "count", least: 2, most: 2 } });
  expect(given({ mark: ["a", "b"], flagged: { on: true, text: "" } }).wrong).toEqual({
    mark: { kind: "together", others: ["--flagged"] },
    flagged: { kind: "together", others: ["--mark"] },
  });
});

test.each(["90", " +90 ", "９０", "＋９０", "٩٠", "۹۰", "९०", "๙๐"])(
  "a whole number is read in the digits of the person's keyboard: %s",
  (typed) => {
    expect(given({ limit: typed })).toMatchObject({ values: { limit: 90 }, wrong: {} });
    expect(given({ timeout: typed })).toMatchObject({ values: { timeout: "90" }, wrong: {} });
  },
);

test("what only looks like a number is none", () => {
  for (const limit of ["９０分", "²", "½", "九十", "1e3", "--1", "0x10"]) {
    expect(given({ limit }).wrong, limit).toEqual({ limit: { kind: "not-a-number" } });
  }
  expect(given({ limit: "-3" }).values).toMatchObject({ limit: -3 });
});

test("an option whose bare meaning the engine would refuse needs its value", () => {
  const odd = structuredClone(COMMAND);
  odd.arguments.properties = {
    check: { type: "string", "x-const": true, "x-argv": { option: "--check" } },
  };
  odd.arguments.required = [];
  const wrong = (text: string) => filled(odd, { check: { on: true, text } }).wrong;
  expect(wrong("")).toEqual({ check: { kind: "missing" } });
  expect(wrong("recap.md")).toEqual({});
  expect(fieldsOf(odd).map(canBeBare)).toEqual([false]);
});

test("each line of a list that has its choices is one of them", () => {
  const choices = ["drafting", "analysis-code"];
  const items = { type: "string", enum: choices };
  const odd = structuredClone(COMMAND);
  odd.arguments.properties = {
    purpose: { type: "array", items, "x-argv": { option: "--purpose", each: true } },
  };
  odd.arguments.required = [];
  const now = (purpose: string[]) => filled(odd, { purpose });
  // It is one line to a use of a tool, so the same choice may stand in it twice.
  expect(now(["drafting", " analysis-code ", "", "drafting"])).toEqual({
    values: { purpose: ["drafting", "analysis-code", "drafting"] },
    wrong: {},
  });
  for (const other of ["draft", "Drafting", "論文"]) {
    expect(now(["drafting", other]).wrong, other).toEqual({
      purpose: { kind: "choices", choices },
    });
  }
});

test("a kind of argument the app does not know is shown as text, and not left out", () => {
  const odd = structuredClone(COMMAND);
  odd.arguments.properties = {
    size: { type: "object", "x-argv": { option: "--size" } } as never,
  };
  odd.arguments.required = [];
  expect(fieldsOf(odd)).toMatchObject([{ name: "size", kind: "text" }]);
});

/** A number that need not be whole. */
function measured(text: string) {
  const properties = { minutes: { type: "number", "x-argv": { option: "--minutes" } } };
  const command = { ...COMMAND, arguments: { type: "object", properties } } as unknown as Command;
  return filled(command, { minutes: text });
}

test.each([
  ["60", 60],
  [" 1.5 ", 1.5],
  ["+0.25", 0.25],
  ["-3", -3],
  ["９０．５", 90.5],
  ["٩٠٫٥", 90.5],
])("a number that need not be whole goes to the engine as a number: %s", (text, minutes) => {
  expect(measured(text)).toEqual({ values: { minutes }, wrong: {} });
});

test.each(["ten", "1,5", "1,000", "1.", ".5", "1.5.2", "1e3", "½", "1²", "9".repeat(400)])(
  "what is no such number, or could be two, is not taken: %s",
  (text) => {
    expect(measured(text).wrong).toEqual({ minutes: { kind: "not-decimal" } });
  },
);

test("one that is left empty is left out", () => {
  expect(measured(" ")).toEqual({ values: {}, wrong: {} });
});

/** A number the engine gives the limits of. */
function limited(limits: object, text: string) {
  const properties = { count: { type: "integer", "x-argv": { option: "--count" }, ...limits } };
  const command = { ...COMMAND, arguments: { type: "object", properties } } as unknown as Command;
  return filled(command, { count: text });
}

test.each([
  [{ minimum: 1, maximum: 50 }, "51", { least: 1, most: 50 }],
  [{ minimum: 1, maximum: 50 }, "0", { least: 1, most: 50 }],
  [{ minimum: 1 }, "-3", { least: 1, most: null }],
  [{ maximum: 12 }, "13", { least: null, most: 12 }],
  [{ minimum: 1, maximum: 604800, "x-kind": "seconds" }, "604801", { least: 1, most: 604800 }],
  // Written out, a number as long as this one is no row of digits.
  [
    { minimum: 1, maximum: 604800, "x-kind": "seconds" },
    "9".repeat(30),
    { least: 1, most: 604800 },
  ],
])("a number past %o is refused: %s", (limits, text, said) => {
  expect(limited(limits, text).wrong).toEqual({ count: { kind: "limits", ...said } });
});

test("a number at one of its limits, or one with no limits, is taken", () => {
  const limits = { minimum: 1, maximum: 50 };
  expect(limited(limits, "1")).toEqual({ values: { count: 1 }, wrong: {} });
  expect(limited(limits, "50")).toEqual({ values: { count: 50 }, wrong: {} });
  expect(limited({}, "-3")).toEqual({ values: { count: -3 }, wrong: {} });
  expect(limited({ minimum: 0 }, "0")).toEqual({ values: { count: 0 }, wrong: {} });
});

/** A list whose lines are numbers. */
function numbers(limits: object, ...lines: string[]) {
  const items = { type: "integer", ...limits };
  const properties = {
    rounds: { type: "array", items, "x-argv": { option: "--round", each: true } },
  };
  const command = { ...COMMAND, arguments: { type: "object", properties } } as unknown as Command;
  return filled(command, { rounds: lines });
}

test("a list of numbers gives the engine numbers, in the digits of any keyboard", () => {
  expect(numbers({ minimum: 1 }, "1", " 2 ", "", "٣")).toEqual({
    values: { rounds: [1, 2, 3] },
    wrong: {},
  });
  expect(numbers({}, "-3", "0")).toEqual({ values: { rounds: [-3, 0] }, wrong: {} });
  expect(numbers({ minimum: 1, maximum: 9 }, "1", "9").wrong).toEqual({});
  expect(numbers({ minimum: 1 })).toEqual({ values: {}, wrong: {} });
});

test.each([
  [{ minimum: 1 }, ["1", "two"], { least: 1, most: null }],
  [{ minimum: 1 }, ["1", "0"], { least: 1, most: null }],
  [{ minimum: 1, maximum: 9 }, ["10", "1"], { least: 1, most: 9 }],
  [{ maximum: 9 }, ["10"], { least: null, most: 9 }],
  [{}, ["1.5"], { least: null, most: null }],
])("a list of numbers within %o does not take %o", (limits, lines, said) => {
  expect(numbers(limits, ...lines).wrong).toEqual({ rounds: { kind: "numbers", ...said } });
});

test("seconds that are no number are said to be seconds, however the engine describes them", () => {
  expect(limited({ minimum: 1, "x-kind": "seconds" }, "ten").wrong).toEqual({
    count: { kind: "not-seconds" },
  });
});
