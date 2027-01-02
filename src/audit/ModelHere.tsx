// A model on this computer, and the paper a journal sent: which one reads it, the question whether the
// journal allows that, how it goes, and what it said. It is a part of its own below the checks, and what
// a model says is never among what they found.

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { OnOff, TextInput, useWhy } from "../commands/FieldInput.tsx";
import { Doing } from "../commands/InUse.tsx";
import { nameOf, shown, shownIn } from "../commands/paths.ts";
import { Not } from "../panel/NotRun.tsx";
import { Question } from "../question.tsx";
import { EngineText, OutsideText, PersonText } from "../quoted.tsx";
import type { Audit } from "./audit.ts";
import { filesIn, type Held } from "./held.ts";
import { ModelSaid, NotRead } from "./ModelSaid.tsx";
import { type Failed, type HereState, LIMITS, minutesOf } from "./model-here.ts";
import type { Told } from "./model-said.ts";
import { Files } from "./TheFolder.tsx";
import { Choice } from "./TheirPaper.tsx";

interface Given {
  audit: Audit;
  held: Held;
}

export function ModelHere({ audit, held }: Given) {
  const { t } = useTranslation();
  const title = useId();
  const section = useRef<HTMLElement>(null);
  const { model: here, theirs } = audit;
  const state = useSyncExternalStore(here.subscribe, () => here.state);
  const { doing } = theirs.state;
  const { failed, read } = state;
  const isReading = doing === "reading";
  const was = useRef(doing);
  useEffect(() => {
    if (was.current === doing) return;
    // What was pressed has gone: the question with its yes, or the button that stops a model.
    const isLost = document.activeElement === document.body;
    if (isReading || (doing === null && isLost)) section.current?.focus({ preventScroll: true });
    was.current = doing;
  }, [doing, isReading]);
  return (
    <section ref={section} className="model-here" aria-labelledby={title} tabIndex={-1}>
      <h2 id={title}>{t("audit.model.title")}</h2>
      <p>{t("audit.model.says")}</p>
      {held.readings.length > 0 && (
        <p>{t("audit.model.before", { count: held.readings.length })}</p>
      )}
      {!isReading && <WhichModel audit={audit} held={held} state={state} />}
      <p role="status" className="status">
        {theirs.isWithModel && <Going audit={audit} state={state} />}
        {failed?.outcome.kind === "stopped" && <Stopped failed={failed} />}
      </p>
      {theirs.isWithModel && (
        <Button
          className="quiet-button"
          aria-disabled={state.isStopping}
          onPress={() => here.stop()}
        >
          {t("audit.model.stop")}
        </Button>
      )}
      {failed && failed.what !== "drafting" && failed.outcome.kind !== "stopped" && (
        <NoReading failed={failed} />
      )}
      {read && <ModelSaid {...read} held={held} />}
      {here.canDraft && !isReading && <TheReport audit={audit} held={held} state={state} />}
      <MayItRead audit={audit} state={state} />
    </section>
  );
}

