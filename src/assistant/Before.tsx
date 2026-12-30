// The question before a conversation: who would be sent what of the paper, on what terms, and what is
// left out. All of it is as the engine says it. The person's yes is the button at its end.

import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { OnOff } from "../commands/FieldInput.tsx";
import type { Sending, To } from "../engine/assistant.ts";
import { Added, Aside } from "../panel/Statement.tsx";
import { EngineText, PersonText } from "../quoted.tsx";
import { KeyAt } from "../settings/KeyAt.tsx";
import type { Providers } from "../settings/providers.ts";
import { TermsOf, Trains } from "../settings/TermsOf.tsx";
import type { Assistant, Step, Trouble } from "./assistant.ts";
import { NotGiven } from "./NotGiven.tsx";

interface Given {
  assistant: Assistant;
  providers: Providers;
  step: Extract<Step, { kind: "asked" }>;
  trouble: Trouble | null;
  /** Whether there is a conversation that a yes goes on with. */
  goesOn: boolean;
}

export function Before({ assistant, providers, step, trouble, goesOn }: Given) {
  const { t } = useTranslation();
  const { sending, busy } = step;
  const { to, stops } = sending;
  const keyless = stops.length === 0 && assistant.isKeyless(sending);
  const ready = assistant.isReady(sending) && !busy;
  return (
    <div className="statement">
      <h2>{t("assistant.question.title")}</h2>
      <p>
        {t("panel.of")} <PersonText>{sending.project}</PersonText>
      </p>
      <p>
        {t("assistant.question.model")} <PersonText>{sending.model}</PersonText>
      </p>
      {stops.length > 0 && (
        <div role="alert" className="wrong">
          <p>{t("assistant.question.stops")}</p>
          <Said each={stops} />
        </div>
      )}
      <Whom to={to} providers={providers} />
      <Kinds sending={sending} leaveOut={(kind, out) => void assistant.leaveOut(kind, out)} />
      <p>
        <EngineText>{sending.asked}</EngineText>
      </p>
      <p>
        {t("assistant.kept")} {t("assistant.recorded")}
      </p>
      {to.builtin && to.goes !== "this-machine" && <p>{t("assistant.question.price")}</p>}
      {!to.builtin && <p>{t("panel.price_added")}</p>}
      {sending.tools === "not-known" && <p>{t("assistant.question.no_tools_known")}</p>}
      {keyless && (
        <p className="wrong">
          {t("assistant.question.keyless")} <EngineText>{whoOf(to)}</EngineText>
        </p>
      )}
      {trouble?.kind === "not-given" && (
        <NotGiven title={t("assistant.not_given.begin")} got={trouble.got} />
      )}
      <p role="status" className="status">
        {busy && t("assistant.asking")}
      </p>
      <div className="buttons">
        <Button
          className="main-button"
          aria-disabled={!ready}
          onPress={() => {
            if (ready) void assistant.yes();
          }}
        >
          {t(goesOn ? "assistant.question.yes_same" : "assistant.question.yes")}
        </Button>
        <Button className="quiet-button" onPress={assistant.another}>
          {t("assistant.question.another")}
        </Button>
        {stops.length > 0 && (
          <Button className="quiet-button" onPress={() => void assistant.again()}>
            {t("assistant.question.again")}
          </Button>
        )}
        {goesOn && (
          <Button className="quiet-button" onPress={assistant.back}>
            {t("assistant.question.back")}
          </Button>
        )}
      </div>
    </div>
  );
}

/** Whoever reads what is sent. Where that is not known, the terms are only of whom it may be. */
export const whoOf = (to: To): string =>
  to.goes === "not-known" ? to.provider : (to.terms?.who ?? to.provider);

/** Who is sent it, where, and what they do with it. */
export function Whom({ to, providers }: { to: To; providers: Providers | null }) {
  const { t } = useTranslation();
  const { goes, terms, key } = to;
  const who = whoOf(to);
  const unsure = goes === "not-known";
  // A server that the paper adds can pass on what it is sent, be it on this computer.
  const stays = goes === "this-machine" && to.builtin;
  return (
    <section className="provider" aria-labelledby="assistant-to">
      <h3 id="assistant-to">{t("assistant.question.to")}</h3>
      <p>
        <EngineText>{who}</EngineText>{" "}
        {unsure && (
          <span className="chip" data-trains="unknown">
            {t("models.unsure")}
          </span>
        )}
        {stays && <span className="chip">{t("models.here")}</span>}
        {goes === "passed-on" && <span className="chip">{t("ollama.elsewhere")}</span>}{" "}
        {!stays && !unsure && <Trains terms={terms} />}
      </p>
      {stays && <p>{t("assistant.question.here")}</p>}
      <p>
        {t("assistant.question.at")} <EngineText>{to.host}</EngineText> <Aside>{to.where}</Aside>
      </p>
      {!to.builtin && (
        <div className="wrong">
          <p>
            <Added to={to} />
          </p>
          {key && <p>{t("panel.added_key")}</p>}
        </div>
      )}
      {key && providers && (
        <KeyAt
          who={who}
          named={{ variable: key.variable, state: "unset" }}
          address={to.base_url}
          providers={providers}
        />
      )}
      {terms && (
        <>
          <h4>{t(unsure ? "panel.may_read" : "terms.title", { who: terms.who })}</h4>
          <TermsOf terms={terms} />
        </>
      )}
    </section>
  );
}

interface KindsGiven {
  sending: Sending;
  leaveOut: (kind: string, out: boolean) => void;
}

/** What can go, and what does not. */
function Kinds({ sending, leaveOut }: KindsGiven) {
  const { t } = useTranslation();
  const { sends, left_out, can_leave_out, never, mind } = sending;
  const named = new Map([...sends, ...left_out].map((one) => [one.kind, one.says]));
  return (
    <>
      <h3 id="assistant-sends">{t("assistant.question.sends")}</h3>
      <p>{t("assistant.question.sends_says")}</p>
      <ul aria-labelledby="assistant-sends">
        {sends.map(({ kind, says, holds }) => (
          <li key={kind}>
            <EngineText>{says}</EngineText>
            {holds !== null && (
              <p className="holds">
                <EngineText>{holds}</EngineText>
              </p>
            )}
          </li>
        ))}
      </ul>
      {mind !== null && (
        <p>
          <EngineText>{mind}</EngineText>
        </p>
      )}
      {can_leave_out.map((kind) => (
        <OnOff
          key={kind}
          label={
            <>
              {t("assistant.question.leave_out")} <EngineText>{named.get(kind) ?? kind}</EngineText>
            </>
          }
          help={t("assistant.question.leave_out_help")}
          wrong={null}
          on={left_out.some((one) => one.kind === kind)}
          turn={(out) => leaveOut(kind, out)}
        />
      ))}
      {left_out.length > 0 && (
        <>
          <h3>{t("assistant.question.left_out")}</h3>
          <ul>
            {left_out.map(({ kind, says, why }) => (
              <li key={kind}>
                <EngineText>{says}</EngineText> {why !== "" && <Aside>{why}</Aside>}
              </li>
            ))}
          </ul>
        </>
      )}
      {never.length > 0 && (
        <>
          <h3>{t("assistant.question.never")}</h3>
          <Said each={never} />
        </>
      )}
    </>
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
