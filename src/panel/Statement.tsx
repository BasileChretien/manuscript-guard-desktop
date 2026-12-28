// What a panel would send, to whom, how much and on what terms, all of it as the engine says it.

import type { ReactNode } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import {
  askedOf,
  isUntold,
  isUntoldOf,
  keyOf,
  modelsOf,
  type Pairing,
  type Recipient,
  type Sending,
} from "../engine/sending.ts";
import { EngineText, PersonText } from "../quoted.tsx";
import { KeyAt } from "../settings/KeyAt.tsx";
import type { Providers } from "../settings/providers.ts";
import { TermsOf, Trains } from "../settings/TermsOf.tsx";
import type { Panel } from "./panel.ts";

interface Given {
  sending: Sending;
  panel: Panel;
  providers: Providers;
  /** Asks the engine again what it would send. */
  again: () => void;
}

/** The file of a paper's settings. */
const SETTINGS = "paper.yaml";

/** Bytes as a person counts them, and never as none where there are some. */
export const kilobytes = (bytes: number) => Math.ceil(bytes / 1000);

export function Statement({ sending, panel, providers, again }: Given) {
  const { t } = useTranslation();
  const { size, reviewers, models } = sending;
  const each = sending.one_each ? "panel.calls_one_each" : "panel.calls_each";
  const counts = { round: sending.round, reviewers: reviewers.length, models: models.length };
  const keyless = panel.keyless(sending);
  return (
    <div className="statement">
      <h2>{t("panel.shown")}</h2>
      <p>
        {t("panel.of")} <PersonText>{sending.project}</PersonText>
      </p>
      <p>{size.calls === 0 ? t("panel.nothing") : t(each, { count: size.calls, ...counts })}</p>
      <Stops stops={sending.stops} />
      {isUntold(sending) && (
        <div className="buttons">
          <Button className="quiet-button" aria-disabled={panel.models.busy} onPress={again}>
            {t("panel.again")}
          </Button>
        </div>
      )}
      {sending.already_filed > 0 && <p>{t("panel.filed", { count: sending.already_filed })}</p>}
      <Pairings title={t("panel.waiting")} each={sending.waiting} />
      <Pairings title={t("panel.left_out")} each={sending.left_out} />
      {size.calls > 0 && (
        <>
          <Call sending={sending} />
          <h2>{t("panel.to")}</h2>
          {askedOf(sending).map((one) => (
            <To key={one.provider} to={one} sending={sending} providers={providers} />
          ))}
          <Amount sending={sending} />
          {keyless.length > 0 && (
            <p className="wrong">
              {t("panel.keyless")}{" "}
              <EngineText>{keyless.map((one) => whoIs(sending, one)).join(", ")}</EngineText>
            </p>
          )}
        </>
      )}
    </div>
  );
}

function Stops({ stops }: { stops: readonly string[] }) {
  const { t } = useTranslation();
  if (stops.length === 0) return null;
  return (
    <div role="alert" className="wrong">
      <p>{t("panel.stops")}</p>
      <Said each={stops} />
    </div>
  );
}

/** What each call holds, and what none does. */
function Call({ sending }: { sending: Sending }) {
  const { t } = useTranslation();
  const { sends, reviewers, panel, project, as_text } = sending;
  return (
    <>
      <h3>{t("panel.files")}</h3>
      <ul>
        {sends.files.map(({ name, note }) => (
          <li key={name}>
            <PersonText>{name}</PersonText> {note !== "" && <Aside>{note}</Aside>}
          </li>
        ))}
        <li>
          <EngineText>{sends.from_paper}</EngineText> <Aside>{SETTINGS}</Aside>
        </li>
        <li>
          <EngineText>{sends.from_panel}</EngineText> <Aside>{panel.path}</Aside>
        </li>
      </ul>
      {sends.bindings_without_value > 0 && (
        <p className="wrong">{t("panel.unbound", { count: sends.bindings_without_value })}</p>
      )}
      {as_text !== null && (
        <p>
          {t("panel.as_text")}{" "}
          <PersonText>{`${project}\\${as_text.replaceAll("/", "\\")}`}</PersonText>
        </p>
      )}
      <h3>{t("panel.not_sent")}</h3>
      <Said each={sends.not_sent} />
      <h3>{t("panel.reviewers")}</h3>
      <ul>
        {reviewers.map(({ id, role }) => (
          <li key={id}>
            <PersonText>{role}</PersonText>
          </li>
        ))}
      </ul>
      {!panel.exists && (
        <p>
          {t("panel.starter")} <PersonText>{panel.path}</PersonText>
        </p>
      )}
    </>
  );
}

