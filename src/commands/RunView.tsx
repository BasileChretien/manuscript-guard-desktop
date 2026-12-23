// How a command goes: the step it is at, what it prints, and how it ended.

import { useEffect, useRef } from "react";
import { Button } from "react-aria-components/Button";
import { ProgressBar } from "react-aria-components/ProgressBar";
import { useTranslation } from "react-i18next";
import { Box } from "../box.tsx";
import type { Outcome } from "../engine/client.ts";
import { EngineText, PersonText } from "../quoted.tsx";
import type { Run, Step } from "./desk.ts";
import { losesQuotes, typed } from "./typed.ts";

export function RunView({ run, stop }: { run: Run | null; stop: () => void }) {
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
    <section ref={section} className="run" aria-label={t("run.title")} tabIndex={-1}>
      {run?.kind === "running" && <Progress step={run.step} />}
      <p role="status" className="status">
        {run?.kind === "running" && t(run.stopping ? "run.ending" : "run.running")}
        {run?.kind === "ended" && <Ended outcome={run.outcome} />}
      </p>
      {run?.kind === "running" && (
        <>
          {run.step && <At step={run.step} />}
          <Button className="quiet-button" onPress={stop} aria-disabled={run.stopping}>
            {t(run.stopping ? "run.stopping" : "run.stop")}
          </Button>
        </>
      )}
      {run?.kind === "ended" && run.outcome.kind === "done" && (
        <Line line={run.outcome.line} folder={run.folder} />
      )}
      {run && run.printed !== "" && <Printed text={run.printed} cut={run.cut} />}
    </section>
  );
}

function Progress({ step }: { step: Step | null }) {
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
function At({ step: { step, done, total } }: { step: Step }) {
  const { t } = useTranslation();
  return (
    <p>
      <EngineText>{step}</EngineText> {total > 0 && t("run.counted", { done, total })}
    </p>
  );
}

function Ended({ outcome }: { outcome: Outcome }) {
  const { t } = useTranslation();
  switch (outcome.kind) {
    case "done":
      return outcome.exit === 0 ? t("run.done") : t("run.failed", { exit: outcome.exit });
    case "busy":
      return t("run.busy", { command: outcome.command });
    case "refused":
      return (
        <>
          {t("run.refused")} <EngineText>{outcome.said}</EngineText>
        </>
      );
    default:
      return t(`run.${outcome.kind}`);
  }
}

/** The same command as a person would type it at a terminal. */
function Line({ line, folder }: { line: readonly string[]; folder: string }) {
  const { t } = useTranslation();
  return (
    <>
      <h2>{t("run.line")}</h2>
      <p>
        {t(losesQuotes(line) ? "run.line_newer" : "run.line_in")} <PersonText>{folder}</PersonText>
      </p>
      <Box label={t("run.line")}>
        <EngineText>{typed(line)}</EngineText>
      </Box>
    </>
  );
}

/** What it printed. The last lines stay in view as it grows, unless the person scrolled away. */
function Printed({ text, cut }: { text: string; cut: boolean }) {
  const { t } = useTranslation();
  const box = useRef<HTMLElement>(null);
  const follows = useRef(true);
  // biome-ignore lint/correctness/useExhaustiveDependencies: it is the text that makes it grow
  useEffect(() => {
    if (box.current && follows.current) box.current.scrollTop = box.current.scrollHeight;
  }, [text]);
  return (
    <>
      <h2>{t("run.printed")}</h2>
      {cut && <p>{t("run.cut")}</p>}
      <Box
        label={t("run.printed")}
        box={box}
        onScroll={({ currentTarget: { scrollTop, clientHeight, scrollHeight } }) => {
          follows.current = scrollTop + clientHeight >= scrollHeight - 4;
        }}
      >
        <EngineText>{text}</EngineText>
      </Box>
    </>
  );
}