/** The models of this computer, of which the app chooses none. */
function WhichModel({ audit, held, state }: Given & { state: HereState }) {
  const { t } = useTranslation();
  const { model: here, theirs } = audit;
  const { models, model, alone, minutes } = state;
  /** The list for which the person went on with something wrong. Another list is another form. */
  const [tried, setTried] = useState<Told | null>(null);
  const isBusy = !theirs.isFree || audit.isReading;
  const usable = models?.silent === null ? models.models.filter(({ why }) => why === null) : [];
  const isTried = models !== null && tried === models;
  const isWrong = isTried && minutesOf(minutes) === null;
  const noTime = useWhy(isWrong ? { kind: "limits", ...LIMITS } : null);
  const files = held.versions?.at(-1)?.files ?? [];
  return (
    <>
      {models && <Unusable {...models} />}
      {usable.length > 0 && (
        <>
          <Choice
            ask={t("audit.model.which")}
            wrong={isTried && model === null ? t("audit.model.choose") : null}
            among={usable.map(({ name }) => name)}
            chosen={model}
            choose={(one) => here.choose({ model: one })}
            name={(one) => <OutsideText>{one}</OutsideText>}
            isFixed={theirs.isWithModel}
          />
          {files.length > 1 && (
            <OnOff
              label={t("audit.model.alone")}
              help={t("audit.model.alone_help")}
              on={alone}
              turn={(on) => here.choose({ alone: on })}
              wrong={null}
            />
          )}
          <TextInput
            label={t("audit.model.minutes")}
            help={t("audit.model.minutes_help")}
            value={minutes}
            change={(now) => here.fillMinutes(now)}
            wrong={noTime}
          />
        </>
      )}
      {audit.isReading && <p className="note">{t("audit.model.after_checks")}</p>}
      <div className="buttons">
        {usable.length > 0 && (
          <Button
            className="main-button"
            aria-disabled={isBusy}
            onPress={() => {
              if (isBusy) return;
              setTried(models);
              void here.ask();
            }}
          >
            {t("audit.model.go_on")}
          </Button>
        )}
        <Button
          className="quiet-button"
          aria-disabled={isBusy}
          onPress={() => void (isBusy || here.look())}
        >
          {t(models ? "audit.model.look_again" : "audit.model.look")}
        </Button>
      </div>
    </>
  );
}

/** Why there is no model, or why some cannot be used. */
function Unusable({ silent, models }: Pick<Told, "silent" | "models">) {
  const { t } = useTranslation();
  const not = models.filter(({ why }) => why !== null);
  if (silent !== null) {
    return (
      <p className="note">
        {t("audit.model.silent")} <EngineText>{silent}</EngineText>
      </p>
    );
  }
  if (models.length === 0) return <p className="note">{t("audit.model.empty")}</p>;
  if (not.length === 0) return null;
  return (
    <>
      <p>{t("audit.model.not_used")}</p>
      <ul aria-label={t("audit.model.not_used")}>
        {not.map(({ name, said }) => (
          <li key={name}>
            <OutsideText>{name}</OutsideText>
            <br />
            <EngineText>{said}</EngineText>
          </li>
        ))}
      </ul>
    </>
  );
}

/** What goes on now. */
function Going({ audit, state: { reads, isStopping } }: { audit: Audit; state: HereState }) {
  const { t, i18n } = useTranslation();
  const { doing, waitsFor } = audit.theirs.state;
  if (isStopping) return t("run.ending");
  if (!reads) {
    const says = t(doing === "looking" ? "audit.model.looking" : "audit.model.asking");
    return <Doing says={says} waitsFor={waitsFor} />;
  }
  const { model, minutes: count, since } = reads;
  const time = new Intl.DateTimeFormat(i18n.language, { timeStyle: "short" }).format(since);
  const says = `${t("audit.model.reading", { model })} ${t("audit.model.since", { time, count })}`;
  return <Doing says={says} waitsFor={waitsFor} />;
}

/** That the person stopped it, and whether anything was kept. */
function Stopped({ failed: { what, outcome, isKept } }: { failed: Failed }) {
  const { t } = useTranslation();
  const isRead = what === "reading" && !(outcome.kind === "stopped" && outcome.isUnbegun);
  if (!isRead) return `${t("audit.model.stopped")} ${t("audit.model.nothing_read")}`;
  return `${t("audit.model.stopped")} ${t(keptAs(isKept))}`;
}

function keptAs(isKept: boolean | null) {
  if (isKept === null) return "audit.model.not_known";
  return isKept ? "audit.model.was_kept" : "audit.model.none_kept";
}

/** Why there is nothing that a model said. */
function NoReading({ failed }: { failed: Failed }) {
  const { t } = useTranslation();
  const { what, isKept } = failed;
  return (
    <>
      <Not title={t(`audit.model.${titleOf(failed)}`)} done={failed} />
      {what === "reading" && isKept !== false && <p>{t(keptAs(isKept))}</p>}
    </>
  );
}

