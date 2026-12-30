// The journal's letters, which other people wrote in confidence: each round is asked about apart, and
// the model is given nothing of one before the person's yes to it.

import { useEffect, useRef, useState } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import type { Letter } from "../engine/assistant.ts";
import { Question } from "../question.tsx";
import { EngineText, PersonText } from "../quoted.tsx";
import type { Assistant, Talk } from "./assistant.ts";
import { Whom } from "./Before.tsx";

export function Letters({ assistant, talk }: { assistant: Assistant; talk: Talk }) {
  const { t } = useTranslation();
  const [asked, setAsked] = useState<Letter | null>(null);
  const { letters, over } = talk;
  const title = useRef<HTMLHeadingElement>(null);
  const agreed = letters?.filter((one) => assistant.isAgreed(one)).length ?? 0;
  const was = useRef(agreed);
  useEffect(() => {
    // The button that asked has gone with the yes, and the focus with it.
    if (agreed > was.current && document.activeElement === document.body) title.current?.focus();
    was.current = agreed;
  }, [agreed]);
  if (letters === null) return <p className="note">{t("assistant.letter.unread")}</p>;
  if (letters.length === 0 || over) return null;
  const stopped = letters.filter((one) => one.fingerprint === null || one.stops.length > 0);
  const free = letters.filter((one) => !stopped.includes(one));
  const waiting = free.filter((one) => !assistant.isAgreed(one));
  const rounds = waiting.map((one) => String(one.round));
  return (
    <section className="note letters" aria-label={t("assistant.letter.title")}>
      <h3 ref={title} tabIndex={-1}>
        {t("assistant.letter.title")}
      </h3>
      {waiting.length > 0 && <p>{t("assistant.letter.says", { count: rounds.length, rounds })}</p>}
      {free
        .filter((one) => !waiting.includes(one))
        .map(({ round }) => (
          <p key={round}>{t("assistant.letter.agreed", { round })}</p>
        ))}
      {stopped.map(({ round, stops }) => (
        <div key={round}>
          <p>{t("assistant.letter.stops", { round })}</p>
          <ul>
            {stops.map((one) => (
              <li key={one}>
                <EngineText>{one}</EngineText>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <div className="buttons">
        {waiting.map((one) => (
          <Button key={one.round} className="quiet-button" onPress={() => setAsked(one)}>
            {t("assistant.letter.ask", { round: one.round })}
          </Button>
        ))}
      </div>
      {asked && (
        <Question
          title={t("assistant.letter.question", { round: asked.round })}
          open
          yes={t("assistant.letter.yes")}
          no={t("ask.no")}
          answer={(yes) => {
            setAsked(null);
            if (yes) assistant.yesToLetter(asked);
          }}
        >
          <p>
            {t("panel.of")} <PersonText>{asked.project}</PersonText>
          </p>
          <p>
            {t("assistant.letter.sends")} <EngineText>{asked.sends}</EngineText>
          </p>
          <p>
            <EngineText>{asked.mind}</EngineText>
          </p>
          <p>
            {t("assistant.question.model")} <PersonText>{asked.model}</PersonText>
          </p>
          <Whom to={asked.to} providers={null} />
          <p>
            <EngineText>{asked.asked}</EngineText>
          </p>
        </Question>
      )}
    </section>
  );
}
