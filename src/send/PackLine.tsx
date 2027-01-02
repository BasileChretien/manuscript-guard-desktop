// The line of the pack: whether there is one and of which version of the paper, the button that has it
// made, how that goes, and what is in it.

import { type FormEvent, useId, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { IMPORT } from "../build/After.tsx";
import { useStep, Web } from "../build/BuildScreen.tsx";
import { NotAllSaved, useSavedFirst } from "../build/saved-first.tsx";
import { askedOf } from "../commands/effects.ts";
import { OnOff } from "../commands/FieldInput.tsx";
import { samePath } from "../commands/paths.ts";
import { RunView } from "../commands/RunView.tsx";
import { placed } from "../findings/findings.ts";
import { Question } from "../question.tsx";
import { EngineText, OutsideText } from "../quoted.tsx";
import { AfterPack } from "./AfterPack.tsx";
import {
  asShown,
  givenFor,
  isApart,
  make,
  STEPS,
  type Standing,
  standing,
  wentHow,
} from "./pack.ts";
import type { SendGiven } from "./SendScreen.tsx";

export function PackLine({
  submit,
  capabilities,
  builds: { desk, documents },
  project,
  text,
  root,
  write,
  open,
}: SendGiven) {
  const { t } = useTranslation();
  const id = useId();
  const state = useSyncExternalStore(project.subscribe, () => project.state);
  useSyncExternalStore(desk.subscribe, () => desk.state);
  const last = desk.of(submit).run;
  const run = last && samePath(last.folder, root) ? last : null;
  const { isUnsaved, isHeld, save } = useSavedFirst(text);
  const [live, setLive] = useState(false);
  const [asking, setAsking] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const step = useStepOfPack();
  const stands = standing(run, state);
  const web = (live: boolean) =>
    askedOf(submit, givenFor(live))?.effects.map(({ says }) => says) ?? [];
  const start = async (live: boolean) => {
    if (await save()) await make(desk, project, submit, root, live);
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
  const isOld = stands.kind === "old";
  return (
    <section aria-labelledby={id}>
      <h2 id={id}>{t("send.pack.title")}</h2>
      <Stands stands={stands} root={root} />
      {state.unwatched !== null && (
        <p className="note">
          {t("project.faults.not-watched")} <OutsideText>{state.unwatched}</OutsideText>
        </p>
      )}
      {(state.unwatched !== null || stands.kind === "unsure") && (
        <div className="buttons">
          <Button
            className="quiet-button"
            onPress={() => project.look()}
            aria-disabled={state.doing !== null}
          >
            {t("project.look")}
          </Button>
        </div>
      )}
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
          ended: went && t(`send.pack.went.${went === "made" && isOld ? "old" : went}`),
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

/** Whether the line is done, in a word or two, and what is known of the pack. */
function Stands({ stands, root }: { stands: Standing; root: string }) {
  const { t } = useTranslation();
  const folder = "folder" in stands ? stands.folder : null;
  return (
    <div role="status">
      <p>
        <span className="chip" data-stands={stands.kind}>
          {t(`send.pack.is.${stands.kind}`)}
        </span>{" "}
        {t(`send.pack.stands.${stands.kind}`)}{" "}
        {stands.kind === "old" && <EngineText>{stands.says}</EngineText>}
      </p>
      {stands.kind === "old" && stands.hint !== null && (
        <p>
          {t("findings.hint")} <EngineText>{stands.hint}</EngineText>
        </p>
      )}
      {folder !== null && (
        <p>
          {t("send.pack.where")} <EngineText>{placed(folder, root)}</EngineText>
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
