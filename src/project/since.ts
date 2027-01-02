// Whether a project has changed since something was made of it, as far as the app was told.

import type { Project } from "./project.ts";

/** `unsure` where the app heard nothing for a while: the project is not watched, or was left. */
export type Since = "same" | "changed" | "unsure";

/** What follows a project hears of it. */
export type Heard = Pick<Project, "state" | "subscribe">;

/** Tells it now, and again when it is otherwise, until the project has changed or was left. What this
 * gives ends it before that. What the app builds there is a change `withBuilds` alone: the folder says
 * nothing of it. */
export function followed(
  project: Heard,
  tell: (since: Since) => void,
  { withBuilds = false } = {},
): () => void {
  const { changes: before, own } = project.state;
  let told: Since | null = null;
  let leaves = () => {};
  const hear = () => {
    const { folder, changing, changes, unwatched, ...now } = project.state;
    const isLeft = folder === null;
    const isBuilt = withBuilds && now.own !== own;
    const isChanged = !isLeft && (changing || changes !== before || isBuilt);
    // What changed while nothing was heard is not known once it is watched again either.
    const isUnsure = isLeft || unwatched !== null || told === "unsure";
    if (isLeft || isChanged) leaves();
    const since = isChanged ? "changed" : isUnsure ? "unsure" : "same";
    if (since === told) return;
    told = since;
    tell(since);
  };
  leaves = project.subscribe(hear);
  hear();
  return leaves;
}
