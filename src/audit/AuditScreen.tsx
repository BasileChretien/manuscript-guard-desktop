// The audit of a paper written anywhere: say whose it is, name it, say what its numbers come from, and
// read what the engine found. One that a journal sent is kept in a folder of its own first, and read
// there. Its revised version is set beside the version before it.

import { useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { Card } from "../card.tsx";
import type { Run } from "../commands/desk.ts";
import { RunView } from "../commands/RunView.tsx";
import type { Capabilities, Command } from "../engine/capabilities.ts";
import { Question } from "../question.tsx";
import { EngineText } from "../quoted.tsx";
import type { Choose } from "../shell/choose.ts";
import { After } from "./After.tsx";
import { AuditForm } from "./AuditForm.tsx";
import { type Asked, type Audit, filesOf, type Said, STEPS } from "./audit.ts";
import { Compared } from "./Compared.tsx";
import { Deleting } from "./Deleting.tsx";
import { KeptBefore } from "./KeepIt.tsx";
import { ModelHere } from "./ModelHere.tsx";
import { COMPARE_STEPS } from "./revision.ts";
import { TheFolder } from "./TheFolder.tsx";
import { ThePaper } from "./TheirPaper.tsx";
import { WhatWent } from "./WhatWent.tsx";

interface Given {
  /** The engine's `audit`. */
  command: Command;
  /** Its `compare`, where it has one. */
  comparing: Command | undefined;
  capabilities: Capabilities;
  audit: Audit;
  choose: Choose;
  /** Opens a tool that answers a finding. */
  open: (command: Command) => void;
  /** Whether the person comes from a button that is no longer there. */
  focused: boolean;
}

export function AuditScreen(given: Given) {
  const { command, comparing, capabilities, audit, choose, open, focused } = given;
  const { t } = useTranslation();
  const { desk, theirs } = audit;
  useSyncExternalStore(desk.subscribe, () => desk.state);
  const { held, cites } = useSyncExternalStore(theirs.subscribe, () => theirs.state);
  const own = useSyncExternalStore(audit.subscribe, () => audit.whose(command));
  const said: Said = { whose: held ? "theirs" : own, held, cites };
  const revised = theirs.compares ? comparing : undefined;
  const tool = revised ?? command;
  const run = audit.run(tool);
  /** The audit the question is about. */
  const [asking, setAsking] = useState<Asked | null>(null);
  const step = (id: string) => {
    const again = revised && COMPARE_STEPS.find((one) => one === id);
    if (again) return t(`audit.again.steps.${again}`);
    // A comparison audits each version, and says the steps of that as well.
    const known = STEPS.find((one) => one === id);
    return known ? t(`audit.steps.${known}`) : null;
  };
  const report = run?.kind === "ended" ? run.report : null;
  const last = audit.last(tool);
  return (
    <Card title={t("audit.title")} focused={focused}>
      <p>{t("audit.says")}</p>
      <WhatWent audit={audit} />
      {held && <TheFolder command={command} audit={audit} held={held} choose={choose} />}
      <AuditForm
        // Another paper has another form: what was wrong in this one is not in that.
        key={held?.folder ?? ""}
        {...{ command, comparing, revised, audit, said, choose }}
        ask={setAsking}
      />
      {!held && said.whose === "theirs" && (
        <KeptBefore command={command} audit={audit} choose={choose} />
      )}
      <RunView
        key={`${tool.name} ${held?.folder ?? ""}`}
        command={tool}
        run={run}
        stop={() => desk.stop(tool)}
        capabilities={capabilities}
        open={open}
        own={{
          // The answer can be put right after the run, and its findings are there still.
          noAgent: said.whose === "theirs" || last?.whose === "theirs",
          step,
          ended: run && report && isPartly(run) ? t("audit.partly") : null,
          after: run && <After command={tool} run={run} audit={audit} ask={setAsking} />,
          found: revised && run && report && last?.before && (
            <Compared
              command={revised}
              report={report}
              versions={{ old: last.before, new: last.paper }}
              folder={run.folder}
              capabilities={capabilities}
              open={open}
            />
          ),
        }}
      />
      {held && <ModelHere key={`${held.folder} model`} audit={audit} held={held} />}
      <Deleting command={command} audit={audit} />
      <Question
        title={t("audit.ask")}
        open={asking !== null}
        answer={(yes) => {
          setAsking(null);
          if (yes && asking) void audit.start(command, asking);
        }}
        yes={t("ask.yes")}
        no={t("ask.no")}
      >
        {asking && <ThePaper audit={asking} />}
        {asking?.whose === "theirs" && <p>{t("audit.ask_theirs")}</p>}
        <p>{t("audit.ask_says")}</p>
        <p>
          <EngineText>{command.arguments.properties.lookup?.description ?? ""}</EngineText>
        </p>
      </Question>
    </Card>
  );
}

const isPartly = (run: Run) => (filesOf(run)?.missing.length ?? 0) > 0;
