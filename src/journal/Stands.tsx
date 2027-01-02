// Where the rules of the journal stand, in a word and a sentence or two.

import { useTranslation } from "react-i18next";
import { Doing } from "../commands/InUse.tsx";
import { EngineText, OutsideText } from "../quoted.tsx";
import { type RulesState, standingOf } from "./journal.ts";

/** The journal, by the name its rules give it, or by what `paper.yaml` calls it. */
export function JournalName({ told }: Pick<RulesState, "told">) {
  const name = told?.profile?.name ?? told?.target ?? null;
  return (
    name !== null && (
      <p className="journal-name">
        <OutsideText>{name}</OutsideText>
      </p>
    )
  );
}

/** What the engine does now for what the person pressed. Of a rule, it is said at that rule. */
export function Now({ state: { doing, waitsFor } }: { state: RulesState }) {
  const { t } = useTranslation();
  if (!doing) return null;
  const isAnswered = doing === "answered";
  return <Doing says={t(`journal.doing.${doing}`)} {...{ waitsFor, isAnswered }} />;
}

export function Stands({ state }: { state: RulesState }) {
  const { t } = useTranslation();
  const stands = standingOf(state);
  return (
    <div role="status">
      <p>
        <span className="chip" data-stands={stands.kind}>
          {t(`journal.is.${stands.kind}`)}
        </span>{" "}
        {stands.kind === "left" || stands.kind === "done" ? (
          <>
            {stands.kind === "left" &&
              `${t("journal.count.unconfirmed", { count: stands.unconfirmed })} `}
            {t("journal.count.confirmed", { count: stands.confirmed })}
          </>
        ) : (
          t(`journal.stands.${stands.kind}`)
        )}{" "}
        {stands.kind === "unread" && <EngineText>{state.told?.profile?.whyUnread}</EngineText>}
        {"proposed" in stands &&
          stands.proposed > 0 &&
          `${t("journal.count.proposed", { count: stands.proposed })} `}
        {"open" in stands && stands.open > 0 && t("journal.count.open", { count: stands.open })}
      </p>
    </div>
  );
}
