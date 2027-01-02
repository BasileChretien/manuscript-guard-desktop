// The words of the journal's page that a rule was read from, as they stand on it. A right sentence can be
// the rule of another type of article, and only the lines around it say so.

import { useTranslation } from "react-i18next";
import { EngineText, OutsideText } from "../quoted.tsx";
import type { ByHand, Place } from "./told.ts";

export function Where({ quote, places, times }: Omit<ByHand, "rule">) {
  const { t } = useTranslation();
  if (quote === null) return <p className="note">{t("journal.no_words")}</p>;
  const [first, ...others] = places;
  if (!first) {
    return (
      <>
        <blockquote>
          <OutsideText>{quote}</OutsideText>
        </blockquote>
        <p className="note">{t("journal.not_there")}</p>
      </>
    );
  }
  return (
    <>
      <OnPage place={first} />
      {others.length > 0 && (
        <details>
          <summary>{t("journal.more_places", { count: times })}</summary>
          {others.map((one) => (
            <OnPage key={`${one.page} ${one.line} ${one.before}`} place={one} />
          ))}
        </details>
      )}
    </>
  );
}

function OnPage({ place: { page, line, before, words, after } }: { place: Place }) {
  const { t } = useTranslation();
  return (
    <>
      <p>
        {t("journal.on_page", { line })} <EngineText>{page}</EngineText>
      </p>
      <blockquote className="on-page">
        <OutsideText>
          {before}
          <mark>{words}</mark>
          {after}
        </OutsideText>
      </blockquote>
    </>
  );
}
