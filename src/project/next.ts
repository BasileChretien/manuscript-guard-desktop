// What to do now, as the engine's `next --json` says it.

import { shown } from "../commands/paths.ts";
import type { Capabilities } from "../engine/capabilities.ts";

const SCHEMA = "manuscript-guard/next/2";

/** What the folder is. Only a project can be checked. */
export const KINDS = ["none", "missing", "authors-only", "unreadable", "project"] as const;
export type Kind = (typeof KINDS)[number];

/** Who does it: an agent may, the author does, or an agent once the author has said yes. */
export const WHO = ["agent", "author", "ask-author"] as const;
export type Who = (typeof WHO)[number];

export interface Action {
  id: string;
  title: string;
  why: string;
  who: Who;
  /** The skill that answers it, for a person who works with an agent. */
  skill: string | null;
  /** What to type at a terminal, where a command does it. */
  command: string | null;
  /** The engine's command that is, which the app has as a tool. */
  tool: string | null;
  /** What it is about, the first of them where there are many. */
  places: { message: string; path: string | null; line: number | null }[];
  choice: {
    question: string;
    options: { label: string; effect: string; advised: boolean }[];
  } | null;
  /** What only the authors can answer, and where the answer goes. */
  asked: { question: string; why: string; where: string }[];
}

export interface Next {
  kind: Kind;
  /** The project's own folder, which can be above the one that was named. */
  root: string;
  /** Why the project cannot be read. */
  error: string | null;
  stage: { name: string; says: string | null } | null;
  notes: string[];
  /** The first is the one to begin with. */
  actions: Action[];
}

/** Whether the engine's `check` can say this too, from the one run in which it checks the project. */
export const joinsNext = ({ commands }: Pick<Capabilities, "commands">): boolean =>
  commands.some((one) => one.name === "check" && "next" in one.arguments.properties);

/** What the engine said, or `null` where any of it cannot be read: a step left out would be one the
 * person is never told of. */
export function readNext(json: unknown): Next | null {
  if (!isObject(json) || json.schema !== SCHEMA) return null;
  const { project, stage } = json;
  if (!isObject(project) || !isObject(stage)) return null;
  const kind = KINDS.find((one) => one === project.kind);
  const root = text(json.root);
  const notes = each(json.notes, text);
  const actions = each(json.actions, readAction);
  if (!kind || root === null || !notes || !actions) return null;
  const name = text(stage.current);
  return {
    kind,
    root: shown(root),
    error: text(project.error),
    stage: name === null ? null : { name, says: text(stage.description) },
    notes,
    actions,
  };
}

function readAction(one: unknown): Action | null {
  if (!isObject(one)) return null;
  const [id, title, why] = [text(one.id), text(one.title), text(one.why)];
  const who = WHO.find((known) => known === one.who);
  const places = each(one.findings, readPlace);
  const asked = each(one.asked ?? [], readAsked);
  const choice = one.choice ? readChoice(one.choice) : null;
  if (id === null || title === null || why === null || !who || !places || !asked) return null;
  if (one.choice && !choice) return null;
  const [skill, command] = [text(one.skill), text(one.command)];
  const tool = Array.isArray(one.argv) ? text(one.argv[0]) : null;
  return { id, title, why, who, skill, command, tool, places, choice, asked };
}

function readPlace(one: unknown): Action["places"][number] | null {
  if (!isObject(one)) return null;
  const message = text(one.message);
  const line = typeof one.line === "number" ? one.line : null;
  return message === null ? null : { message, path: text(one.path), line };
}

function readAsked(one: unknown): Action["asked"][number] | null {
  if (!isObject(one)) return null;
  const [question, why, where] = [text(one.question), text(one.why), text(one.answered_in)];
  return question === null || why === null || where === null ? null : { question, why, where };
}

function readChoice(one: unknown): Action["choice"] {
  if (!isObject(one)) return null;
  const question = text(one.question);
  const options = each(one.options, (option) => {
    if (!isObject(option)) return null;
    const [label, effect] = [text(option.label), text(option.effect)];
    if (label === null || effect === null) return null;
    return { label, effect, advised: option.id === one.recommended };
  });
  return question === null || !options ? null : { question, options };
}

/** Every one of a list as `read` reads it, or `null` where it cannot read one. */
function each<T>(all: unknown, read: (one: unknown) => T | null): T[] | null {
  if (!Array.isArray(all)) return null;
  const found = all.map(read).filter((one) => one !== null);
  return found.length === all.length ? found : null;
}

const isObject = (one: unknown): one is Record<string, unknown> =>
  typeof one === "object" && one !== null && !Array.isArray(one);
const text = (one: unknown): string | null => (typeof one === "string" ? one : null);
