// What is said where a paper is already being worked in. Where it is an AI agent that works there, a job
// waits until its tool has ended. Where it is the person, in this window or in another, a job is refused.

import { useTranslation } from "react-i18next";
import type { Outcome } from "../engine/client.ts";

/** What a job does, or that it has not begun, since an agent's tool runs the command `waitsFor` in the
 * paper. The engine cannot always say which that is, and gives an empty name then. */
export function Doing({ says, waitsFor }: { says: string; waitsFor: string | null }) {
  const { t } = useTranslation();
  if (waitsFor === null) return says;
  return waitsFor === "" ? t("run.waiting_unnamed") : t("run.waiting", { command: waitsFor });
}

/** Why a job was refused: the person's own command that runs there, and where. */
export function Busy({
  outcome: { command, isElsewhere },
}: {
  outcome: Extract<Outcome, { kind: "busy" }>;
}) {
  const { t } = useTranslation();
  if (!isElsewhere) return t("run.busy", { command });
  return command === "" ? t("run.busy_elsewhere_unnamed") : t("run.busy_elsewhere", { command });
}
