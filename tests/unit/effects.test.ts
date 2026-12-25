import { describe, expect, test } from "vitest";
import { askedOf, atTerminal, givenByYes, yesTo } from "../../src/commands/effects.ts";
import type { Command, Effect } from "../../src/engine/capabilities.ts";

const flag = (option: string, sets = true) => ({
  type: "boolean" as const,
  "x-argv": { option, sets },
});
const text = (option: string) => ({ type: "string" as const, "x-argv": { option } });

const effect = (given: Partial<Effect>): Effect => ({
  kind: "sends",
  says: "Asks the registries.",
  when: [],
  unless: [],
  yes: null,
  ...given,
});

const LOOKUP = effect({ when: [{ argument: "lookup" }], unless: [{ argument: "dry_run" }] });
const REVIEW = effect({ says: "Sends the paper.", when: [{ argument: "run" }], yes: "yes" });

const command = (given: object): Command => ({
  name: "invented",
  group: "Checking & Audit",
  daily: false,
  help: "",
  description: "",
  arguments: {
    type: "object",
    properties: {
      lookup: flag("--lookup"),
      dry_run: flag("--dry-run"),
      run: flag("--run"),
      yes: flag("--yes"),
      install: flag("--install"),
      agreed: text("--agreed"),
      verb: { type: "string", enum: ["run", "release", "show"], "x-argv": { position: 0 } },
    },
    additionalProperties: false,
  },
  output: { json: false, schemas: [] },
  features: [],
  effects: [],
  undeclared: [],
  ...given,
});

describe("a command the engine says the effects of", () => {
  test("nothing is asked where it has none, or none applies", () => {
    expect(askedOf(command({}), { lookup: true })).toBeNull();
    expect(askedOf(command({ effects: [LOOKUP] }), {})).toBeNull();
    expect(askedOf(command({ effects: [LOOKUP] }), { lookup: true, dry_run: true })).toBeNull();
  });

  test("one that applies is asked about, and one that always does", () => {
    const always = effect({ kind: "act" });
    const both = command({ effects: [LOOKUP, always] });
    expect(askedOf(both, { lookup: true })).toEqual({ effects: [LOOKUP, always], unsaid: [] });
    expect(askedOf(both, {})).toEqual({ effects: [always], unsaid: [] });
  });

  test.each([
    ["one of the values named", { verb: "release" }, true],
    ["another value", { verb: "show" }, false],
    ["a list that holds one of them", { verb: ["show", "run"] }, true],
    ["an empty list", { verb: [] }, false],
    ["no value", {}, false],
  ])("an argument with %s", (_, values, applies) => {
    const said = effect({ when: [{ argument: "verb", among: ["run", "release"] }] });
    expect(askedOf(command({ effects: [said] }), values) !== null).toBe(applies);
  });

  test("a flag that is off is not given, and an option without its value is", () => {
    const one = command({ effects: [LOOKUP] });
    expect(askedOf(one, { lookup: false })).toBeNull();
    expect(askedOf(one, { lookup: [] })).not.toBeNull();
    expect(askedOf(one, { lookup: "" })).not.toBeNull();
  });

  test("a kind the app does not know is asked about", () => {
    const odd = effect({ kind: "teleports" });
    expect(askedOf(command({ effects: [odd] }), {})).toEqual({ effects: [odd], unsaid: [] });
  });
});

describe("what the engine does not say is never taken for nothing", () => {
  test.each<[string, object]>([
    ["an engine that says no effects", { effects: undefined, undeclared: undefined }],
    ["a command it says nothing of", { effects: null }],
    ["no word on what is not said", { undeclared: undefined }],
    ["an effect of another shape", { effects: [{ kind: "sends", says: "Sends it." }] }],
    [
      "a condition the app cannot read",
      { effects: [effect({ when: [{ argument: "run", not: ["x"] } as never] })] },
    ],
    ["a condition on no argument of its own", { effects: [effect({ when: [{ argument: "x" }] })] }],
    ["a value among none", { effects: [effect({ when: [{ argument: "verb", among: [] }] })] }],
    [
      "a value that is no text",
      { effects: [effect({ when: [{ argument: "verb", among: [3 as never] }] })] },
    ],
    [
      "a condition on what every object has",
      { effects: [effect({ unless: [{ argument: "constructor" }] })] },
    ],
    ["an argument with no name", { undeclared: [null] }],
    ["an effect that is nothing", { effects: [null] }],
    ["a condition that is nothing", { effects: [effect({ unless: [null as never] })] }],
  ])("%s", (_, given) => {
    expect(askedOf(command(given), {})).toEqual({ effects: [], unsaid: "command" });
    // Such a flag is then one like any other, as the person has to be able to give it.
    expect(givenByYes(command(given)).size).toBe(0);
  });

  test("an argument it says nothing of, once that is given, also where it turns something off", () => {
    const one = command({ undeclared: ["run", "agreed"], effects: [LOOKUP] });
    expect(askedOf(one, {})).toBeNull();
    expect(askedOf(one, { run: true })).toEqual({ effects: [], unsaid: ["--run"] });
    expect(askedOf(one, { run: false, lookup: true })).toEqual({
      effects: [LOOKUP],
      unsaid: ["--run"],
    });
  });
});

describe("the argument that gives the person's yes", () => {
  const review = command({ effects: [REVIEW, LOOKUP] });

  test("is given for the effects that were asked about, and for no other", () => {
    expect(yesTo(review, [REVIEW])).toEqual({ yes: true });
    expect(yesTo(review, [LOOKUP])).toEqual({});
  });

  test("is not given where the person left a question open that it would answer too", () => {
    const noted = effect({ kind: "terminal", yes: "yes" });
    expect(yesTo(review, [REVIEW, noted], [noted])).toEqual({});
    expect(yesTo(review, [REVIEW, noted], [])).toEqual({ yes: true });
  });

  test("is not in the line for a terminal, where the engine asks by itself", () => {
    const values = { install: true, agreed: "x", yes: true };
    const doctor = command({ effects: [effect({ kind: "installs", yes: "agreed" })] });
    expect(atTerminal(doctor, values)).toEqual({ install: true, yes: true });
    expect(atTerminal(review, values)).toEqual({ install: true, agreed: "x" });
    expect(atTerminal(command({ effects: null }), values)).toEqual(values);
  });

  test("is not the person's to turn on in the form", () => {
    expect([...givenByYes(review)]).toEqual(["yes"]);
  });

  test("stays a field where it takes more than a yes, or is no argument of the command", () => {
    const doctor = command({ effects: [effect({ kind: "installs", yes: "agreed" })] });
    expect(yesTo(doctor, doctor.effects ?? [])).toEqual({});
    expect(givenByYes(doctor).size).toBe(0);
    const odd = command({ effects: [effect({ yes: "nowhere" })] });
    expect(yesTo(odd, odd.effects ?? [])).toEqual({});
    expect(givenByYes(odd).size).toBe(0);
  });
});
