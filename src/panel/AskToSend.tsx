// The question before a paper leaves the computer: what is sent, to whom and on what terms.

import { useTranslation } from "react-i18next";
import type { Terms } from "../engine/providers.ts";
import { askedOf, type Sending } from "../engine/sending.ts";
import { Question } from "../question.tsx";
import { EngineText, PersonText } from "../quoted.tsx";
import { Added, kilobytes, Models, whoIs } from "./Statement.tsx";

interface Given {
  sending: Sending;
  open: boolean;
  answer: (yes: boolean) => void;
}

export function AskToSend({ sending, open, answer }: Given) {
  const { t } = useTranslation();
  const { design, project, sends } = sending;
  return (
    <Question
      title={t(design ? "ask_panel.title_design" : "ask_panel.title")}
      open={open}
      answer={answer}
      yes={t("ask_panel.yes")}
      no={t("ask.no")}
    >
      <p>
        {t("panel.of")} <PersonText>{project}</PersonText>
      </p>
      <p>{t("ask_panel.files")}</p>
      <ul>
        {sends.files.map(({ name }) => (
          <li key={name}>
            <PersonText>{name}</PersonText>
          </li>
        ))}
      </ul>
      <p>{t("ask_panel.to")}</p>
      <dl>
        {askedOf(sending).map((one) => (
          <div key={one.provider}>
            <dt>
              <EngineText>{whoIs(sending, one)}</EngineText>
            </dt>
            <dd>
              {t("panel.calls_to", { count: one.calls, size: kilobytes(one.bytes) })}{" "}
              <EngineText>{`${one.host} (${one.where})`}</EngineText>
            </dd>
            <dd>
              <Models sending={sending} to={one} />
            </dd>
            {!one.builtin && (
              <dd className="wrong">
                <Added to={one} />
              </dd>
            )}
            {one.terms ? (
              <Said terms={one.terms} />
            ) : (
              <dd className="wrong">{t("ask_panel.no_terms")}</dd>
            )}
          </div>
        ))}
      </dl>
      <p>{t("ask_panel.back")}</p>
    </Question>
  );
}

/** What a provider says it does with a text, and the day its pages were read. */
function Said({ terms }: { terms: Terms }) {
  const { t } = useTranslation();
  return (
    <>
      {(["trained", "kept", "mind"] as const).map(
        (what) =>
          terms[what] && (
            <dd key={what}>
              {t(`terms.${what}`)} <EngineText>{terms[what]}</EngineText>
            </dd>
          ),
      )}
      {terms.pages.length > 0 && <dd>{t("ask_panel.read", { date: new Date(terms.read) })}</dd>}
    </>
  );
}
