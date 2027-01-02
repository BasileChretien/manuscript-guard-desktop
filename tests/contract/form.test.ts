// What the form of each command gives is what the pinned engine takes, and what the person is asked
// before it runs is what the engine says it may do. The engine's own library judges both, on the
// engine's own description, and nothing is run.

import { once } from "node:events";
import { text } from "node:stream/consumers";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type PinnedEngine, startPinnedEngine, startPython } from "../../scripts/pinned-engine.ts";
import { askedOf, givenByYes, KINDS } from "../../src/commands/effects.ts";
import {
  begin,
  canBeBare,
  type Entry,
  type Field,
  fieldsOf,
  filled,
} from "../../src/commands/form.ts";
import { WAITING } from "../../src/commands/stages.ts";
import type { Capabilities, Command } from "../../src/engine/capabilities.ts";

/** What gives the person's yes and is more than a yes: the plan of installs, the list of what is to be
 * deleted, and what a model on this computer would read, as they have seen it. */
const MORE_THAN_A_YES = ["doctor agreed", "confidential agreed", "confidential agreed"];

const JUDGE = `
import contextlib, io, json, sys
from jsonschema import Draft202012Validator
from manuscript_guard.cli import build_parser
from manuscript_guard.serve.arguments import command_line
sys.stdin.reconfigure(encoding="utf-8")
parser = build_parser()

def judge(one):
    errors = Draft202012Validator(one["schema"]).iter_errors(one["values"])
    if refused := [error.message for error in errors]:
        return refused
    line = command_line(one["name"], one["schema"], one["values"])
    with contextlib.redirect_stderr(io.StringIO()) as said:
        try:
            parser.parse_args(line)
        except SystemExit:
            return ["refused: " + said.getvalue()]
    return line

print(json.dumps([judge(one) for one in json.load(sys.stdin)]))
`;

const APPLYING = `
import json, sys
from manuscript_guard.serve.declared import applying
sys.stdin.reconfigure(encoding="utf-8")
asked = [applying(one["command"], one["values"]) for one in json.load(sys.stdin)]
print(json.dumps([[[one["kind"], one["says"]] for one in all] for all in asked]))
`;

interface Case {
  title: string;
  name: string;
  schema: unknown;
  values: Record<string, unknown>;
}

let engine: PinnedEngine;
let commands: Command[];

beforeAll(async () => {
  engine = startPinnedEngine();
  ({ commands } = (await engine.client.capabilities()) as Capabilities);
});
afterAll(() => engine.stop());

/** What this script says, in the engine's own Python, of what it is given. */
async function saidBy<T>(script: string, given: unknown): Promise<T> {
  const python = startPython(["-c", script]);
  python.stdin.end(JSON.stringify(given));
  const [said, log] = await Promise.all([text(python.stdout), text(python.stderr)]);
  if (python.exitCode === null) await once(python, "close");
  expect(log).toBe("");
  return JSON.parse(said);
}

/** For each case the command line the engine writes, or why it refuses the values. */
const judged = (cases: Case[]) => saidBy<string[][]>(JUDGE, cases);

/** Something a person could put in a field. */
function example({ kind, argument }: Field): Entry {
  if (kind === "switch") return true;
  if (kind === "choice") return argument.enum?.at(-1) ?? "";
  if (kind === "number") return String(Math.max(3, argument.minimum ?? 3));
  if (kind === "decimal") return "3.5";
  if (kind === "list" && argument.items?.type === "integer") {
    const { minimum = 3 } = argument.items;
    return [String(minimum), String(minimum + 1)];
  }
  if (kind === "list") {
    return Array(argument.minItems ?? 2).fill(argument.items?.enum?.at(-1) ?? "論文 one");
  }
  if (kind === "optional-text" || kind === "optional-list") return { on: true, text: "論文 one" };
  return "論文 one";
}

function filledIn(command: Command, fields: Field[], title: string, bare = false): Case {
  const required = fieldsOf(command).filter((one) => one.required);
  const entries: Record<string, Entry> = { ...begin(command) };
  for (const field of required) entries[field.name] = example(field);
  for (const field of fields) {
    entries[field.name] = bare ? { on: true, text: "" } : example(field);
  }
  const { values, wrong } = filled(command, entries);
  expect(wrong, title).toEqual({});
  const names = new Set([...required, ...fields].map((one) => one.name));
  expect(new Set(Object.keys(values)), title).toEqual(names);
  return { title, name: command.name, schema: command.arguments, values };
}

/** All the fields of a command that can be filled in together. */
function together(command: Command): Field[] {
  const apart = new Set((command.arguments["x-exclusive"] ?? []).flatMap((one) => one.slice(1)));
  return fieldsOf(command).filter((one) => !apart.has(one.name));
}

test("the engine takes each field of each command, alone and with the others", async () => {
  const cases = commands.flatMap((command) => {
    const fields = fieldsOf(command);
    return [
      filledIn(command, [], command.name),
      filledIn(command, together(command), `${command.name} in full`),
      ...fields.map((one) => filledIn(command, [one], `${command.name} ${one.name}`)),
    ];
  });
  expect(cases.length).toBeGreaterThan(300);
  const lines = await judged(cases);
  const refused = cases.filter((one, at) => lines[at]?.[0] !== one.name).map((one) => one.title);
  expect(refused).toEqual([]);
});

