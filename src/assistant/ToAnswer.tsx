// Says on the project's page that changes of the assistant's wait for the person.

import { useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import type { Proposals } from "./proposals.ts";

export function ToAnswer({ proposals, go }: { proposals: Proposals; go: () => void }) {
  const { t } = useTranslation();
  const { asks } = useSyncExternalStore(proposals.subscribe, () => proposals.state);
  const count = proposals.waiting.length + asks.length;
  if (count === 0) return null;
  return (
    <div className="note">
      <p>{t("assistant.proposed.title", { count })}</p>
      <Button className="quiet-button" onPress={go}>
        {t("assistant.proposed.go")}
      </Button>
    </div>
  );
}
