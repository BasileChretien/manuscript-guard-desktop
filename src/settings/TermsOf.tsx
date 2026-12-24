import { useTranslation } from "react-i18next";
import type { Terms } from "../engine/providers.ts";
import { EngineText } from "../quoted.tsx";

/** What a provider's own pages say it does with what it is sent, in the engine's words. */
export function TermsOf({ terms }: { terms: Terms }) {
  const { t } = useTranslation();
  const said = [
    ["trained", terms.trained],
    ["kept", terms.kept],
    ["nothing_kept", terms.nothing_kept],
    ["mind", terms.mind],
  ] as const;
  return (
    <>
      <dl>
        {said.map(
          ([what, words]) =>
            words && (
              <div key={what}>
                <dt>{t(`terms.${what}`)}</dt>
                <dd>
                  <EngineText>{words}</EngineText>
                </dd>
              </div>
            ),
        )}
      </dl>
      {terms.pages.length > 0 && <p>{t("terms.read", { date: new Date(terms.read) })}</p>}
      <ul>
        {terms.pages.map(({ title, url }) => (
          <li key={url}>
            {/* The shell opens it in the person's browser, where its host is one the app knows. */}
            <a href={url} target="_blank" rel="noreferrer">
              <EngineText>{title}</EngineText>
            </a>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Whether a provider trains its models on what it is sent, in two or three words. */
export function Trains({ terms }: { terms: Terms | null }) {
  const { t } = useTranslation();
  const trains = terms?.trains ?? "unknown";
  return (
    <span className="chip" data-trains={trains}>
      {t(`terms.trains.${trains}`)}
    </span>
  );
}
