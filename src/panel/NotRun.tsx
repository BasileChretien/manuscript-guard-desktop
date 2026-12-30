import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Box } from "../box.tsx";
import { Busy } from "../commands/InUse.tsx";
import type { Outcome } from "../engine/client.ts";
import { EngineText } from "../quoted.tsx";
import { FaultWords } from "../settings/KeyAt.tsx";
import type { NotDone } from "./models.ts";

/** Why the engine did nothing. */
export function NotRun({ outcome }: { outcome: Exclude<Outcome, { kind: "done" }> }): ReactNode {
  const { t } = useTranslation();
  switch (outcome.kind) {
    case "busy":
      return <Busy outcome={outcome} />;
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

/** What the engine did not do, and why. */
export function Not({ title, done: { outcome, said } }: { title: string; done: NotDone }) {
  return (
    <div role="alert" className="wrong">
      <p>
        {title} {outcome.kind !== "done" && <NotRun outcome={outcome} />}
      </p>
      {said.trim() !== "" && (
        <Box label={title}>
          <EngineText>{said.trim()}</EngineText>
        </Box>
      )}
    </div>
  );
}
