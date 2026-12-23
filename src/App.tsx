import { type ReactNode, useEffect, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { ProgressBar } from "react-aria-components/ProgressBar";
import { useTranslation } from "react-i18next";
import map from "../engine/app-map.json" with { type: "json" };
import { EngineText } from "./EngineText.tsx";
import { type Capabilities, KNOWN_VERSION } from "./engine/capabilities.ts";
import type { Reason, Session, SessionState } from "./engine/session.ts";

export function App({ session }: { session: Session }) {
  const { t } = useTranslation();
  const state = useSyncExternalStore(session.subscribe, () => session.state);
  useEffect(() => session.start(), [session]);
  return (
    <>
      <header className="bar">
        <p>{t("name")}</p>
      </header>
      <main aria-live="polite">
        <Shown state={state} again={session.start} />
      </main>
    </>
  );
}

function Shown({ state, again }: { state: SessionState; again: () => void }) {
  switch (state.kind) {
    case "starting":
      return <Starting />;
    case "ready":
      return <Ready capabilities={state.capabilities} />;
    case "refused":
      return <Refused engine={state.engine} version={state.version} />;
    case "stopped":
      return <Stopped state={state} again={again} />;
  }
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="card">
      <h1>{title}</h1>
      {children}
    </section>
  );
}

function Starting() {
  const { t } = useTranslation();
  return (
    <Card title={t("starting.title")}>
      <p>{t("starting.says")}</p>
      <ProgressBar className="progress" isIndeterminate aria-label={t("starting.title")}>
        <div className="progress-fill" />
      </ProgressBar>
    </Card>
  );
}

function Ready({ capabilities }: { capabilities: Capabilities }) {
  const { t } = useTranslation();
  const { engine, commands, gates, features, codes } = capabilities;
  return (
    <Card title={t("ready.title")}>
      <p>{t("ready.engine", { engine })}</p>
      <h2>{t("ready.can")}</h2>
      <ul>
        <li>{t("ready.commands", { count: commands.length })}</li>
        <li>{t("ready.gates", { count: gates.length })}</li>
        <li>{t("ready.features", { count: features.length })}</li>
        <li>{t("ready.codes", { count: codes.length })}</li>
      </ul>
      <p className="note">{t("ready.development")}</p>
    </Card>
  );
}

function Refused({ engine, version }: { engine: string | null; version: number | null }) {
  const { t } = useTranslation();
  return (
    <Card title={t("refused.title")}>
      <p>
        {t("refused.says", {
          made: map.engine,
          found: engine ?? t("refused.nameless"),
          version: version ?? t("refused.numberless"),
          known: KNOWN_VERSION,
        })}
      </p>
      <p>{t("refused.todo")}</p>
    </Card>
  );
}

type StoppedState = Extract<SessionState, { kind: "stopped" }>;

function Stopped({ state, again }: { state: StoppedState; again: () => void }) {
  const { t } = useTranslation();
  const { why, reason, log } = state;
  return (
    <Card title={t(why === "start" ? "stopped.title_start" : "stopped.title_ended")}>
      <p>{t(`stopped.says_${why}`)}</p>
      <Button className="main-button" onPress={again}>
        {t("stopped.again")}
      </Button>
      <h2>{t("stopped.reason")}</h2>
      <p>
        <Because reason={reason} />
      </p>
      {log.length > 0 && (
        <>
          <h2>{t("stopped.log")}</h2>
          <pre>
            <EngineText>{log.join("\n")}</EngineText>
          </pre>
        </>
      )}
    </Card>
  );
}

function Because({ reason }: { reason: Reason }) {
  const { t } = useTranslation();
  if ("said" in reason) return <EngineText>{reason.said}</EngineText>;
  if ("part" in reason) return t("stopped.part", { part: reason.part });
  if (reason.status === null) return t("stopped.no_status");
  return t("stopped.status", { status: reason.status });
}
