// Whether a project has changed since something was made of it, as far as the app was told.

import type { Project } from "./project.ts";

/** `unsure` where the app heard nothing for a while: the project is not watched, or was left. */
export type Since = "same" | "changed" | "unsure";

/** What follows a project hears of it. */
export type Heard = Pick<Project, "state" | "subscribe">;

/** Tells it now, and again when it is otherwise, until the project has changed or was left. What this
 * gives ends it before that. */
export function followed(project: Heard, tell: (since: Since) => void): () => void {
  const { changes: before } = project.state;
  let told: Since | null = null;
  let leaves = () => {};
  const hear = () => {
    const { folder, changing, changes, unwatched } = project.state;
    const isLeft = folder === null;
    const isChanged = !isLeft && (changing || changes !== before);
    // What changed while nothing was heard is not known once it is watched again either.
    const isUnsure = isLeft || unwatched !== null || told === "unsure";
    if (isLeft || isChanged) leaves();
    const now = isChanged ? "changed" : isUnsure ? "unsure" : "same";
    if (now === told) return;
    told = now;
    tell(now);
  };
  leaves = project.subscribe(hear);
  hear();
  return leaves;
}
