import { expect, test } from "vitest";
import { joinsNext, readNext } from "../../src/project/next.ts";
import { command } from "../support/shell.ts";

const ACTION = {
  id: "ask-authors",
  title: "Ask the authors 1 question only they can answer",
  why: "Only the authors can answer it.",
  count: 1,
  skill: "project-setup",
  who: "author",
  command: null,
  argv: null,
  findings: [{ code: "c", path: "authors.yaml", line: 3, message: "Who are the authors?" }],
  choice: null,
  asked: [{ id: "a", question: "Who are the authors?", why: "The title page.", answered_in: "x" }],
};
const CHOICE = {
  question: "Move on to analysis?",
  recommended: "yes",
  options: [
    { id: "yes", label: "Yes", effect: "The stage changes.", command: "manuscript-guard stages" },
    { id: "no", label: "Not yet", effect: "Nothing changes.", command: null },
  ],
};
const NEXT = {
  schema: "manuscript-guard/next/2",
  root: "C:/papers/one",
  project: { kind: "project", format: "markdown", error: null },
  stage: { current: "design", next: "analysis", declared: "design", description: "the plan" },
  notes: ["a note"],
  actions: [
    ACTION,
    { ...ACTION, id: "advance", choice: CHOICE, asked: undefined, argv: ["stages", "."] },
  ],
};

test("the stage, what to do and what is asked are read", () => {
  const next = readNext(NEXT);
  expect(next).toMatchObject({
    kind: "project",
    root: "C:\\papers\\one",
    error: null,
    stage: { name: "design", says: "the plan" },
    notes: ["a note"],
  });
  expect(next?.actions[0]).toEqual({
    id: "ask-authors",
    title: ACTION.title,
    why: ACTION.why,
    who: "author",
    skill: "project-setup",
    command: null,
    tool: null,
    places: [{ message: "Who are the authors?", path: "authors.yaml", line: 3 }],
    choice: null,
    asked: [{ question: "Who are the authors?", why: "The title page.", where: "x" }],
  });
  expect(next?.actions[1]).toMatchObject({ asked: [], tool: "stages" });
  expect(next?.actions[1]?.choice).toEqual({
    question: "Move on to analysis?",
    options: [
      { label: "Yes", effect: "The stage changes.", advised: true },
      { label: "Not yet", effect: "Nothing changes.", advised: false },
    ],
  });
});

test("a folder that is no project, and one that cannot be read, are told apart", () => {
  const stage = { current: null, next: null, declared: null, description: null };
  const none = { ...NEXT, project: { kind: "none", error: null }, stage, actions: [] };
  expect(readNext(none)).toMatchObject({ kind: "none", stage: null, actions: [] });
  const project = { kind: "unreadable", error: "paper.yaml: cannot parse" };
  expect(readNext({ ...none, project })).toMatchObject({
    kind: "unreadable",
    error: "paper.yaml: cannot parse",
  });
});

test("what cannot be read whole is not shown in part", () => {
  const odd: unknown[] = [
    null,
    [],
    "next",
    { ...NEXT, schema: "manuscript-guard/next/3" },
    { ...NEXT, project: { kind: "a new kind" } },
    { ...NEXT, stage: null },
    { ...NEXT, root: undefined },
    { ...NEXT, notes: [1] },
    { ...NEXT, actions: undefined },
    { ...NEXT, actions: [ACTION, null] },
    { ...NEXT, actions: [{ ...ACTION, title: 1 }] },
    { ...NEXT, actions: [{ ...ACTION, who: "somebody" }] },
    { ...NEXT, actions: [{ ...ACTION, findings: [{ path: "a" }] }] },
    { ...NEXT, actions: [{ ...ACTION, choice: { question: "?" } }] },
    { ...NEXT, actions: [{ ...ACTION, choice: { question: "?", options: [{ label: "Yes" }] } }] },
    { ...NEXT, actions: [{ ...ACTION, asked: [{ why: "x" }] }] },
  ];
  for (const one of odd) expect(readNext(one), JSON.stringify(one)).toBeNull();
});

test("an engine whose check takes `--next` is one that says both in one run", () => {
  const check = command("check", "run every gate");
  const properties = {
    ...check.arguments.properties,
    next: { type: "boolean" as const, "x-argv": { option: "--next", sets: true } },
  };
  const newer = { ...check, arguments: { ...check.arguments, properties } };
  expect(joinsNext({ commands: [command("next", "say it"), newer] })).toBe(true);
  expect(joinsNext({ commands: [command("next", "say it"), check] })).toBe(false);
  expect(joinsNext({ commands: [{ ...newer, name: "audit" }] })).toBe(false);
});
