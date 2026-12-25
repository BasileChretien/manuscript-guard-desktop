// What a command may do beyond the paper's folder, as the engine says it (its docs/serve.md, "What a
// command may do"), and so what the person is asked before it runs. What the engine does not say, or
// says in a shape the app cannot read, is never taken for nothing.

import type { Command, Condition, Effect } from "../engine/capabilities.ts";

/** The kinds of effect the app has words for. */
export const KINDS = ["sends", "installs", "act", "terminal", "runs"] as const;

export interface Asking {
  effects: readonly Effect[];
  /** What the engine does not say the effect of: the command itself, or these of its arguments, as
   * they are written. */
  unsaid: "command" | readonly string[];
}

type Values = Readonly<Record<string, unknown>>;

/** What the person is asked before the command runs with these values, or `null` where that is
 * nothing. */
export function askedOf(command: Command, values: Values): Asking | null {
  const said = saidOf(command);
  if (!said) return { effects: [], unsaid: "command" };
  const effects = said.effects.filter(
    ({ when, unless }) =>
      when.every((one) => holds(one, values)) && !unless.some((one) => holds(one, values)),
  );
  const { properties } = command.arguments;
  const unsaid = said.undeclared
    .filter((name) => name in values)
    .map((name) => {
      const how = properties[name]?.["x-argv"];
      return how && "option" in how ? how.option : name;
    });
  return effects.length + unsaid.length > 0 ? { effects, unsaid } : null;
}

/** The flags that give the person's yes to these effects. */
export function yesTo(command: Command, effects: readonly Effect[]): Record<string, unknown> {
  const given = effects.flatMap(({ yes }): [string, unknown][] => {
    const how = yes === null ? undefined : command.arguments.properties[yes]?.["x-argv"];
    return yes !== null && how && "sets" in how ? [[yes, how.sets]] : [];
  });
  return Object.fromEntries(given);
}

/** The flags that are not in the form, since the app gives them once the person has said yes. One
 * that takes more than a yes is, such as the plan that `doctor` is to follow. */
export const givenByYes = (command: Command): ReadonlySet<string> =>
  new Set(Object.keys(yesTo(command, saidOf(command)?.effects ?? [])));

/** Whether the condition holds, as the engine works it out: a flag that is off is not given. */
function holds({ argument, among }: Condition, values: Values): boolean {
  const value = values[argument];
  if (value === undefined || value === null || value === false) return false;
  return !among || [value].flat().some((one) => among.includes(String(one)));
}

/** What the engine says of the command, where the app can read all of it. */
function saidOf({ effects, undeclared }: Command) {
  if (!Array.isArray(effects) || !Array.isArray(undeclared)) return null;
  return effects.every(isEffect) ? { effects, undeclared } : null;
}

function isEffect(one: Partial<Effect>): one is Effect {
  const { kind, says, when, unless, yes } = one;
  if (typeof kind !== "string" || typeof says !== "string") return false;
  if (yes !== null && typeof yes !== "string") return false;
  return [when, unless].every((all) => Array.isArray(all) && all.every(isCondition));
}

/** One with more to it than the app reads could hold where the app thinks that it does not. */
const isCondition = ({ argument, among, ...more }: Condition): boolean =>
  typeof argument === "string" &&
  (among === undefined || Array.isArray(among)) &&
  Object.keys(more).length === 0;
