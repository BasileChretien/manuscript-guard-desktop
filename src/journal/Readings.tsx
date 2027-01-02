// What models answered when they were given the journal's pages: how many of their rules say what the pages
// say, and how many do not and are shown as no rule.

import { useTranslation } from "react-i18next";
import { EngineText } from "../quoted.tsx";
import { By } from "./Proposals.tsx";
import type { Journal, Reading } from "./told.ts";

export function Readings({ told: { readings } }: { told: Journal }) {
  const { t } = useTranslation();
  if (readings.length === 0) return null;
  return (
    <section>
      <h3>{t("journal.read.title")}</h3>
      <ul className="parts">
        {readings.map((one) => (
          <li key={one.path}>
            <OneReading reading={one} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function OneReading({ reading }: { reading: Reading }) {
  const { t } = useTranslation();
  const { path, whyUnread, proposals, refused } = reading;
  const count = refused.reduce((all, { times }) => all + times, 0);
  if (whyUnread !== null) {
    return (
      <p className="wrong">
        {t("journal.read.unread")} <EngineText>{`${path}: ${whyUnread}`}</EngineText>
      </p>
    );
  }
  return (
    <>
      <p>
        <By reading={reading} says={t("journal.read.by")} />
      </p>
      <p>{t("journal.read.proposes", { count: proposals })}</p>
      {count > 0 && (
        <details>
          <summary>{t("journal.read.refused", { count })}</summary>
          <ul>
            {refused.map(({ says, times }) => (
              <li key={says}>
                {t("journal.read.times", { count: times })} <EngineText>{says}</EngineText>
              </li>
            ))}
          </ul>
        </details>
      )}
      <p>
        {t("journal.read.file")} <EngineText>{path}</EngineText>
      </p>
    </>
  );
}
