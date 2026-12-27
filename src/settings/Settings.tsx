// Settings: the AI providers a review panel can ask, their keys, and Ollama on this computer.

import { type ReactNode, useEffect, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { Card } from "../card.tsx";
import { type Provider, placed, placeOf } from "../engine/providers.ts";
import { EngineText } from "../quoted.tsx";
import { KeyAt, Trouble } from "./KeyAt.tsx";
import type { Found, OllamaModel, Providers } from "./providers.ts";
import { TermsOf, Trains } from "./TermsOf.tsx";

export function Settings({ providers }: { providers: Providers }) {
  const { t } = useTranslation();
  const { listed } = useSyncExternalStore(providers.subscribe, () => providers.state);
  useEffect(() => void providers.look(), [providers]);
  return (
    <Card title={t("menu.settings")} focused>
      <h2>{t("providers.title")}</h2>
      <p>{t("providers.says")}</p>
      <p>{t("providers.costs")}</p>
      <p>{t("providers.stay")}</p>
      <p role="status" className="status">
        {listed.kind === "looking" && t("providers.looking")}
      </p>
      {listed.kind === "failed" && <Failed listed={listed} again={providers.look} />}
      {listed.kind === "known" &&
        eachOnce(listed.providers).map((one) => (
          <One key={one.name} provider={one} providers={providers} />
        ))}
    </Card>
  );
}

/** Each service once: the engine takes two names for one of them. */
export function eachOnce(providers: readonly Provider[]): Provider[] {
  const service = (one: Provider) => {
    const place = placeOf(one);
    return place ? placed(place) : one.base_url;
  };
  return [...new Map(providers.toReversed().map((one) => [service(one), one])).values()].reverse();
}

function One({ provider, providers }: { provider: Provider; providers: Providers }) {
  const { name, terms, terms_passed_on, key, base_url } = provider;
  const { t } = useTranslation();
  const who = terms?.who ?? name;
  const id = `provider-${name}`;
  return (
    <section className="provider" aria-labelledby={id}>
      <h3 id={id}>
        <EngineText>{who}</EngineText>
      </h3>
      <p>
        <Trains terms={terms} />
      </p>
      {key ? (
        <KeyAt who={who} named={key} address={base_url} providers={providers} />
      ) : (
        <OnThisComputer providers={providers} />
      )}
      {terms && (
        <More title={t("terms.title", { who })}>
          <TermsOf terms={terms} />
        </More>
      )}
      {terms_passed_on && (
        <More title={t("terms.title", { who: terms_passed_on.who })}>
          <TermsOf terms={terms_passed_on} />
        </More>
      )}
    </section>
  );
}

function More({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details>
      <summary>{title}</summary>
      {children}
    </details>
  );
}

interface OnThisComputerGiven {
  providers: Providers;
  /** Looks for it again, with what else of a page follows from it. */
  again?: () => void;
}

export function OnThisComputer({
  providers,
  again = () => void providers.lookForOllama(),
}: OnThisComputerGiven) {
  const { t } = useTranslation();
  const { ollama } = useSyncExternalStore(providers.subscribe, () => providers.state);
  return (
    <>
      <p role="status">{t(saysOf(ollama), { version: versionOf(ollama) })}</p>
      {ollama.kind === "failed" && <Trouble fault={ollama.fault} />}
      {ollama.kind === "found" && ollama.ollama?.models && <Models models={ollama.ollama.models} />}
      <div className="buttons">
        <Button className="quiet-button" onPress={again}>
          {t("ollama.again")}
        </Button>
      </div>
    </>
  );
}

const versionOf = (found: Found) => (found.kind === "found" ? found.ollama?.version : undefined);

function saysOf(found: Found) {
  if (found.kind !== "found") return found.kind === "looking" ? "ollama.looking" : "ollama.unknown";
  if (!found.ollama) return "ollama.none";
  if (!found.ollama.models) return "ollama.unlisted";
  return found.ollama.models.length === 0 ? "ollama.empty" : "ollama.found";
}

function Models({ models }: { models: OllamaModel[] }) {
  const { t } = useTranslation();
  return (
    <ul>
      {models.map(({ name, elsewhere }) => (
        <li key={name}>
          <EngineText>{name}</EngineText>{" "}
          {elsewhere !== null && <span className="chip">{t("ollama.elsewhere")}</span>}
        </li>
      ))}
    </ul>
  );
}

function Failed({
  listed: { outcome },
  again,
}: {
  listed: Extract<Providers["state"]["listed"], { kind: "failed" }>;
  again: () => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <p role="alert">
        {t("providers.failed")}{" "}
        {outcome.kind === "refused" && <EngineText>{outcome.said}</EngineText>}
      </p>
      <Button className="quiet-button" onPress={again}>
        {t("providers.again")}
      </Button>
    </>
  );
}
