// The records of what AI models did in the project, under the kinds the engine lists.

import { useTranslation } from "react-i18next";
import { EngineText, PersonText } from "../quoted.tsx";
import {
  type AiUse,
  type Assisted,
  type Damaged,
  type Kind,
  type OnRecord,
  onRecord,
  type Purpose,
} from "./told.ts";

export function Records({ told }: { told: AiUse }) {
  const { t } = useTranslation();
  const { kinds, damaged = [], purposes } = told;
  const { named, apart } = onRecord(told);
  const none = kinds.filter((one) => one.records.length === 0);
  return (
    <section className="records" aria-labelledby="on-record">
      <h2 id="on-record">{t("ai_use.records.title")}</h2>
      {damaged.length > 0 && <CannotBeRead damaged={damaged} />}
      {named.length === 0 && damaged.length === 0 && (
        <p>{t(apart.length > 0 ? "ai_use.records.none_on_paper" : "ai_use.records.none")}</p>
      )}
      {named.map((one) => (
        <OfKind key={one.kind} of={one} purposes={purposes} heading="h3" />
      ))}
      {apart.length > 0 && (
        <section aria-labelledby="records-apart">
          <h3 id="records-apart">{t("ai_use.records.apart")}</h3>
          <p>{t("ai_use.records.apart_says")}</p>
          {apart.map((one) => (
            <OfKind key={one.kind} of={one} purposes={purposes} heading="h4" />
          ))}
        </section>
      )}
      {none.length > 0 && (
        <details>
          <summary>{t("ai_use.records.empty", { count: none.length })}</summary>
          <ul>
            {none.map(({ kind, title }) => (
              <li key={kind}>
                <EngineText>{title}</EngineText>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function OfKind({
  of: { kind, title, records },
  purposes,
  heading: Heading,
}: {
  of: Kind;
  purposes: readonly Purpose[];
  heading: "h3" | "h4";
}) {
  return (
    <section aria-labelledby={`kind-${kind}`}>
      <Heading id={`kind-${kind}`}>
        <EngineText>{title}</EngineText>
      </Heading>
      <ul className="on-record">
        {records.map((one, at) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: one file can hold several, in its order
          <One key={`${one.record} ${at}`} of={one} purposes={purposes} />
        ))}
      </ul>
    </section>
  );
}

function CannotBeRead({ damaged }: { damaged: readonly Damaged[] }) {
  const { t } = useTranslation();
  return (
    <div role="alert">
      <p className="wrong">{t("ai_use.records.damaged")}</p>
      <ul>
        {damaged.map(({ record, why, later }) => (
          <li key={record}>
            <PersonText>{record}</PersonText>
            <span className="said">
              {later ? t("ai_use.records.later") : <EngineText>{why}</EngineText>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function One({ of, purposes }: { of: OnRecord; purposes: readonly Purpose[] }) {
  const { t } = useTranslation();
  const { provider, model, reported, record, on, taken, assistant } = of;
  const all = assistant?.answered.length ? assistant.answered : [reported ?? model];
  // The one that was asked for says nothing alone. Beside others it is one of those that answered.
  const answered = all.every((one) => one === model) ? [] : all;
  return (
    <li className="one-record">
      <p>
        <PersonText>
          <strong>{model}</strong>
          {provider !== null && ` (${provider})`}
        </PersonText>
      </p>
      {answered.length > 0 && (
        <p>
          {t("ai_use.records.answered", { count: answered.length })}{" "}
          <PersonText>{answered.join(", ")}</PersonText>
        </p>
      )}
      {assistant ? (
        <OfAssistant assistant={assistant} purposes={purposes} />
      ) : (
        taken > 0 && <p>{t("ai_use.records.taken", { count: taken })}</p>
      )}
      {on !== null && (
        <p className="where">
          {t("ai_use.records.on")} <PersonText>{on}</PersonText>
        </p>
      )}
      <p className="where">
        {t("ai_use.records.file")} <PersonText>{record}</PersonText>
      </p>
    </li>
  );
}

function OfAssistant({
  assistant,
  purposes,
}: {
  assistant: Assisted;
  purposes: readonly Purpose[];
}) {
  const { t } = useTranslation();
  const { as_proposed: whole, in_part: part, changed, refused, unfinished } = assistant;
  return (
    <>
      <p>{t("ai_use.records.changes", { whole, part, changed, refused })}</p>
      {assistant.purposes.length > 0 && (
        <p>
          {t("ai_use.records.for")}{" "}
          <EngineText>
            {assistant.purposes.map((one) => wordsOf(one, purposes)).join(", ")}
          </EngineText>
        </p>
      )}
      {unfinished > 0 && <p>{t("ai_use.records.unfinished", { count: unfinished })}</p>}
    </>
  );
}

/** What a purpose is in the engine's words, or its name where the engine has none. */
export const wordsOf = (purpose: string, purposes: readonly Purpose[]): string =>
  purposes.find((one) => one.purpose === purpose)?.says ?? purpose;
