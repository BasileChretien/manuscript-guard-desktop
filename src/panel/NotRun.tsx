import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { Outcome } from "../engine/client.ts";
import { EngineText } from "../quoted.tsx";
import { FaultWords } from "../settings/KeyAt.tsx";

/** Why the engine did nothing. */
export function NotRun({ outcome }: { outcome: Exclude<Outcome, { kind: "done" }> }): ReactNode {
  const { t } = useTranslation();
  switch (outcome.kind) {
    case "busy":
      return t("run.busy", { command: outcome.command });
    case "refused":
      return (
        <>
          {t("run.refused")} <EngineText>{outcome.said}</EngineText>
        </>
      );
    case "unsent":
      return (
        <>
          {t("panel.unsent")} <FaultWords fault={outcome.fault} />
        </>
      );
    default:
      return t(`run.${outcome.kind}`);
  }
}
