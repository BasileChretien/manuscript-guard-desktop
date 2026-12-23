import { type ReactNode, useEffect, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { ProgressBar } from "react-aria-components/ProgressBar";
import { useTranslation } from "react-i18next";
import map from "../engine/app-map.json" with { type: "json" };
import { type Capabilities, KNOWN_VERSION } from "./engine/capabilities.ts";
import type { Reason, Session, SessionState } from "./engine/session.ts";
import { EngineText, OutsideText } from "./quoted.tsx";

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
    case "slow":
      return <Slow log={state.log} again={again} />;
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
      <Waiting />
    </Card>
  );
}

function Slow({ log, again }: { log: readonly string[]; again: () => void }) {
  const { t } = useTranslation();
  return (
    <Card title={t("starting.title")}>
      <p>{t("starting.slow")}</p>
      <Waiting />
      <Again again={again} />
      <Log log={log} />
    </Card>
  );
}

function Waiting() {
  const { t } = useTranslation();
  return (
    <ProgressBar className="progress" isIndeterminate aria-label={t("starting.title")}>
      <div className="progress-fill" />
    </ProgressBar>
  );
}

function Again({ again }: { again: () => void }) {
  const { t } = useTranslation();
  return (
    <Button className="main-button" onPress={again}>
      {t("again")}
    </Button>
  );
}

function Log({ log }: { log: readonly string[] }) {
  const { t } = useTranslation();
  if (log.length === 0) return null;
  return (
    <>
      <h2>{t("log")}</h2>
      <pre>
        <EngineText>{log.join("\n")}</EngineText>
      </pre>
    </>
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
      <Again again={again} />
      <h2>{t("stopped.reason")}</h2>
      <Because reason={reason} />
      <Log log={log} />
    </Card>
  );
}

function Because({ reason }: { reason: Reason }) {
  const { t } = useTranslation();
  if ("said" in reason) {
    return (
      <p>
        <EngineText>{reason.said}</EngineText>
      </p>
    );
  }
  if ("part" in reason) return <p>{t("stopped.part", { part: reason.part })}</p>;
  if ("status" in reason) {
    const { status } = reason;
    return <p>{status === null ? t("stopped.no_status") : t("stopped.status", { status })}</p>;
  }
  const { code, quoted } = reason.fault;
  return (
    <>
      <p>{t(`stopped.faults.${code}`)}</p>
      {quoted !== null && (
        <pre>
          <OutsideText>{quoted}</OutsideText>
        </pre>
      )}
    </>
  );
}
