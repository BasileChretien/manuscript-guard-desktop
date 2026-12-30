// What a check, an audit or a comparison found: what must be fixed first, where it is and what to do
// about it. It says of no paper that it is right, and shows what the engine says of its own checks.

import { Fragment, type ReactNode, useState } from "react";
import { Button } from "react-aria-components/Button";
import { Label } from "react-aria-components/Label";
import { ListBox, ListBoxItem } from "react-aria-components/ListBox";
import { Popover } from "react-aria-components/Popover";
import { Select, SelectValue } from "react-aria-components/Select";
import { ToggleButton } from "react-aria-components/ToggleButton";
import { ToggleButtonGroup } from "react-aria-components/ToggleButtonGroup";
import { useTranslation } from "react-i18next";
import { Box } from "../box.tsx";
import type { Capabilities, Command } from "../engine/capabilities.ts";
import { EngineText } from "../quoted.tsx";
import {
  compared,
  type Finding,
  filtered,
  mustFix,
  type Report,
  SEVERITIES,
  type Severity,
} from "./findings.ts";
import { Answer, GateName, gateWords, OneFinding, Parts, Where } from "./OneFinding.tsx";

interface Given {
  report: Report;
  /** What the same run found the time before, where there was one. */
  before: Report | null;
  /** Where it ran. */
  folder: string;
  capabilities: Capabilities;
  /** The tool these were found with, which is open. */
  tool: string;
  /** Opens the tool that answers a finding. */
  open: (command: Command) => void;
  /** Said where they are from before a change. */
  old?: ReactNode;
  /** Said in place of whether anything must be fixed, where the report alone does not tell. */
  verdict?: string | null | undefined;
  /** Whether no AI agent is to read the paper, so that none is said to have a skill for a finding. */
  noAgent?: boolean | undefined;
}

export function Findings(given: Given) {
  const { report, before, folder, capabilities, tool, open, old, verdict, noAgent } = given;
  const { t } = useTranslation();
  const [severity, setSeverity] = useState<Severity | null>(null);
  const [gate, setGate] = useState<string | null>(null);
  const { findings, stage, counts, uncompared, statements } = report;
  const change = before && compared(before.findings, findings);
  const named = (id: string) => <GateName id={id} capabilities={capabilities} />;
  const shown = filtered(findings, { severity, gate });
  return (
    <>
      <h2>{t("findings.title")}</h2>
      {old}
      <p>{verdict ?? t(mustFix(report) ? "findings.not_ok" : "findings.ok")}</p>
      {uncompared && <p>{t("findings.uncompared")}</p>}
      {stage !== null && (
        <p>
          {t("findings.stage")} <EngineText>{stage}</EngineText>
        </p>
      )}
      {findings.length > 0 && (
        <div className="filters">
          <Grave findings={findings} chosen={severity} choose={setSeverity} />
          <Gates findings={findings} known={capabilities} chosen={gate} choose={setGate} />
        </div>
      )}
      {change && change.fresh.size > 0 && <p>{t("findings.why_fresh")}</p>}
      <p role="status" className="status">
        {findings.length > 0 && shown.length === 0 && t("findings.none")}
      </p>
      {shown.length > 0 && (
        <ul className="findings" aria-label={t("findings.title")}>
          {shown.map((one, at) => (
            // Two findings can share a key.
            // biome-ignore lint/suspicious/noArrayIndexKey: the key and the place tell them apart
            <li key={`${one.key} ${at}`} data-severity={one.severity}>
              <OneFinding
                finding={one}
                folder={folder}
                fresh={change?.fresh}
                from={
                  one.section === null ? named(one.gate) : <EngineText>{one.section}</EngineText>
                }
              >
                <Answer
                  finding={one}
                  capabilities={capabilities}
                  tool={tool}
                  open={open}
                  noAgent={noAgent}
                />
              </OneFinding>
            </li>
          ))}
        </ul>
      )}
      {change && change.gone.length > 0 && (
        <details>
          <summary>{t("findings.gone", { count: change.gone.length })}</summary>
          <p>{t("findings.why_gone")}</p>
          <Parts parts={change.gone} where={(part) => <Where part={part} folder={folder} />} />
        </details>
      )}
      {counts.length > 0 && (
        <details>
          <summary>{t("findings.counted")}</summary>
          <ul>
            {counts.map(([name, count]) => (
              <li key={name}>
                <EngineText>{name.replaceAll("_", " ")}</EngineText>
                {t("findings.count", { count })}
              </li>
            ))}
          </ul>
        </details>
      )}
      {statements.length > 0 && <h2>{t("findings.statements")}</h2>}
      {statements.map(({ about, says }) => (
        <Fragment key={about}>
          <h3>{t(`findings.about_${about}`)}</h3>
          <Box label={t(`findings.about_${about}`)}>
            <EngineText>{says}</EngineText>
          </Box>
        </Fragment>
      ))}
    </>
  );
}

const ALL = "all";

function Grave({
  findings,
  chosen,
  choose,
}: {
  findings: readonly Finding[];
  chosen: Severity | null;
  choose: (severity: Severity | null) => void;
}) {
  const { t } = useTranslation();
  const count = (one: Severity) => findings.filter((found) => found.severity === one).length;
  return (
    <ToggleButtonGroup
      className="choices"
      aria-label={t("findings.show")}
      disallowEmptySelection
      selectedKeys={[chosen ?? ALL]}
      onSelectionChange={(keys) => choose(SEVERITIES.find((one) => keys.has(one)) ?? null)}
    >
      <ToggleButton id={ALL} className="quiet-button">
        {t("findings.all", { number: findings.length })}
      </ToggleButton>
      {SEVERITIES.map((one) => (
        <ToggleButton key={one} id={one} className="quiet-button">
          {t(`findings.those_${one}`, { number: count(one) })}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}

function Gates({
  findings,
  known,
  chosen,
  choose,
}: {
  findings: readonly Finding[];
  known: Capabilities;
  chosen: string | null;
  choose: (gate: string | null) => void;
}) {
  const { t } = useTranslation();
  const gates = [...new Set(findings.map((one) => one.gate))];
  if (gates.length < 2) return null;
  const every = t("findings.every_gate");
  return (
    <Select
      className="field"
      selectedKey={chosen ?? ALL}
      onSelectionChange={(key) => choose(key === ALL || key === null ? null : String(key))}
    >
      <Label>{t("findings.gate")}</Label>
      <Button className="choice">
        <SelectValue>{chosen === null ? every : <EngineText>{chosen}</EngineText>}</SelectValue>
      </Button>
      <Popover className="popover">
        <ListBox>
          <ListBoxItem id={ALL} textValue={every}>
            {every}
          </ListBoxItem>
          {gates.map((id) => (
            <ListBoxItem key={id} id={id} textValue={gateWords(t, id, known).says}>
              <GateName id={id} capabilities={known} />
            </ListBoxItem>
          ))}
        </ListBox>
      </Popover>
    </Select>
  );
}
