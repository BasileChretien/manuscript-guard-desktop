// Who looked at a figure, what they said of each question and what they raised, and the readings before
// theirs, which stay in the paper's folder.

import { useTranslation } from "react-i18next";
import { EngineText, PersonText } from "../quoted.tsx";
import { type Figure, type Question, type Reading, stops } from "./told-figures.ts";

interface Given {
  figure: Figure;
  questions: readonly Question[];
  /** Whether another was filed since the engine said this. */
  isBefore: boolean;
}

export function LookedAt({ figure, questions, isBefore }: Given) {
  const { t } = useTranslation();
  const { state, reading, earlier, content_sha256: digest } = figure;
  // Another look at the same picture that finds nothing does not take back what was found in it before.
  const isDoubted = earlier.some(
    (one) => one.reading?.content_sha256 === digest && stops(one.reading),
  );
  if (isBefore) {
    return (
      <section aria-labelledby="who-looked">
        <h2 id="who-looked">{t("send.figure.looked")}</h2>
        <p>{t("send.figures.stands.reading")}</p>
      </section>
    );
  }
  return (
    <section aria-labelledby="who-looked">
      <h2 id="who-looked">{t("send.figure.looked")}</h2>
      {state !== "passed" && state !== "concerns" && (
        <p className={state === "unread" ? undefined : "wrong"}>
          {t(`send.figure.states.${state}`)}
        </p>
      )}
      {reading && <OneReading reading={reading} questions={questions} />}
      {isDoubted && <p className="note">{t("send.figure.doubted")}</p>}
      {earlier.length > 0 && (
        <details open={isDoubted}>
          <summary>{t("send.figure.earlier", { count: earlier.length })}</summary>
          <ol className="findings">
            {earlier.map(({ file, reading: its }) => (
              <li key={file}>
                {its && (
                  <p>
                    {t(
                      `send.figure.${its.content_sha256 === digest ? "same_picture" : "other_picture"}`,
                    )}
                  </p>
                )}
                {its ? (
                  <OneReading reading={its} questions={questions} />
                ) : (
                  <p>
                    {t("send.figure.earlier_unreadable")} <PersonText>{file}</PersonText>
                  </p>
                )}
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}

function OneReading({ reading, questions }: { reading: Reading; questions: readonly Question[] }) {
  const { t } = useTranslation();
  const { by, on, verdict, checks, raised } = reading;
  // One that was made by another version of the engine can have a question that is no longer asked.
  const more = checks.filter(({ id }) => !questions.some((one) => one.id === id));
  const asked = [...questions, ...more.map(({ id }) => ({ id, asks: id }))];
  return (
    <>
      <p>
        <span className="chip" data-severity={stops(reading) ? "fail" : "info"}>
          {t(`send.figure.verdicts.${verdict}`)}
        </span>{" "}
        {t("send.figure.by", { on })} <PersonText>{by}</PersonText>
      </p>
      {raised.length > 0 && (
        <>
          <p>{t("send.figure.raised")}</p>
          <ul className="findings">
            {raised.map(({ severity, message, where, answer }, at) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: two can be word for word the same
              <li key={`${message} ${at}`} data-severity={severity}>
                <p className="chips">
                  <span className="chip" data-severity={severity}>
                    {t(`send.figure.severities.${severity}`)}
                  </span>
                </p>
                <p>
                  <PersonText>{message}</PersonText>
                </p>
                {where !== null && (
                  <p>
                    {t("send.figure.where_is")} <PersonText>{where}</PersonText>
                  </p>
                )}
                {answer !== null && (
                  <p>
                    {t("send.figure.answered")} <PersonText>{answer}</PersonText>
                  </p>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      <details open={checks.some(({ ok }) => !ok)}>
        <summary>{t("send.figure.answers")}</summary>
        <ol>
          {asked.map(({ id, asks }) => {
            const said = checks.find((one) => one.id === id);
            return (
              <li key={id}>
                <EngineText>{asks}</EngineText>{" "}
                <strong>{t(`send.figure.${said ? (said.ok ? "yes" : "no") : "no_answer"}`)}</strong>
                {said?.note && (
                  <span className="said">
                    <PersonText>{said.note}</PersonText>
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </details>
    </>
  );
}
