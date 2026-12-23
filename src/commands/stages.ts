// Every command, under the stages of the work the engine names.

import type { Capabilities, Command, WorkStage } from "../engine/capabilities.ts";

export interface Staged {
  /** Null for the commands no feature names, which are listed all the same. */
  stage: WorkStage | null;
  commands: Command[];
}

/** The stages that have commands, in the engine's order. A command with features in two stages is
 * under both. */
export function byStage({ work_stages, features, commands }: Capabilities): Staged[] {
  const named = new Set(features.flatMap((one) => one.commands ?? []));
  const staged = work_stages.map((stage): Staged => {
    const here = features.filter((one) => one.stage === stage.id);
    const names = new Set(here.flatMap((one) => one.commands ?? []));
    return { stage, commands: commands.filter((one) => names.has(one.name)) };
  });
  const rest = { stage: null, commands: commands.filter((one) => !named.has(one.name)) };
  return [...staged, rest].filter((one) => one.commands.length > 0);
}

/** The commands whose name or line of help has every word of `text`. */
export function matching(commands: readonly Command[], text: string): Command[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  return commands.filter(({ name, help }) => {
    const said = `${name} ${help}`.toLowerCase();
    return words.every((word) => said.includes(word));
  });
}

/** The commands that wait for a program at the other end, which a person cannot be. */
export const WAITING: readonly string[] = ["serve", "lsp", "mcp"];

export function waitsForAnother({ name }: Command): boolean {
  return WAITING.includes(name);
}
