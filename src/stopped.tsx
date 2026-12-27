// Why a process of the engine stopped, for whoever helps the person: what is known of it, and its last
// lines.

import { useTranslation } from "react-i18next";
import { Box } from "./box.tsx";
import type { Reason } from "./engine/heard.ts";
import { EngineText, OutsideText } from "./quoted.tsx";

export function Because({ reason }: { reason: Reason }) {
  const { t } = useTranslation();
  if ("said" in reason) {
    return (
      <p>
        <EngineText>{reason.said}</EngineText>
      </p>
    );
  }
  if ("part" in reason) return <p>{t("stopped.part", { part: reason.part })}</p>;
  if ("status" in reason) {
    const { status } = reason;
    return <p>{status === null ? t("stopped.no_status") : t("stopped.status", { status })}</p>;
  }
  const { code, quoted } = reason.fault;
  return (
    <>
      <p>{t(`stopped.faults.${code}`)}</p>
      {quoted !== null && (
        <Box label={t("stopped.reason")}>
          <OutsideText>{quoted}</OutsideText>
        </Box>
      )}
    </>
  );
}

export function Log({
  log,
  level: Heading = "h2",
}: {
  log: readonly string[];
  level?: "h2" | "h4";
}) {
  const { t } = useTranslation();
  if (log.length === 0) return null;
  return (
    <>
      <Heading>{t("log")}</Heading>
      <Box label={t("log")}>
        <EngineText>{log.join("\n")}</EngineText>
      </Box>
    </>
  );
}
