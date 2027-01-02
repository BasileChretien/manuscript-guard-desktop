// The form of a command, drawn from what the engine says of its arguments. Nothing here knows any
// command: what a field takes, and what the engine would refuse, is read from the description.

import type { Argument, Command } from "../engine/capabilities.ts";
import { anyNumber, wholeNumber } from "./digits.ts";
import { pathFrom } from "./paths.ts";

export type FieldKind =
  | "switch"
  | "choice"
  | "number"
  /** A number that need not be whole. */
  | "decimal"
  | "text"
  | "path"
  | "list"
  /** An option that can be given without its value, or its values. */
  | "optional-text"
  | "optional-list";

export interface Field {
  name: string;
  kind: FieldKind;
  /** The option as it is typed at a terminal, or the argument's own name where it has none. */
  written: string;
  required: boolean;
  argument: Argument;
}

/** What the person has put in a field so far. */
export type Entry = boolean | string | readonly string[] | { on: boolean; text: string };
export type Entries = Readonly<Record<string, Entry>>;

/** Why the engine would refuse what a field holds. */
export type Wrong =
  | { kind: "missing" }
  /** A path that does not say where it is. */
  | { kind: "not-whole" }
  | { kind: "not-a-number" }
  | { kind: "not-decimal" }
  | { kind: "not-seconds" }
  | { kind: "limits"; least: number | null; most: number | null }
  /** A line of a list of numbers that is none, or that is past what each has to be within. */
  | { kind: "numbers"; least: number | null; most: number | null }
  | { kind: "count"; least: number; most: number | null }
  /** A line that is none of those the list takes. */
  | { kind: "choices"; choices: readonly string[] }
  | { kind: "together"; others: string[] };

export interface Filled {
  values: Record<string, unknown>;
  wrong: Record<string, Wrong>;
}

/** The fields of a command, those that must be given first, and then in the engine's order. */
export function fieldsOf(command: Command): Field[] {
  const required = new Set(command.arguments.required);
  const fields = Object.entries(command.arguments.properties).map(([name, argument]): Field => {
    const how = argument["x-argv"];
    return {
      name,
      kind: kindOf(argument),
      written: "option" in how ? how.option : name,
      required: required.has(name),
      argument,
    };
  });
  return [...fields.filter((one) => one.required), ...fields.filter((one) => !one.required)];
}

function kindOf(argument: Argument): FieldKind {
  if (argument.type === "boolean") return "switch";
  if (argument.type === "array") return isBare(argument) ? "optional-list" : "list";
  if (argument.type === "integer") return "number";
  if (argument.type === "number") return "decimal";
  if (argument["x-const"] !== undefined) return "optional-text";
  if (argument.enum) return "choice";
  return argument["x-kind"] === "path" ? "path" : "text";
}

/** Whether an empty list is the option given without a value, and not the option left out
 * (docs/serve.md of the engine, and its `command_line`). */
function isBare(argument: Argument): boolean {
  const how = argument["x-argv"];
  return "option" in how && !how.each && !argument.minItems && argument.default === undefined;
}

/** Whether the engine takes the option without its value: what it then means has to be a value it
 * takes. */
export function canBeBare({ kind, argument }: Field): boolean {
  return kind === "optional-list" || typeof argument["x-const"] === "string";
}

/** A form nobody has filled in yet. */
export function begin(command: Command): Entries {
  return Object.fromEntries(fieldsOf(command).map((field) => [field.name, empty(field.kind)]));
}

function empty(kind: FieldKind): Entry {
  if (kind === "switch") return false;
  if (kind === "list") return [];
  if (kind === "optional-text" || kind === "optional-list") return { on: false, text: "" };
  return "";
}

/** The values for the engine, and what it would refuse. A field left as it was gives no value, so
 * that the engine's own default holds. */
export function filled(command: Command, entries: Entries): Filled {
  const fields = fieldsOf(command);
  const values: Filled["values"] = {};
  const wrong: Filled["wrong"] = {};
  for (const field of fields) {
    const value = valueFrom(field, entries[field.name] ?? empty(field.kind));
    if (value !== undefined) values[field.name] = value;
    const why = refused(field, value);
    if (why) wrong[field.name] = why;
  }
  for (const group of command.arguments["x-exclusive"] ?? []) {
    const given = fields.filter((one) => group.includes(one.name) && one.name in values);
    if (given.length < 2) continue;
    for (const field of given) {
      const others = given.filter((one) => one !== field).map((one) => one.written);
      wrong[field.name] = { kind: "together", others };
    }
  }
  return { values, wrong };
}

function valueFrom({ kind, argument }: Field, entry: Entry): unknown {
  const isPath = [argument["x-kind"], argument.items?.["x-kind"]].includes("path");
  const plain = isPath ? pathFrom : (text: string) => text.trim();
  const isOfNumbers = argument.items?.type === "integer";
  const lines = (all: readonly string[]) => {
    const texts = all.map(plain).filter((one) => one !== "");
    return isOfNumbers ? texts.map((one) => wholeNumber(one) ?? one) : texts;
  };
  if (kind === "switch") {
    const how = argument["x-argv"];
    return entry === true && "sets" in how ? how.sets : undefined;
  }
  if (typeof entry === "string") {
    const text = plain(entry);
    if (text === "") return undefined;
    if (kind === "number") return wholeNumber(text) ?? text;
    if (kind === "decimal") return anyNumber(text) ?? text;
    return argument["x-kind"] === "seconds" ? String(wholeNumber(text) ?? text) : text;
  }
  if (typeof entry === "object" && "on" in entry) {
    if (!entry.on) return undefined;
    if (kind === "optional-list") return lines(entry.text.split("\n"));
    return plain(entry.text) || argument["x-const"];
  }
  if (typeof entry === "boolean") return undefined;
  const given = lines(entry);
  return given.length > 0 ? given : undefined;
}

function refused(field: Field, value: unknown): Wrong | undefined {
  const { kind, argument, required } = field;
  if (value === undefined) return required ? { kind: "missing" } : undefined;
  if (typeof value === "number" && !isWithin(value, argument)) {
    return { kind: "limits", ...limitsOf(argument) };
  }
  if (argument["x-kind"] === "seconds" && !/^[1-9]\d*$/.test(String(value))) {
    return { kind: "not-seconds" };
  }
  if (kind === "number" && typeof value !== "number") return { kind: "not-a-number" };
  if (kind === "decimal" && typeof value !== "number") return { kind: "not-decimal" };
  if (kind === "optional-text" && value === argument["x-const"] && !canBeBare(field)) {
    return { kind: "missing" };
  }
  if (!Array.isArray(value)) return undefined;
  const { items } = argument;
  if (items?.type === "integer" && !value.every((one) => isWithin(one, items))) {
    return { kind: "numbers", ...limitsOf(items) };
  }
  const choices = items?.enum;
  if (choices && !value.every((one) => choices.includes(one))) return { kind: "choices", choices };
  const { minItems: least = 0, maxItems: most = null } = argument;
  const fits = value.length >= least && (most === null || value.length <= most);
  return fits ? undefined : { kind: "count", least, most };
}

/** What a number has to be within. */
type Limits = Pick<Argument, "minimum" | "maximum">;

const limitsOf = ({ minimum, maximum }: Limits) => ({
  least: minimum ?? null,
  most: maximum ?? null,
});

function isWithin(value: unknown, limits: Limits): boolean {
  const { least, most } = limitsOf(limits);
  return typeof value === "number" && value >= (least ?? value) && value <= (most ?? value);
}
