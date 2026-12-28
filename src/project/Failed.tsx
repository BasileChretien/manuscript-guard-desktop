import { useTranslation } from "react-i18next";
import { Box } from "../box.tsx";
import { Ended } from "../commands/RunView.tsx";
import type { Outcome } from "../engine/client.ts";
import { EngineText } from "../quoted.tsx";

/** What the app could not read of a project, how the engine's command ended, and what it printed. */
export function Failed({
  says,
  outcome,
  printed,
}: {
  says: string;
  outcome: Outcome;
  printed: string;
}) {
  const { t } = useTranslation();
  return (
    <>
      <p className="wrong">{says}</p>
      {outcome.kind !== "done" && (
        <p>
          <Ended outcome={outcome} found={false} />
        </p>
      )}
      {printed !== "" && (
        <Box label={t("run.printed")}>
          <EngineText>{printed.trim()}</EngineText>
        </Box>
      )}
    </>
  );
}
