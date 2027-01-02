// The engine's command for the rules of a journal, and what the page gives it by name.

import { fieldsOf as argumentsOf } from "../commands/form.ts";
import type { Capabilities } from "../engine/capabilities.ts";

export const JOURNAL = "journal";
/** The arguments of `journal` that the page gives by name. */
export const KNOWN = {
  ...{ json: "json", as: "as_", agreed: "agreed", value: "value", quote: "quote" },
  ...{ confirm: "confirm", none: "no_rule", open: "take_out" },
  ...{ propose: "propose", model: "model", type: "article_type", dry: "dry_run", yes: "yes" },
} as const;

/** Whether the engine can say the rules, be told what a person says of one, and have a model propose them. */
export function canSay({ commands }: Pick<Capabilities, "commands">): boolean {
  const command = commands.find(({ name }) => name === JOURNAL);
  const taken = command ? argumentsOf(command).map(({ name }) => name) : [];
  return Object.values(KNOWN).every((one) => taken.includes(one));
}
