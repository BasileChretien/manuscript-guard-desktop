// What one model would be sent of the journal's pages, to whom, how much and on what terms, all of it as the
// engine says it, and the question before it goes.

import { useTranslation } from "react-i18next";
import { keyOf } from "../engine/sending.ts";
import { AskedOf } from "../panel/AskToSend.tsx";
import { Added, Aside, kilobytes } from "../panel/Statement.tsx";
import { Question } from "../question.tsx";
import { EngineText, PersonText } from "../quoted.tsx";
import { KeyAt } from "../settings/KeyAt.tsx";
import type { Providers } from "../settings/providers.ts";
import { TermsOf, Trains } from "../settings/TermsOf.tsx";
import { recipientOf, type Sending } from "./sending.ts";

interface Given {
  sending: Sending;
  isKeyless: boolean;
  providers: Providers;
}

/** Whoever reads what is sent. Where the engine does not know where it goes, the terms are of who may. */
const whoIs = ({ to }: Sending) =>
  to.goes === "not-known" ? to.provider : (to.terms?.who ?? to.provider);

export function WhatGoes({ sending, isKeyless, providers }: Given) {
  const { t } = useTranslation();
  const { sends, size, reply, request, stops, on_file: onFile, project } = sending;
  return (
    <div className="statement">
      <h3>{t("panel.shown")}</h3>
      {stops.length > 0 && (
        <div role="alert" className="wrong">
          <p>{t("panel.stops")}</p>
          <Said each={stops} />
        </div>
      )}
      {onFile !== null && (
        <p role="alert" className="wrong">
          {t("journal.ask.on_file")} <EngineText>{onFile}</EngineText>
        </p>
      )}
      <Pages sending={sending} />
      <p>{t("journal.ask.in_it")}</p>
      <Said each={sends.what} />
      <p>{t("panel.not_sent")}</p>
      <Said each={sends.not_sent} />
      <p>
        {t("journal.ask.as_text")}{" "}
        <PersonText>{`${project}\\${request.as_text.replaceAll("/", "\\")}`}</PersonText>
      </p>
      {sending.custodian && <p className="note">{t("journal.ask.custodian")}</p>}
      <h3>{t("panel.to")}</h3>
      <To {...{ sending, providers }} />
      <h3>{t("panel.how_much")}</h3>
      <p>{t("journal.ask.size", { size: kilobytes(size.bytes), tokens: size.tokens })}</p>
      <Said each={reply.said} />
      <Price sending={sending} />
      {isKeyless && (
        <p className="wrong">
          {t("panel.keyless")} <EngineText>{whoIs(sending)}</EngineText>
        </p>
      )}
    </div>
  );
}

/** The pages that go whole, and the type of article that is asked about. */
function Pages({ sending: { pages, article_type: type } }: Pick<Given, "sending">) {
  const { t } = useTranslation();
  return (
    <>
      <p>{t("journal.ask.pages")}</p>
      <ul>
        {pages.map(({ path }) => (
          <li key={path}>
            <PersonText>{path}</PersonText>
          </li>
        ))}
      </ul>
      <p>
        {t("journal.ask.type")} <PersonText>{type}</PersonText>
      </p>
    </>
  );
}

function To({ sending, providers }: Omit<Given, "isKeyless">) {
  const { t } = useTranslation();
  const { to, model } = sending;
  const who = whoIs(sending);
  const key = keyOf(recipientOf(sending));
  const isUntold = to.goes === "not-known";
  return (
    <div className="provider">
      <p>
        <EngineText>{who}</EngineText>{" "}
        {isUntold ? (
          <span className="chip" data-trains="unknown">
            {t("panel.unsure")}
          </span>
        ) : (
          <Trains terms={to.terms} />
        )}
      </p>
      <p>
        {t("journal.ask.model")} <PersonText>{model}</PersonText>
      </p>
      <p>
        {t("journal.ask.host")} <EngineText>{to.host}</EngineText> <Aside>{to.where}</Aside>
      </p>
      {!to.builtin && (
        <div className="wrong">
          <p>
            <Added to={to} />
          </p>
          {key && <p>{t("panel.added_key")}</p>}
        </div>
      )}
      {key && <KeyAt who={who} named={key} address={to.base_url} providers={providers} />}
      {to.terms && (
        <details>
          <summary>{t(isUntold ? "panel.may_read" : "terms.title", { who: to.terms.who })}</summary>
          <TermsOf terms={to.terms} />
        </details>
      )}
    </div>
  );
}

function Price({ sending: { to } }: Pick<Given, "sending">) {
  const { t } = useTranslation();
  if (!to.builtin) return <p>{t("panel.price_added")}</p>;
  return to.goes === "third-party" || to.goes === "passed-on" ? <p>{t("panel.price")}</p> : null;
}

function Said({ each }: { each: readonly string[] }) {
  return (
    <ul>
      {each.map((one) => (
        <li key={one}>
          <EngineText>{one}</EngineText>
        </li>
      ))}
    </ul>
  );
}

interface QuestionGiven {
  sending: Sending;
  open: boolean;
  answer: (yes: boolean) => void;
}

/** The question before the pages leave the computer. */
export function AskToSendPages({ sending, open, answer }: QuestionGiven) {
  const { t } = useTranslation();
  const { to, model } = sending;
  return (
    <Question
      title={t("journal.ask.title_send")}
      open={open}
      answer={answer}
      yes={t("ask_panel.yes")}
      no={t("ask.no")}
    >
      <Pages sending={sending} />
      <p>{t("journal.ask.nothing_of_paper")}</p>
      <p>{t("ask_panel.to")}</p>
      <dl>
        <dt>
          <EngineText>{whoIs(sending)}</EngineText>
        </dt>
        <dd>
          <PersonText>{model}</PersonText> <EngineText>{`${to.host} (${to.where})`}</EngineText>
        </dd>
        {!to.builtin && (
          <dd className="wrong">
            <Added to={to} />
          </dd>
        )}
        <AskedOf terms={to.terms} />
      </dl>
      <p>{t("journal.ask.back")}</p>
    </Question>
  );
}
