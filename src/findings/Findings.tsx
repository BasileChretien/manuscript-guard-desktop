// What a check, an audit or a comparison found: what must be fixed first, where it is and what to do
// about it. It says of no paper that it is right, and shows what the engine says of its own checks.

import { type ReactNode, useState } from "react";
import { Button } from "react-aria-components/Button";
import { Label } from "react-aria-components/Label";
import { ListBox, ListBoxItem } from "react-aria-components/ListBox";
import { Popover } from "react-aria-components/Popover";
import { Select, SelectValue } from "react-aria-components/Select";
import { ToggleButton } from "react-aria-components/ToggleButton";
import { ToggleButtonGroup } from "react-aria-components/ToggleButtonGroup";
import { useTranslation } from "react-i18next";
import { Box } from "../box.tsx";
import type { Capabilities, Command, Gate } from "../engine/capabilities.ts";
import { EngineText, PersonText } from "../quoted.tsx";
import {
  compared,
  type Finding,
  filtered,
  mustFix,
  type Part,
  placed,
  type Report,
  SEVERITIES,
  type Severity,
} from "./findings.ts";

interface Given {
  report: Report;
  /** What the same run found the time before, where there was one. */
  before: Report | null;
  /** Where it ran. */
  folder: string;
  capabilities: Capabilities;
  /** Opens the tool that answers a finding. */
  open: (command: Command) => void;
}

export function Findings({ report, before, folder, capabilities, open }: Given) {
  const { t } = useTranslation();
  const [severity, setSeverity] = useState<Severity | null>(null);
  const [gate, setGate] = useState<string | null>(null);
  const { findings, statement } = report;
  const change = before && compared(before.findings, findings);
  const shown = filtered(findings, { severity, gate });
  return (
    <>
      <h2>{t("findings.title")}</h2>
      <p>{t(mustFix(report) ? "findings.not_ok" : "findings.ok")}</p>
      {findings.length > 0 && (
        <div className="filters">
          <Grave findings={findings} chosen={severity} choose={setSeverity} />
          <Gates findings={findings} known={capabilities.gates} chosen={gate} choose={setGate} />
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
              <One
                finding={one}
                folder={folder}
                fresh={change?.fresh.has(one) ?? false}
                from={one.section ?? named(one.gate, capabilities.gates)}
              >
                <Answer code={one.code} capabilities={capabilities} open={open} />
              </One>
            </li>
          ))}
        </ul>
      )}
      {change && change.gone.length > 0 && (
        <details>
          <summary>{t("findings.gone", { count: change.gone.length })}</summary>
          <Parts parts={change.gone} folder={folder} />
        </details>
      )}
      {statement.length > 0 && (
        <>
          <h2>{t("findings.statement")}</h2>
          <Box label={t("findings.statement")}>
            <EngineText>{statement.join("\n")}</EngineText>
          </Box>
        </>
      )}
    </>
  );
}

const ALL = "all";

/** A group of checks as the engine describes it, where it does. */
function named(id: string, gates: readonly Gate[]): string {
  const says = gates.find((one) => one.id === id)?.says;
  return says === undefined ? id : `${id}: ${says}`;
}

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
  known: readonly Gate[];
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
            <ListBoxItem key={id} id={id} textValue={named(id, known)}>
              <EngineText>{named(id, known)}</EngineText>
            </ListBoxItem>
          ))}
        </ListBox>
      </Popover>
    </Select>
  );
}

function One({
  finding,
  folder,
  fresh,
  from,
  children,
}: {
  finding: Finding;
  folder: string;
  fresh: boolean;
  /** The check it comes from. */
  from: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const { severity, question, message, hint, parts } = finding;
  return (
    <>
      <p className="chips">
        <span className="chip" data-severity={severity}>
          {t(`findings.${severity}`)}
        </span>
        {question && <span className="chip">{t("findings.question")}</span>}
        {fresh && <span className="chip">{t("findings.fresh")}</span>}
        <span className="from">
          <EngineText>{from}</EngineText>
        </span>
      </p>
      <p className="finding-says">
        <EngineText>{message}</EngineText>
      </p>
      <Where part={finding} folder={folder} />
      {parts.length > 1 && <Parts parts={parts} folder={folder} />}
      {hint && (
        <p>
          {t("findings.hint")} <EngineText>{hint}</EngineText>
        </p>
      )}
      {children}
    </>
  );
}

/** Where it is, and the words of the paper there. */
function Where({ part: { path, line, context }, folder }: { part: Part; folder: string }) {
  const { t } = useTranslation();
  return (
    <>
      {path !== null && (
        <p className="where">
          <PersonText>{placed(path, folder)}</PersonText>{" "}
          {line !== null && t("findings.line", { line })}
        </p>
      )}
      {context !== null && (
        <blockquote>
          <PersonText>{context}</PersonText>
        </blockquote>
      )}
    </>
  );
}

function Parts({ parts, folder }: { parts: readonly Part[]; folder: string }) {
  return (
    <ul className="parts">
      {parts.map((one, at) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: they are never moved
        <li key={at}>
          <EngineText>{one.message}</EngineText>
          <Where part={one} folder={folder} />
        </li>
      ))}
    </ul>
  );
}

/** What answers a finding, where the engine says it: a tool, which opens, and a skill, by its name. */
function Answer({
  code,
  capabilities: { codes, commands },
  open,
}: {
  code: string;
  capabilities: Capabilities;
  open: (command: Command) => void;
}) {
  const { t } = useTranslation();
  const route = codes.find((one) => one.code === code)?.route;
  const tool = commands.find((one) => one.name === route?.command?.[0]);
  return (
    <>
      {route?.skill && (
        <p>
          {t("findings.skill")} <EngineText>{route.skill}</EngineText>
        </p>
      )}
      {tool && (
        <Button className="quiet-button" onPress={() => open(tool)}>
          {t("findings.tool", { command: tool.name })}
        </Button>
      )}
    </>
  );
}
