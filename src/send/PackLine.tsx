// The line of the pack: whether there is one and of which version of the paper, the button that has it
// made, how that goes, and what is in it.

import { type FormEvent, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { IMPORT } from "../build/After.tsx";
import { useStep, Web } from "../build/BuildScreen.tsx";
import { NotAllSaved, useSavedFirst } from "../build/saved-first.tsx";
import { askedOf } from "../commands/effects.ts";
import { OnOff } from "../commands/FieldInput.tsx";
import { Doing } from "../commands/InUse.tsx";
import { samePath } from "../commands/paths.ts";
import { RunView } from "../commands/RunView.tsx";
import { Not } from "../panel/NotRun.tsx";
import { Question } from "../question.tsx";
import { EngineText, OutsideText } from "../quoted.tsx";
import { AfterPack } from "./AfterPack.tsx";
import { InPack } from "./InPack.tsx";
import {
  asShown,
  givenFor,
  isApart,
  make,
  STEPS,
  type Standing,
  saidOf,
  standing,
  wentHow,
} from "./pack.ts";
import type { SendGiven } from "./SendScreen.tsx";
import type { Pack, PackOf } from "./there.ts";

export function PackLine({
  submit,
  capabilities,
  builds: { desk, documents },
  project,
  text,
  root,
  write,
  open,
  there,
}: SendGiven & { there: PackOf }) {
  const { t } = useTranslation();
  const id = useId();
  const state = useSyncExternalStore(project.subscribe, () => project.state);
  const found = useSyncExternalStore(there.subscribe, () => there.state);
  useSyncExternalStore(desk.subscribe, () => desk.state);
  const last = desk.of(submit).run;
  const run = last && samePath(last.folder, root) ? last : null;
  const { isUnsaved, isHeld, save } = useSavedFirst(text);
  const [live, setLive] = useState(false);
  const [asking, setAsking] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const step = useStepOfPack();
  const stands = standing(run, found);
  const isMaking = run?.kind === "running";
  const pack = isMaking ? null : (found.told?.pack ?? null);
  useEffect(() => there.enter(project), [there, project]);
  useEffect(() => {
    // What another program did to the folder of a pack is no change of the project's files.
    globalThis.addEventListener("focus", there.again);
    return () => globalThis.removeEventListener("focus", there.again);
  }, [there]);
  const web = (live: boolean) =>
    askedOf(submit, givenFor(live))?.effects.map(({ says }) => says) ?? [];
  const start = async (live: boolean) => {
    if (await save()) await make(desk, project, there, submit, root, live);
  };
  const begin = (event: FormEvent) => {
    event.preventDefault();
    if (last?.kind === "running") return;
    if (live) setAsking(true);
    else void start(false);
  };
  const plain = () => {
    // The button that was pressed goes when it starts. This one stays.
    button.current?.focus();
    void start(false);
  };
  const went = run && wentHow(run);
  return (
    <section aria-labelledby={id}>
      <h2 id={id}>{t("send.pack.title")}</h2>
      <Stands stands={stands} pack={pack} waitsFor={isMaking ? run.waitsFor : found.waitsFor} />
      {state.unwatched !== null && (
        <p className="note">
          {t("send.pack.unwatched")} <OutsideText>{state.unwatched}</OutsideText>
        </p>
      )}
      <div className="buttons">
        <Button
          className="quiet-button"
          onPress={() => {
            if (!isMaking) void there.look();
          }}
          aria-disabled={isMaking || found.doing !== null}
        >
          {t("send.pack.look")}
        </Button>
      </div>
      {/* While one is made, the engine refuses to look. It is asked again after it. */}
      {!isMaking && found.failed && <Not title={t("send.pack.failed")} done={found.failed} />}
      {pack && found.told && <InPack {...{ pack, root, documents }} there={found.told} />}
      <p>{t("send.pack.says")}</p>
      <p>{t("send.pack.replaces")}</p>
      <Web says={t("build.web")} all={web(false)} />
      <form onSubmit={begin}>
        <OnOff
          label={t("build.live")}
          help={t("build.live_help")}
          on={live}
          turn={setLive}
          wrong={null}
        />
        {isUnsaved && <p className="note">{t("send.pack.unsaved")}</p>}
        <Button
          ref={button}
          className="main-button"
          type="submit"
          aria-disabled={last?.kind === "running"}
        >
          {t(isUnsaved ? "send.pack.save_and_run" : "send.pack.run")}
        </Button>
      </form>
      {isHeld && <NotAllSaved text={text} says={t("send.pack.not_saved")} write={write} />}
      <RunView
        command={submit}
        run={run && asShown(run)}
        stop={() => desk.stop(submit)}
        capabilities={capabilities}
        open={open}
        own={{
          step,
          ended: went && t(`send.pack.went.${saidOf(went, stands.kind)}`),
          verdict: run && isApart(run) ? t("send.pack.apart") : null,
          after: run && (
            <AfterPack
              run={run}
              documents={documents}
              plain={plain}
              importing={capabilities.commands.find((one) => one.name === IMPORT.name) ?? null}
              open={open}
            />
          ),
        }}
      />
      <Question
        title={t("send.pack.ask")}
        open={asking}
        answer={(yes) => {
          setAsking(false);
          if (yes) void start(true);
        }}
        yes={t("send.pack.yes")}
        no={t("ask.no")}
      >
        <p>{t("build.ask_says")}</p>
        <Web says={t("build.ask_web")} all={web(true)} />
      </Question>
    </section>
  );
}

interface StandsGiven {
  stands: Standing;
  pack: Pack | null;
  /** The command of an agent that what runs waits for, where it does. */
  waitsFor: string | null;
}

/** Whether the line is done, in a word or two, and what is known of the pack. */
function Stands({ stands, pack, waitsFor }: StandsGiven) {
  const { t } = useTranslation();
  // The button makes one of the most common kind. Where that is another, the engine says what to do.
  const again = pack?.again;
  const isApart =
    again !== undefined && (again.values === null || Object.keys(again.values).length > 0);
  const says = t(`send.pack.stands.${stands.kind}`);
  // Nobody is told to make one again that is as it has to be, or may be.
  const isToDo = stands.kind !== "done" && stands.kind !== "looking";
  const isWaiting = waitsFor !== null && (stands.kind === "looking" || stands.kind === "making");
  return (
    <div role="status">
      <p>
        <span className="chip" data-stands={stands.kind}>
          {t(isWaiting ? "tools.waiting" : `send.pack.is.${stands.kind}`)}
        </span>{" "}
        {isWaiting ? <Doing says={says} waitsFor={waitsFor} /> : says}{" "}
        {"all" in stands && <EngineText>{stands.all.join(", ")}</EngineText>}
      </p>
      {isApart && (
        <p>
          {t(isToDo ? "findings.hint" : "send.pack.again")} <EngineText>{again.says}</EngineText>
        </p>
      )}
    </div>
  );
}

/** What a step is called, where the app has a word for it. */
function useStepOfPack(): (id: string) => string | null {
  const { t } = useTranslation();
  const ofBuild = useStep();
  return (id) => {
    const known = STEPS.find((one) => one === id);
    return known ? t(`send.pack.steps.${known}`) : ofBuild(id);
  };
}