test("a line the engine's own parser refuses is no line the engine takes", async () => {
  const schema = {
    type: "object",
    properties: { odd: { type: "string", "x-argv": { option: "--odd" } } },
  };
  const asked = { title: "", name: "verify", schema, values: { odd: "one" } };
  expect((await judged([asked]))[0]?.[0]).toMatch(/refused:.*--odd/s);
});

test("the person is asked about what the engine says a command may do, and nothing else", async () => {
  const cases = commands.flatMap((command) => {
    const { values: needed } = filledIn(command, [], command.name);
    const { values: full } = filledIn(command, together(command), command.name);
    const alone = fieldsOf(command).map((one) => filledIn(command, [one], one.name).values);
    const chosen = fieldsOf(command).flatMap(({ name, argument }) =>
      (argument.enum ?? []).flatMap((one) => [
        { ...needed, [name]: one },
        { ...full, [name]: one },
      ]),
    );
    // One argument can undo what another does, so each is also taken out of all of them.
    const without = Object.keys(full).map((name) =>
      Object.fromEntries(Object.entries(full).filter(([other]) => other !== name)),
    );
    return [{}, ...alone, ...chosen, full, ...without].map((values) => ({ command, values }));
  });
  const engine = await saidBy<[string, string][][]>(APPLYING, cases);
  const app = cases.map(({ command, values }) => askedOf(command, values));
  expect(app.map((one) => one?.effects.map(({ kind, says }) => [kind, says]) ?? [])).toEqual(
    engine,
  );
  expect(app.filter((one) => one && one.unsaid.length > 0)).toEqual([]);
  expect(app.filter((one) => one === null).length).toBeGreaterThan(300);
  expect(app.filter((one) => one !== null).length).toBeGreaterThan(250);
});

test("the app has words for each kind of effect, and gives each yes but one that is more", () => {
  const effects = commands.flatMap((command) =>
    (command.effects ?? []).map((one) => ({ command, ...one })),
  );
  expect(new Set(effects.map((one) => one.kind))).toEqual(new Set(KINDS));
  const left = effects.filter(({ command, yes }) => yes && !givenByYes(command).has(yes));
  expect(left.map(({ command, yes }) => `${command.name} ${yes}`)).toEqual(MORE_THAN_A_YES);
});

test("the engine says of each path what it is, in words the app has a window for", () => {
  const paths = commands.flatMap(({ name, arguments: { properties } }) =>
    Object.entries(properties)
      .filter(([, one]) => [one["x-kind"], one.items?.["x-kind"]].includes("path"))
      .map(([path, one]) => ({ title: `${name} ${path}`, roles: one["x-path"] ?? [] })),
  );
  expect(paths.filter((one) => one.roles.length === 0)).toEqual([]);
  expect(new Set(paths.flatMap((one) => one.roles))).toEqual(new Set(["read", "folder", "write"]));
});

test("a number past its limits is refused by the form and by the engine", async () => {
  const past = commands.flatMap((command) =>
    fieldsOf(command)
      .filter(({ kind, argument }) => kind === "number" || argument.items?.type === "integer")
      .flatMap(({ name, argument }) => {
        const { minimum = Number.NaN, maximum } = argument.items ?? argument;
        const title = `${command.name} ${name}`;
        const { values } = filledIn(command, [], title);
        return [minimum - 1, ...(maximum === undefined ? [] : [maximum + 1])].map((value) => {
          const typed = argument.items ? [String(value)] : String(value);
          const { wrong } = filled(command, { ...begin(command), [name]: typed });
          expect(wrong[name], title).toMatchObject({ kind: argument.items ? "numbers" : "limits" });
          const given = { ...values, [name]: argument.items ? [value] : value };
          return { title, name: command.name, schema: command.arguments, values: given };
        });
      }),
  );
  expect(past.length).toBeGreaterThan(10);
  const lines = await judged(past);
  expect(past.filter((one, at) => lines[at]?.[0] === one.name).map((one) => one.title)).toEqual([]);
});

test("the commands that wait for another program are commands of the engine", () => {
  expect(commands.map((one) => one.name)).toEqual(expect.arrayContaining([...WAITING]));
});

test("an option that can be given without its value is written alone", async () => {
  const optional = commands.flatMap((command) =>
    fieldsOf(command)
      .filter((one) => one.kind === "optional-text" || one.kind === "optional-list")
      .map((field) => ({ command, field, title: `${command.name} ${field.name}` })),
  );
  expect(optional.length).toBeGreaterThan(2);
  // The form asks for the value of an option whose meaning without it the engine would refuse.
  const needing = optional.filter((one) => !canBeBare(one.field)).map((one) => one.title);
  expect(needing).toEqual([]);
  const lines = await judged(
    optional.map((one) => filledIn(one.command, [one.field], one.title, true)),
  );
  const refused = optional.filter((one, at) => !lines[at]?.includes(one.field.written));
  expect(refused.map((one) => one.title)).toEqual([]);
});
