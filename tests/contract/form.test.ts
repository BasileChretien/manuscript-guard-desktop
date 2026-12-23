// What the form of each command gives is what the pinned engine takes. The engine's own library
// judges it, on the engine's own description, and nothing is run.

import { once } from "node:events";
import { text } from "node:stream/consumers";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type PinnedEngine, startPinnedEngine, startPython } from "../../scripts/pinned-engine.ts";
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

/** Options that a terminal takes without their value and the engine does not: it describes the value
 * as text, and says that without it the value is `true`. The form asks for the value. */
const REFUSED_BARE = ["checker check"];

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

/** For each case the command line the engine writes, or why it refuses the values. */
async function judged(cases: Case[]): Promise<string[][]> {
  const python = startPython(["-c", JUDGE]);
  python.stdin.end(JSON.stringify(cases));
  const [said, log] = await Promise.all([text(python.stdout), text(python.stderr)]);
  if (python.exitCode === null) await once(python, "close");
  expect(log).toBe("");
  return JSON.parse(said);
}

/** Something a person could put in a field. */
function example({ kind, argument }: Field): Entry {
  if (kind === "switch") return true;
  if (kind === "choice") return argument.enum?.at(-1) ?? "";
  if (kind === "number" || argument["x-kind"] === "seconds") return "3";
  if (kind === "list") return Array(argument.minItems ?? 2).fill("論文 one");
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

test("the engine takes each field of each command, alone and with the others", async () => {
  const cases = commands.flatMap((command) => {
    const fields = fieldsOf(command);
    const apart = new Set((command.arguments["x-exclusive"] ?? []).flatMap((one) => one.slice(1)));
    const together = fields.filter((one) => !apart.has(one.name));
    return [
      filledIn(command, [], command.name),
      filledIn(command, together, `${command.name} in full`),
      ...fields.map((one) => filledIn(command, [one], `${command.name} ${one.name}`)),
    ];
  });
  expect(cases.length).toBeGreaterThan(300);
  const lines = await judged(cases);
  const refused = cases.filter((one, at) => lines[at]?.[0] !== one.name).map((one) => one.title);
  expect(refused).toEqual([]);
});

test("a line the engine's own parser refuses is no line the engine takes", async () => {
  const verify = commands.find((one) => one.name === "verify");
  const values = { timeout: "ten" };
  const asked = { title: "", name: "verify", schema: verify?.arguments, values };
  expect((await judged([asked]))[0]?.[0]).toMatch(/refused:.*--timeout/s);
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
  const needing = optional.filter((one) => !canBeBare(one.field)).map((one) => one.title);
  expect(needing).toEqual(REFUSED_BARE);
  const bare = optional.filter((one) => canBeBare(one.field));
  expect(bare.length).toBeGreaterThan(2);
  const lines = await judged(
    bare.map((one) => filledIn(one.command, [one.field], one.title, true)),
  );
  const refused = bare.filter((one, at) => !lines[at]?.includes(one.field.written));
  expect(refused.map((one) => one.title)).toEqual([]);
});
