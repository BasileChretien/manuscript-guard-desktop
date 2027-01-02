// The line of the journal in "Send it": whose rules the paper is held to, whether a person confirmed them,
// and the way to them.

import { useEffect, useId, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { Not } from "../panel/NotRun.tsx";
import type { Followed } from "../project/of-paper.ts";
import type { RulesOf } from "./journal.ts";
import { JournalName, Stands } from "./Stands.tsx";

export interface JournalWay {
  rules: RulesOf;
  /** Leads to them. */
  go: () => void;
}

export function JournalLine({ rules, go, project }: JournalWay & { project: Followed }) {
  const { t } = useTranslation();
  const id = useId();
  const state = useSyncExternalStore(rules.subscribe, () => rules.state);
  useEffect(() => rules.enter(project), [rules, project]);
  return (
    <section aria-labelledby={id}>
      <h2 id={id}>{t("journal.title")}</h2>
      <JournalName told={state.told} />
      <Stands state={state} />
      {state.failed && <Not title={t("journal.failed")} done={state.failed} />}
      <div className="buttons">
        <Button className="main-button" onPress={go}>
          {t("journal.open")}
        </Button>
      </div>
    </section>
  );
}