/** What can be said of it. The engine ends with 1 where a model gave nothing. It ends with 2 where it began
 * nothing, and where something went wrong that nobody thought of, which can be after the model read: the
 * engine's own words say which. */
function titleOf({ what, outcome }: Failed) {
  const isNotBegun = outcome.kind === "busy" || outcome.kind === "unsent";
  if (what !== "reading" || isNotBegun) return "nothing_read";
  return outcome.kind === "done" && outcome.exit === 1 ? "none" : "no_reading";
}

/** The start of the person's own report, from what a model said. It is theirs to finish in Word. */
function TheReport({
  audit,
  held,
  state: { draft, failed, notBegun },
}: Given & { state: HereState }) {
  const { t } = useTranslation();
  const { model: here, theirs } = audit;
  const isBusy = !theirs.isFree || audit.isReading;
  const paper = nameOf(filesIn(held)[0] ?? "");
  const make = () => void (isBusy || here.draftReport(t("audit.model.report.name", { paper })));
  return (
    <>
      <h3>{t("audit.model.report.title")}</h3>
      <p>{t("audit.model.report.says")}</p>
      <p>{t("audit.model.report.newest")}</p>
      <p>{t("audit.model.report.place")}</p>
      <div className="buttons">
        <Button className="quiet-button" aria-disabled={isBusy} onPress={make}>
          {t("audit.model.report.make")}
        </Button>
      </div>
      <p role="status" className="status">
        {theirs.state.doing === "drafting" && (
          <Doing says={t("audit.model.report.doing")} waitsFor={theirs.state.waitsFor} />
        )}
        {draft && (
          <>
            {t(
              draft.notOpened === null
                ? "audit.model.report.made"
                : "audit.model.report.not_opened",
            )}{" "}
            <PersonText>{shown(draft.path)}</PersonText>
          </>
        )}
      </p>
      {draft?.notOpened && (
        <p>
          <OutsideText>{draft.notOpened}</OutsideText>
        </p>
      )}
      {notBegun && (
        <p role="alert" className="wrong">
          {notBegun.said === null ? (
            t("audit.model.report.meanwhile")
          ) : (
            <>
              {t("audit.model.report.no_window")} <OutsideText>{notBegun.said}</OutsideText>
            </>
          )}
        </p>
      )}
      {failed?.what === "drafting" && <Not title={t("audit.model.report.failed")} done={failed} />}
    </>
  );
}

/** Whether the journal allows it, which is asked before each reading. Nothing is ticked already. */
function MayItRead({ audit, state: { asks } }: { audit: Audit; state: HereState }) {
  const { t } = useTranslation();
  const folder = audit.theirs.state.held?.folder ?? "";
  return (
    <Question
      title={t("audit.model.ask.title", { model: asks?.model ?? "" })}
      open={asks !== null}
      answer={(yes) => void audit.model.answer(yes)}
      yes={t("audit.model.ask.yes")}
      no={t("audit.model.ask.no")}
    >
      {asks && (
        <>
          <Files
            says={t("audit.model.ask.reads", { count: asks.told.words })}
            files={asks.told.files.map(({ path }) => shownIn(folder, path))}
          />
          <NotRead {...asks.told} says={t("audit.model.ask.not_read")} folder={folder} />
          {asks.told.to_a_model > 0 && (
            <p className="wrong">{t("audit.model.ask.told", { count: asks.told.to_a_model })}</p>
          )}
          <p>
            {t("audit.model.ask.stays")} {t("audit.model.ask.stops", { count: asks.minutes })}
          </p>
          <p>{t("audit.model.ask.mac")}</p>
          <p>{t("audit.model.ask.journal")}</p>
        </>
      )}
    </Question>
  );
}
