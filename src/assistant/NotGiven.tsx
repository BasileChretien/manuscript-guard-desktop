import { useTranslation } from "react-i18next";
import { EngineText } from "../quoted.tsx";
import { FaultWords } from "../settings/KeyAt.tsx";
import type { NotGiven as Got } from "./assistant.ts";

/** What the engine did not do, and why. */
export function NotGiven({ title, got }: { title: string; got: Got }) {
  const { t } = useTranslation();
  return (
    <p role="alert" className="wrong">
      {title} {got.kind === "refused" && <EngineText>{got.said}</EngineText>}
      {got.kind === "unsent" && <FaultWords fault={got.fault} />}
      {got.kind === "lost" && t("run.lost")}
      {got.kind === "unreadable" && t("assistant.unreadable")}
    </p>
  );
}
