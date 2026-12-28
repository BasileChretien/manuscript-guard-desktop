// The question before an author declares: all that is declared in their name, and what goes with it.

import { useTranslation } from "react-i18next";
import { askedOf as effectsOf } from "../commands/effects.ts";
import type { Command } from "../engine/capabilities.ts";
import { Question } from "../question.tsx";
import { EngineText, PersonText } from "../quoted.tsx";
import type { Asked, Gone } from "./declaring.ts";
import type { Purpose } from "./told.ts";
import { Uses } from "./Uses.tsx";

interface Given {
  command: Command;
  /** What is asked, or null where nothing is now. */
  asked: Asked | null;
  purposes: readonly Purpose[];
  answer: (yes: boolean) => void;
}

export function AskToDeclare({ command, asked, purposes, answer }: Given) {
  const { t } = useTranslation();
  const effects = asked ? (effectsOf(command, asked.values)?.effects ?? []) : [];
  return (
    <Question
      title={t("ai_use.question.title", { name: asked?.by ?? "" })}
      open={asked !== null}
      answer={answer}
      yes={t("ai_use.question.yes")}
      no={t("ask.no")}
    >
      <p>
        {t("ai_use.question.says")}{" "}
        <EngineText>{effects.map((one) => one.says).join(" ")}</EngineText>
      </p>
      {asked && (
        <>
          <p>{t("ai_use.question.declares")}</p>
          <Uses uses={asked.uses} purposes={purposes} />
          {asked.reviewed && <p>{t("ai_use.reviewed.is")}</p>}
          <Goes gone={asked.gone} purposes={purposes} />
        </>
      )}
    </Question>
  );
}

/** What stands in authors.yaml now, and is taken out by a yes. */
function Goes({
  gone: { uses, reviewed, unread, by },
  purposes,
}: {
  gone: Gone;
  purposes: readonly Purpose[];
}) {
  const { t } = useTranslation();
  if (uses.length === 0 && !reviewed && unread.length === 0 && by === null) return null;
  return (
    <div className="gone">
      <p className="wrong">{t("ai_use.question.gone")}</p>
      {by !== null && (
        <p>
          {t("ai_use.question.by")} <PersonText>{by}</PersonText>
        </p>
      )}
      {uses.length > 0 && <Uses uses={uses} purposes={purposes} />}
      {reviewed && <p>{t("ai_use.reviewed.is")}</p>}
      {unread.length > 0 && (
        <ul>
          {unread.map((one) => (
            <li key={one}>
              <PersonText>{one}</PersonText>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
