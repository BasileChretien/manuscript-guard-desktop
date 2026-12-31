// How a command goes: the step it is at, what it prints, and how it ended.

import { type ReactNode, useEffect, useRef } from "react";
import { Button } from "react-aria-components/Button";
import { ProgressBar } from "react-aria-components/ProgressBar";
import { useTranslation } from "react-i18next";
import { Box } from "../box.tsx";
import type { Capabilities, Command } from "../engine/capabilities.ts";
import type { Outcome } from "../engine/client.ts";
import { Findings } from "../findings/Findings.tsx";
import { isObject, isText } from "../findings/findings.ts";
import { EngineText } from "../quoted.tsx";
import { FaultWords } from "../settings/KeyAt.tsx";
import type { Run, Step } from "./desk.ts";
import { Busy, Doing } from "./InUse.tsx";

interface Given {
  command: Command;
  run: Run | null;
  stop: () => void;
  capabilities: Capabilities;
  /** Opens another tool. */
  open: (command: Command) => void;
  /** What a screen of its own adds: what it calls this, where it can show two of them, what it calls a
   * step, how it says that the run ended and whether anything must be fixed, where it has a word for
   * it, what it offers then, whether no AI agent is to read the paper, and what was found, where it
   * shows that in a way of its own. */
  own?: {
    label?: string;
    noAgent?: boolean;
    /** Whether what it printed is folded away once it has ended. */
    folds?: boolean;
    step: (step: string) => string | null;
    ended?: string | null;
    verdict?: string | null;
    after: ReactNode;
    found?: ReactNode;
  };
}

export function RunView({ command, run, stop, capabilities, open, own }: Given) {
  const { t } = useTranslation();
  const section = useRef<HTMLElement>(null);
  const kind = run?.kind;
  const was = useRef(kind);
  useEffect(() => {
    // The button that stops it has gone, and the focus with it where it was there.
    const lost = document.activeElement === document.body;
    if (was.current === "running" && kind === "ended" && lost) {
      section.current?.focus({ preventScroll: true });
    }
    was.current = kind;
  }, [kind]);
  return (
    <section ref={section} className="run" aria-label={own?.label ?? t("run.title")} tabIndex={-1}>
      {run?.kind === "running" && run.waitsFor === null && <Progress step={run.step} />}
      <p role="status" className="status">
        {run?.kind === "running" &&
          (run.stopping ? (
            t("run.ending")
          ) : (
            <Doing says={t("run.running")} waitsFor={run.waitsFor} />
          ))}
        {run?.kind === "ended" &&
          (own?.ended ?? <Ended outcome={run.outcome} found={run.report !== null} />)}
      </p>
      {run?.kind === "running" && (
        <>
          {run.step && <At step={run.step} word={own?.step(run.step.step) ?? null} />}
          <Button className="quiet-button" onPress={stop} aria-disabled={run.stopping}>
            {t(run.stopping ? "run.stopping" : "run.stop")}
          </Button>
        </>
      )}
      {run?.kind === "ended" && own?.after}
      {run?.kind === "ended" && run.report && own?.found}
      {run?.kind === "ended" && run.report && !own?.found && (
        <Findings
          report={run.report}
          before={run.before}
          verdict={own?.verdict}
          noAgent={own?.noAgent}
          folder={run.folder}
          capabilities={capabilities}
          tool={command.name}
          open={open}
        />
      )}
      {run && run.printed !== "" && (
        <Printed
          {...run}
          folded={run.kind === "ended" && (own?.folds === true || isForAProgram(run))}
        />
      )}
    </section>
  );
}

export function Progress({ step }: { step: Step | null }) {
  const { t } = useTranslation();
  const counted = step !== null && step.total > 0;
  return (
    <ProgressBar
      className="progress"
      aria-label={t("run.running")}
      isIndeterminate={!counted}
      value={step?.done ?? 0}
      maxValue={counted ? step.total : 100}
    >
      {({ percentage }) => (
        <div className="progress-fill" style={counted ? { width: `${percentage}%` } : {}} />
      )}
    </ProgressBar>
  );
}

/** The step it is at. It is not said aloud at each change, of which there can be hundreds. */
export function At({ step: { step, done, total }, word }: { step: Step; word: string | null }) {
  const { t } = useTranslation();
  return (
    <p>
      {word ?? <EngineText>{step}</EngineText>} {total > 0 && t("run.counted", { done, total })}
    </p>
  );
}

export function Ended({ outcome, found }: { outcome: Outcome; found: boolean }) {
  const { t } = useTranslation();
  switch (outcome.kind) {
    case "done":
      // A check that found something ends with 1, and one that could not be made with 2.
      if (found && outcome.exit <= 1) return t("run.found");
      if (refusalOf(outcome) !== null) {
        return (
          <>
            {t("run.not_done")} <EngineText>{refusalOf(outcome)}</EngineText>
          </>
        );
      }
      return outcome.exit === 0 ? t("run.done") : t("run.failed", { exit: outcome.exit });
    case "stopped":
      return t(outcome.isUnbegun ? "run.unbegun" : "run.stopped");
    case "busy":
      return <Busy outcome={outcome} />;
    case "refused":
      return (
        <>
          {t("run.refused")} <EngineText>{outcome.said}</EngineText>
        </>
      );
    case "unsent":
      return <FaultWords fault={outcome.fault} />;
    default:
      return t(`run.${outcome.kind}`);
  }
}

/** Why a command with `--json` did not do its work: it ends with 2, and says so in place of its
 * report. */
function refusalOf({ exit, json }: Extract<Outcome, { kind: "done" }>): string | null {
  const said = isObject(json) ? json : {};
  // `build` gives its report all the same, and in it a code beside why.
  const why = isObject(said.error) ? said.error.says : said.error;
  if (exit !== 2 || !isText(why)) return null;
  return [why, ...(Array.isArray(said.details) ? said.details : [])].join(" ");
}

/** Whether what it printed is for a program to read, and is all shown by the app. */
const isForAProgram = ({ report, outcome }: Extract<Run, { kind: "ended" }>): boolean =>
  report !== null || (outcome.kind === "done" && refusalOf(outcome) !== null);

/** What it printed. The last lines stay in view as it grows, unless the person scrolled away. */
export function Printed({
  printed,
  cut,
  folded,
}: {
  printed: string;
  cut: boolean;
  folded: boolean;
}) {
  const { t } = useTranslation();
  const box = useRef<HTMLElement>(null);
  const follows = useRef(true);
  // biome-ignore lint/correctness/useExhaustiveDependencies: it is the text that makes it grow
  useEffect(() => {
    if (box.current && follows.current) box.current.scrollTop = box.current.scrollHeight;
  }, [printed]);
  const said = (
    <>
      {cut && <p>{t("run.cut")}</p>}
      <Box
        label={t("run.printed")}
        box={box}
        onScroll={({ currentTarget: { scrollTop, clientHeight, scrollHeight } }) => {
          follows.current = scrollTop + clientHeight >= scrollHeight - 4;
        }}
      >
        <EngineText>{printed}</EngineText>
      </Box>
    </>
  );
  // A report is printed for a program to read, and is shown as findings above.
  if (folded) {
    return (
      <details>
        <summary>{t("run.printed")}</summary>
        {said}
      </details>
    );
  }
  return (
    <>
      <h2>{t("run.printed")}</h2>
      {said}
    </>
  );
}
