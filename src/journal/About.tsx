// Which journal's rules these are, and from which pages they were read.

import { useTranslation } from "react-i18next";
import { EngineText, OutsideText } from "../quoted.tsx";
import type { Journal, Page } from "./told.ts";

export function About({ told: { profile, pages } }: { told: Journal }) {
  const { t } = useTranslation();
  if (!profile) return null;
  return (
    <section>
      <h2>{t("journal.about.title")}</h2>
      {profile.articleType !== null && (
        <p>
          {t("journal.about.article")} <OutsideText>{profile.articleType}</OutsideText>
        </p>
      )}
      <p>
        {t("journal.about.file")} <EngineText>{profile.path}</EngineText>
      </p>
      {pages.length === 0 ? (
        <p className="note">{t("journal.about.no_pages")}</p>
      ) : (
        <ul className="parts" aria-label={t("journal.about.pages")}>
          {pages.map((one) => (
            <li key={one.path}>
              <OnePage page={one} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function OnePage({ page: { path, kind, url, readOn, sha256, isAsRecorded } }: { page: Page }) {
  const { t } = useTranslation();
  const date = dayOf(readOn);
  return (
    <>
      {t(`journal.about.kinds.${kind}`)} <EngineText>{path}</EngineText>
      {url !== null && (
        <span className="said">
          {t("journal.about.from")} <OutsideText>{url}</OutsideText>
        </span>
      )}
      {date && <span className="said">{t("journal.about.on", { date })}</span>}
      {sha256 === null && <span className="said">{t("journal.about.absent")}</span>}
      {isAsRecorded === false && <span className="said">{t("journal.about.changed")}</span>}
    </>
  );
}

/** A day as the engine writes it, or `null` where it is none. */
export function dayOf(text: string | null): Date | null {
  const day = text === null ? null : new Date(text);
  return day && !Number.isNaN(day.getTime()) ? day : null;
}
