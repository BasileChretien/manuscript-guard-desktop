// The review panel's page: which paper, what would be sent and to whom, the question, and the run.

import { type FormEvent, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { SwitchButton, SwitchField } from "react-aria-components/Switch";
import { Text } from "react-aria-components/Text";
import { useTranslation } from "react-i18next";
import { Box } from "../box.tsx";
import { Card } from "../card.tsx";
import type { Desk } from "../commands/desk.ts";
import { PathInput } from "../commands/FieldInput.tsx";
import { Doing } from "../commands/InUse.tsx";
import { samePath } from "../commands/paths.ts";
import { At, Printed, Progress } from "../commands/RunView.tsx";
import type { Outcome } from "../engine/client.ts";
import { type Project, rootOf } from "../project/project.ts";
import { EngineText, PersonText } from "../quoted.tsx";
import type { Providers } from "../settings/providers.ts";
import type { Choose } from "../shell/choose.ts";
import { AskToSend } from "./AskToSend.tsx";
import { ModelList } from "./ModelList.tsx";
import { NotRun } from "./NotRun.tsx";
import { PersonReads } from "./PersonReads.tsx";
import type { Panel, Phase } from "./panel.ts";
import { Statement } from "./Statement.tsx";
import { Filed, WhoReads } from "./WhoReads.tsx";
import { Wrote } from "./Wrote.tsx";

interface Given {
  panel: Panel;
  providers: Providers;
  desk: Desk;
  /** The one that is open. */
  project: Project;
  /** Leads to where the text of the paper in this folder is written. */
  toText: (folder: string) => void;
  choose: Choose;
}

export function ReviewPanel(given: Given) {
  const { panel, desk } = given;
  const { readings } = panel;
  const { folder } = useSyncExternalStore(desk.subscribe, () => desk.state);
  const { at } = useSyncExternalStore(readings.subscribe, () => readings.state);
  // Whatever else the engine does for the panel holds what is asked for here too.
  useHeld(panel);
  const reading = at && samePath(at.folder, folder.trim()) ? readings.of(at) : null;
  if (!reading) return <PanelPage {...given} />;
  return <PersonReads {...{ readings, reading }} held={panel.held} />;
}

/** Draws the page again as each part of the panel begins and ends what it does. */
function useHeld({ models, wrote, answers, wordings, who, readings }: Panel): void {
  useSyncExternalStore(models.subscribe, () => models.state);
  useSyncExternalStore(wrote.subscribe, () => wrote.state);
  useSyncExternalStore(answers.subscribe, () => answers.busy);
  useSyncExternalStore(wordings.subscribe, () => wordings.busy);
  useSyncExternalStore(who.subscribe, () => who.busy);
  useSyncExternalStore(readings.subscribe, () => readings.busy);
}

function PanelPage({ panel, providers, desk, project, toText, choose }: Given) {
  const { t } = useTranslation();
  const { folder } = useSyncExternalStore(desk.subscribe, () => desk.state);
  const { design, oneEach, phase } = useSyncExternalStore(panel.subscribe, () => panel.state);
  const { models, wrote, answers, wordings, who, readings } = panel;
  // It is said once, as the person comes back from their reading.
  const [filed] = useState(readings.state.filed);
  useEffect(() => readings.seen(), [readings]);
  const [tried, setTried] = useState(false);
  const at = folder.trim();
  const isOpen = useSyncExternalStore(project.subscribe, () => rootOf(project.state, at) !== null);
  const { held } = panel;
  /** Does what needs a paper, where one is named. */
  const inPaper = (todo: () => Promise<void>) => {
    setTried(true);
    if (at !== "") void todo();
  };
  const look = (event: FormEvent) => {
    event.preventDefault();
    inPaper(() => panel.look(at));
  };
  const isFiled = filed !== null && samePath(filed.folder, at);
  // What was shown for another paper is not shown for this one.
  const other = (phase.kind === "shown" || phase.kind === "unshown") && phase.folder !== at;
  return (
    <Card title={t("menu.panel")} focused={!isFiled}>
      {isFiled && <Filed file={filed.file} />}
      <p>{t("panel.says")}</p>
      <form onSubmit={look} noValidate>
        <PathInput
          label={t("panel.folder")}
          name={t("panel.folder")}
          help={t("panel.folder_help")}
          value={folder}
          change={(text) => desk.setFolder(text)}
          choices={["folder"]}
          choose={choose}
          wrong={tried && at === "" ? t("wrong.missing") : null}
        />
      </form>
      <WhoReads
        {...{ who, readings, models, held }}
        folder={at}
        show={() => inPaper(() => who.look(at))}
      />
      <ModelList
        models={models}
        providers={providers}
        folder={at}
        held={held}
        show={() => inPaper(() => models.look(at))}
      />
      <form onSubmit={look} noValidate>
        <Choice
          label={t("panel.design")}
          help={t("panel.design_help")}
          on={design}
          turn={(on) => panel.choose({ design: on })}
          fixed={panel.busy}
        />
        <Choice
          label={t("panel.one_each")}
          help={t("panel.one_each_help")}
          on={oneEach}
          turn={(on) => panel.choose({ oneEach: on })}
          fixed={panel.busy}
        />
        <Button className="main-button" type="submit" aria-disabled={held}>
          {t("panel.look")}
        </Button>
        <p className="after">{t("panel.look_says")}</p>
      </form>
      <Now phase={other ? { kind: "none" } : phase} panel={panel} providers={providers} />
      <Wrote
        wrote={wrote}
        answers={answers}
        worded={{ wordings, isOpen, write: () => toText(at) }}
        folder={at}
        held={held}
        show={() => inPaper(() => wrote.look(at))}
        ask={(round) => {
          // The rounds shown are those of the paper.
          panel.choose({ design: false });
          void panel.look(at, round);
        }}
      />
    </Card>
  );
}

interface ChoiceGiven {
  label: string;
  help: string;
  on: boolean;
  turn: (on: boolean) => void;
  fixed: boolean;
}

function Choice({ label, help, on, turn, fixed }: ChoiceGiven) {
  return (
    <SwitchField className="field" isSelected={on} onChange={turn} isDisabled={fixed}>
      <SwitchButton className="switch">
        <span className="switch-track" />
        <span>{label}</span>
      </SwitchButton>
      <Text slot="description">{help}</Text>
    </SwitchField>
  );
}

/** What there is to see now. The focus follows it, since it comes after what the person pressed. */
function Now({ phase, panel, providers }: { phase: Phase; panel: Panel; providers: Providers }) {
  const { t } = useTranslation();
  // What can be sent changes with the keys there are.
  useSyncExternalStore(providers.subscribe, () => providers.state);
  const [asking, setAsking] = useState(false);
  const section = useRef<HTMLElement>(null);
  const was = useRef(phase.kind);
  useEffect(() => {
    // What was pressed can have gone with what was shown.
    const lost = document.activeElement === document.body;
    const follows = phase.kind === "looking" ? lost : phase.kind !== "none";
    if (was.current !== phase.kind && follows) {
      section.current?.focus({ preventScroll: phase.kind === "ended" });
    }
    was.current = phase.kind;
  }, [phase.kind]);
  return (
    <section ref={section} className="run" aria-label={t(titles[phase.kind])} tabIndex={-1}>
      <p role="status" className="status">
        {phase.kind === "looking" && <Doing says={t("panel.looking")} waitsFor={phase.waitsFor} />}
        {phase.kind === "sending" &&
          (phase.stopping ? (
            t("run.ending")
          ) : (
            <Doing says={t("panel.sending")} waitsFor={phase.waitsFor} />
          ))}
        {phase.kind === "ended" && <Ended outcome={phase.outcome} />}
      </p>
      {(phase.kind === "sending" || phase.kind === "ended") && (
        <p>
          {t("panel.of")} <PersonText>{phase.folder}</PersonText>
        </p>
      )}
      {phase.kind === "unshown" && <Unshown {...phase} />}
      {phase.kind === "shown" && (
        <>
          <Statement
            sending={phase.sending}
            panel={panel}
            providers={providers}
            again={() => void panel.look(phase.folder, phase.asked)}
          />
          <Button
            className="main-button"
            aria-disabled={panel.held || !panel.sendable(phase.sending)}
            onPress={() => !panel.held && panel.sendable(phase.sending) && setAsking(true)}
          >
            {t("panel.send")}
          </Button>
          <AskToSend
            sending={phase.sending}
            open={asking}
            answer={(yes) => {
              setAsking(false);
              if (yes) void panel.send();
            }}
          />
        </>
      )}
      {phase.kind === "sending" && (
        <>
          {phase.waitsFor === null && <Progress step={phase.step} />}
          {phase.step && <At step={phase.step} word={null} />}
          <Button className="quiet-button" onPress={panel.stop} aria-disabled={phase.stopping}>
            {t(phase.stopping ? "run.stopping" : "run.stop")}
          </Button>
        </>
      )}
      {(phase.kind === "sending" || phase.kind === "ended") && phase.printed !== "" && (
        <Printed printed={phase.printed} cut={phase.cut} folded={false} />
      )}
    </section>
  );
}

const titles = {
  none: "panel.shown",
  looking: "panel.shown",
  shown: "panel.shown",
  unshown: "panel.shown",
  sending: "run.title",
  ended: "run.title",
} as const;

function Unshown({ outcome, said }: { outcome: Outcome; said: string }) {
  const { t } = useTranslation();
  return (
    <>
      <p role="alert">
        {outcome.kind === "done" ? t("panel.unshown") : <NotRun outcome={outcome} />}
      </p>
      {said !== "" && (
        <>
          <p>{t("panel.unshown_why")}</p>
          <Box label={t("panel.unshown_why")}>
            <EngineText>{said.trim()}</EngineText>
          </Box>
        </>
      )}
    </>
  );
}

function Ended({ outcome }: { outcome: Outcome }) {
  const { t } = useTranslation();
  switch (outcome.kind) {
    case "done":
      if (outcome.exit === 1) return t("panel.waits");
      return outcome.exit === 0 ? t("panel.done") : t("panel.failed", { exit: outcome.exit });
    case "stopped":
      return t(outcome.isUnbegun ? "panel.unbegun" : "panel.stopped");
    case "lost":
      return t("panel.lost");
    default:
      return <NotRun outcome={outcome} />;
  }
}
