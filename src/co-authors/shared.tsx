// What the parts of the co-authors' page say in the same way: a moment, an answer, and lines of the
// engine's.

import { useTranslation } from "react-i18next";
import { EngineText, PersonText } from "../quoted.tsx";
import { answerIn } from "./told.ts";

/** A moment that a file gives, as it is written there where it is none that can be read. */
export function When({ at }: { at: string }) {
  const { t } = useTranslation();
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return <PersonText>{at}</PersonText>;
  // A day alone is that day wherever it is read.
  return /^\d{4}-\d\d-\d\d$/.test(at)
    ? t("co_authors.day", { date })
    : t("co_authors.at", { date });
}

/** What an answer says. A file that was changed by hand can have a word there that is no answer. */
export function Says({ status }: { status: string }) {
  const { t } = useTranslation();
  const answer = answerIn(status);
  if (answer) return <strong>{t(`co_authors.answer.${answer}`)}</strong>;
  return (
    <>
      {t("co_authors.answer.other")} <PersonText>{status}</PersonText>
    </>
  );
}

export function Lines({ lines }: { lines: readonly string[] }) {
  if (lines.length === 0) return null;
  return (
    <ul>
      {lines.map((line, place) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: one thing can be said twice
        <li key={place}>
          <EngineText>{line}</EngineText>
        </li>
      ))}
    </ul>
  );
}
