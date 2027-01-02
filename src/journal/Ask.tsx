// A model reads the journal's pages and proposes its rules: which one, for what type of article, what it would
// be sent, the question, and how it went. Each step that leaves the computer is a press of its own.

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { TextInput } from "../commands/FieldInput.tsx";
import { Doing } from "../commands/InUse.tsx";
import type { Outcome } from "../engine/client.ts";
import { Not } from "../panel/NotRun.tsx";
import { EngineText, PersonText } from "../quoted.tsx";
import type { Providers } from "../settings/providers.ts";
import type { Asking, Phase } from "./asking.ts";
import { ChooseModel } from "./ChooseModel.tsx";
import type { Journal } from "./told.ts";
import { AskToSendPages, WhatGoes } from "./WhatGoes.tsx";

interface Given {
  asking: Asking;
  root: string;
  providers: Providers;
  told: Journal;
  /** Whether the engine does something else for the page. */
  isHeld: boolean;
}

export function Ask({ asking, root, providers, told, isHeld }: Given) {
  const { t } = useTranslation();
  const { model, phase } = useSyncExternalStore(asking.subscribe, () => asking.state);
  const [isOpened, setOpened] = useState(false);
  const isOpen = isOpened || model !== null || phase.kind !== "none";
  const isSaved = told.pages.some(({ sha256 }) => sha256 !== null);
  return (
    <section>
      <h2>{t("journal.ask.title")}</h2>
      <p>{t("journal.ask.says")}</p>
      <p>{t("journal.ask.nothing_of_paper")}</p>
      {!isSaved && <p className="note">{t("journal.ask.no_pages")}</p>}
      {isSaved && !isOpen && (
        <div className="buttons">
          <Button
            className="quiet-button"
            aria-disabled={isHeld}
            onPress={() => !isHeld && setOpened(true)}
          >
            {t("journal.ask.open")}
          </Button>
        </div>
      )}
      {isSaved && isOpen && (
        <>
          <ChooseModel {...{ asking, root, providers }} isAskedFor={isOpened} />
          <Look {...{ asking, model, isHeld }} />
        </>
      )}
      <Now {...{ asking, phase, providers, isHeld }} />
    </section>
  );
}

/** The type of article, and the press that asks what would be sent. */
function Look({
  asking,
  model,
  isHeld,
}: Pick<Given, "asking" | "isHeld"> & { model: string | null }) {
  const { t } = useTranslation();
  const [isTried, setTried] = useState(false);
  const type = asking.articleType;
  const look = () => {
    setTried(true);
    if (!isHeld) void asking.look();
  };
  return (
    <>
      <p role="status">
        {model !== null && (
          <>
            {t("journal.ask.chosen")} <PersonText>{model}</PersonText>
          </>
        )}
      </p>
      <TextInput
        label={t("journal.ask.article.label")}
        help={t("journal.ask.article.help")}
        value={type}
        change={asking.type}
        wrong={isTried && type.trim() === "" ? t("wrong.missing") : null}
      />
      {isTried && model === null && (
        <p role="alert" className="wrong">
          {t("journal.ask.no_model")}
        </p>
      )}
      <div className="buttons">
        <Button className="quiet-button" aria-disabled={isHeld} onPress={look}>
          {t("panel.look")}
        </Button>
      </div>
      <p className="after">{t("panel.look_says")}</p>
    </>
  );
}

/** What there is to see now. The focus follows it, since it comes after what the person pressed. */
function Now({
  asking,
  phase,
  providers,
  isHeld,
}: Pick<Given, "asking" | "providers" | "isHeld"> & { phase: Phase }) {
  const { t } = useTranslation();
  // What can be sent changes with the keys there are.
  useSyncExternalStore(providers.subscribe, () => providers.state);
  const [isAsking, setAsking] = useState(false);
  const part = useRef<HTMLDivElement>(null);
  const was = useRef(phase.kind);
  useEffect(() => {
    const at = document.activeElement;
    const isLost = at === null || at === document.body;
    // Somebody who types somewhere meanwhile is left there.
    const isAtButton = at?.tagName === "BUTTON" && at.closest("section")?.contains(part.current);
    const isNews = was.current !== phase.kind && phase.kind !== "none";
    const isShown = phase.kind === "shown" || phase.kind === "unshown";
    if (isNews && (isLost || (isShown && isAtButton))) part.current?.focus();
    was.current = phase.kind;
  }, [phase.kind]);
  const canSend = phase.kind === "shown" && !isHeld && asking.canSend(phase.sending);
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset is for the fields of a form.
    <div ref={part} role="group" aria-label={t("journal.ask.now")} tabIndex={-1} className="run">
      <p role="status" className="status">
        {phase.kind === "looking" && <Doing says={t("panel.looking")} waitsFor={phase.waitsFor} />}
        {phase.kind === "sending" &&
          (phase.isStopping ? (
            t("run.ending")
          ) : (
            <Doing says={t("journal.ask.sending")} waitsFor={phase.waitsFor} />
          ))}
        {(phase.kind === "kept" || phase.kind === "had") && t(`journal.ask.${phase.kind}`)}
      </p>
      {phase.kind === "unshown" && <Not title={t("panel.unshown")} done={phase} />}
      {phase.kind === "unkept" && (
        <p role="alert" className="wrong">
          {t(unkept(phase.isSent))} <EngineText>{phase.says}</EngineText>
        </p>
      )}
      {phase.kind === "not" && <NotAsked {...phase} />}
      {phase.kind === "shown" && (
        <>
          <WhatGoes
            sending={phase.sending}
            isKeyless={asking.isKeyless(phase.sending)}
            providers={providers}
          />
          {asking.isOfAnother(phase.sending) && (
            <p className="wrong">{t("journal.ask.of_another")}</p>
          )}
          <div className="buttons">
            <Button
              className="main-button"
              aria-disabled={!canSend}
              onPress={() => canSend && setAsking(true)}
            >
              {t("journal.ask.send")}
            </Button>
          </div>
          <AskToSendPages
            sending={phase.sending}
            open={isAsking}
            answer={(yes) => {
              setAsking(false);
              if (yes) void asking.send();
            }}
          />
        </>
      )}
      {phase.kind === "sending" && (
        <Button className="quiet-button" onPress={asking.stop} aria-disabled={phase.isStopping}>
          {t(phase.isStopping ? "run.stopping" : "run.stop")}
        </Button>
      )}
    </div>
  );
}

const unkept = (isSent: boolean | null) => {
  if (isSent === null) return "journal.ask.not";
  return isSent ? "journal.ask.unkept" : "panel.unsent";
};

/** That it ended with no word of the engine's on the answer, and what can have been sent. */
function NotAsked({ outcome, said }: { outcome: Outcome; said: string }) {
  const { t } = useTranslation();
  if (outcome.kind === "stopped" || outcome.kind === "lost") {
    const how = outcome.kind === "stopped" && outcome.isUnbegun ? "unbegun" : outcome.kind;
    return (
      <p role="alert" className="wrong">
        {t(how === "unbegun" ? "panel.unbegun" : `journal.ask.${how}`)}
      </p>
    );
  }
  // These say that the engine was never asked to send it.
  const isUnsent = outcome.kind === "busy" || outcome.kind === "unsent";
  return <Not title={t(isUnsent ? "panel.unsent" : "journal.ask.not")} done={{ outcome, said }} />;
}
