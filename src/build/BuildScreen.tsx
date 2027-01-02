// The paper of a project, built: how its citations are to be, how it goes, and what was built.

import { type FormEvent, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { Card } from "../card.tsx";
import { OnOff } from "../commands/FieldInput.tsx";
import type { Entries } from "../commands/form.ts";
import { samePath } from "../commands/paths.ts";
import { RunView } from "../commands/RunView.tsx";
import type { Capabilities, Command } from "../engine/capabilities.ts";
import { Question } from "../question.tsx";
import { EngineText, PersonText } from "../quoted.tsx";
import { After, IMPORT } from "./After.tsx";
import { asShown, type Builds, isApart, onTheWeb, STEPS, type Wanted, wentHow } from "./build.ts";
import { NotAllSaved, type Typed, useSavedFirst } from "./saved-first.tsx";

interface Given {
  /** The engine's `build`. */
  command: Command;
  capabilities: Capabilities;
  builds: Builds;
  /** The paper's text, which is built as it is saved. */
  text: Typed;
  /** The project's own folder. */
  root: string;
  /** Leads to the project. */
  back: () => void;
  /** Leads to where the text is written. */
  write: () => void;
  /** Opens a tool, with this filled in where something is. */
  open: (command: Command, filled?: Entries) => void;
}

export function BuildScreen({
  command,
  capabilities,
  builds,
  text,
  root,
  back,
  write,
  open,
}: Given) {
  const { t } = useTranslation();
  const { desk, documents } = builds;
  useSyncExternalStore(desk.subscribe, () => desk.state);
  const last = desk.of(command).run;
  const run = last && samePath(last.folder, root) ? last : null;
  const { isUnsaved, isHeld, save } = useSavedFirst(text);
  const [live, setLive] = useState(false);
  /** What the question is about. */
  const [asking, setAsking] = useState<Wanted | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const start = async (wanted: Wanted) => {
    if (await save()) await builds.start(command, root, wanted);
  };
  const begin = (wanted: Wanted) => {
    if (last?.kind === "running") return;
    if (wanted.live) setAsking(wanted);
    else void start(wanted);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    begin({ live, unchecked: false });
  };
  const instead = (wanted: Wanted) => {
    // The button that was pressed goes when the build starts. This one stays.
    button.current?.focus();
    begin(wanted);
  };
  const step = useStep();
  const went = run && wentHow(run);
  return (
    <Card title={t("build.title")} focused>
      <p>{t("build.says")}</p>
      <p>
        <PersonText>{root}</PersonText>
      </p>
      <p>{t("build.replaces")}</p>
      <Web says={t("build.web")} all={onTheWeb(command, { live: false, unchecked: false })} />
      <form onSubmit={submit}>
        <OnOff
          label={t("build.live")}
          help={t("build.live_help")}
          on={live}
          turn={setLive}
          wrong={null}
        />
        {isUnsaved && <p className="note">{t("build.unsaved")}</p>}
        <div className="buttons">
          <Button
            ref={button}
            className="main-button"
            type="submit"
            aria-disabled={last?.kind === "running"}
          >
            {t(isUnsaved ? "build.save_and_run" : "build.run")}
          </Button>
          <Button className="quiet-button" onPress={back}>
            {t("build.back")}
          </Button>
        </div>
      </form>
      {isHeld && <NotAllSaved text={text} says={t("build.not_saved")} write={write} />}
      <RunView
        command={command}
        run={run && asShown(run)}
        stop={() => desk.stop(command)}
        capabilities={capabilities}
        open={open}
        own={{
          step,
          ended: went && t(`build.went.${went}`),
          verdict: run && isApart(run) ? t("build.apart") : null,
          after: run && (
            <After
              run={run}
              documents={documents}
              build={instead}
              importing={capabilities.commands.find((one) => one.name === IMPORT.name) ?? null}
              open={open}
            />
          ),
        }}
      />
      <Question
        title={t("build.ask")}
        open={asking !== null}
        answer={(yes) => {
          setAsking(null);
          if (yes && asking) void start(asking);
        }}
        yes={t("build.yes")}
        no={t("ask.no")}
      >
        <p>{t("build.ask_says")}</p>
        {asking && <Web says={t("build.ask_web")} all={onTheWeb(command, asking)} />}
      </Question>
    </Card>
  );
}

/** What a step of a build is called, where the app has a word for it. */
export function useStep(): (id: string) => string | null {
  const { t } = useTranslation();
  return (id) => {
    const known = STEPS.find((one) => one === id);
    return known ? t(`build.steps.${known}`) : null;
  };
}

/** What a build may do on the web, as the engine says it. */
export function Web({ says, all }: { says: string; all: readonly string[] }) {
  if (all.length === 0) return null;
  return (
    <>
      <p>{says}</p>
      <ul>
        {all.map((one) => (
          <li key={one}>
            <EngineText>{one}</EngineText>
          </li>
        ))}
      </ul>
    </>
  );
}