function Amount({ sending }: { sending: Sending }) {
  const { t } = useTranslation();
  const { calls, bytes, largest_tokens: tokens } = sending.size;
  const asked = askedOf(sending);
  const charged = asked.some(
    (one) => one.builtin && (one.goes === "third-party" || one.goes === "passed-on"),
  );
  const added = asked.some((one) => !one.builtin);
  return (
    <>
      <h2>{t("panel.how_much")}</h2>
      <p>{t("panel.size", { calls, size: kilobytes(bytes), tokens })}</p>
      <Said each={sending.reply.said} />
      {charged && <p>{t("panel.price")}</p>}
      {added && <p>{t("panel.price_added")}</p>}
    </>
  );
}

/** Whoever reads what is sent. Where that is not known of all of it, the terms are of those who may. */
export const whoIs = (sending: Sending, to: Recipient) =>
  isUntoldOf(sending, to) ? to.provider : (to.terms?.who ?? to.provider);

/** The models that read, as the paper's author wrote them: one can stand for another company, and
 * for another price. */
export function Models({ sending, to }: { sending: Sending; to: Recipient }) {
  const { t } = useTranslation();
  return (
    <>
      {t("panel.models")}{" "}
      {modelsOf(sending, to).map((one, at) => (
        <span key={one}>
          {at > 0 && ", "}
          <PersonText>{one}</PersonText>
        </span>
      ))}
    </>
  );
}

/** Whose a provider's address is, for one the engine does not know. */
export function Added({ to }: { to: Pick<Recipient, "base_url"> }) {
  const { t } = useTranslation();
  return (
    <>
      {t("panel.added")} <PersonText>{to.base_url}</PersonText>
    </>
  );
}

interface ToGiven {
  to: Recipient;
  sending: Sending;
  providers: Providers;
}

function To({ to, sending, providers }: ToGiven) {
  const { t } = useTranslation();
  const who = whoIs(sending, to);
  const key = keyOf(to);
  const id = `to-${to.provider}`;
  const untold = isUntoldOf(sending, to);
  const some = untold && to.goes !== "not-known";
  // The terms are of whoever some of it goes to, and stand below where the engine has any.
  const trains = !untold || (some && !to.terms);
  return (
    <section className="provider" aria-labelledby={id}>
      <h3 id={id}>
        <EngineText>{who}</EngineText>
      </h3>
      <p>
        {untold && (
          <span className="chip" data-trains="unknown">
            {t(some ? "panel.unsure_some" : "panel.unsure")}
          </span>
        )}{" "}
        {trains && <Trains terms={to.terms} />}
      </p>
      <p>
        {t("panel.calls_to", { count: to.calls, size: kilobytes(to.bytes) })}{" "}
        <EngineText>{to.host}</EngineText> <Aside>{to.where}</Aside>
      </p>
      <p>
        <Models sending={sending} to={to} />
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
          <summary>
            {t(untold && !some ? "panel.may_read" : "terms.title", { who: to.terms.who })}
          </summary>
          <TermsOf terms={to.terms} />
        </details>
      )}
    </section>
  );
}

/** More of the same, in the engine's words. */
export function Aside({ children }: { children: ReactNode }) {
  return (
    <span className="where">
      <EngineText>{children}</EngineText>
    </span>
  );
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

function Pairings({ title, each }: { title: string; each: readonly Pairing[] }) {
  if (each.length === 0) return null;
  return (
    <>
      <h3>{title}</h3>
      <ul>
        {each.map(({ reviewer, reader }) => (
          <li key={`${reviewer} ${reader}`}>
            <PersonText>{`${reviewer}: ${reader}`}</PersonText>
          </li>
        ))}
      </ul>
    </>
  );
}
