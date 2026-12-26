// What a check, an audit or a comparison found: what must be fixed first, where it is and what to do
// about it. It says of no paper that it is right, and shows what the engine says of its own checks.

import type { TFunction } from "i18next";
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
import { type Capabilities, type Command, routeOf } from "../engine/capabilities.ts";
import { EngineText, PersonText } from "../quoted.tsx";
import {
  compared,
  type Finding,
  filtered,
  mustFix,
  type Part,
  type Place,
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
  /** The tool these were found with, which is open. */
  tool: string;
  /** Opens the tool that answers a finding. */
  open: (command: Command) => void;
  /** Said where they are from before a change. */
  old?: ReactNode;
  /** Said in place of whether anything must be fixed, where the report alone does not tell. */
  verdict?: string | null | undefined;
}

export function Findings(given: Given) {
  const { report, before, folder, capabilities, tool, open, old, verdict } = given;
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
              <One
                finding={one}
                folder={folder}
                fresh={change?.fresh ?? NONE}
                from={
                  one.section === null ? named(one.gate) : <EngineText>{one.section}</EngineText>
                }
              >
                <Answer finding={one} capabilities={capabilities} tool={tool} open={open} />
              </One>
            </li>
          ))}
        </ul>
      )}
      {change && change.gone.length > 0 && (
        <details>
          <summary>{t("findings.gone", { count: change.gone.length })}</summary>
          <p>{t("findings.why_gone")}</p>
          <Parts parts={change.gone} folder={folder} fresh={NONE} />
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

const NONE: ReadonlySet<Part> = new Set();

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

/** What a gate is about, in the engine's words. A command that has findings of its own gives its name
 * for their gate. */
function gateWords(t: TFunction, id: string, { gates, commands }: Capabilities) {
  const says = gates.find((one) => one.id === id)?.says;
  if (says !== undefined) return { says: `${id}: ${says}`, by: "engine" } as const;
  if (commands.some((one) => one.name === id)) {
    return { says: t("findings.own", { command: id }), by: "app" } as const;
  }
  return { says: id, by: "engine" } as const;
}

function GateName({ id, capabilities }: { id: string; capabilities: Capabilities }) {
  const { t } = useTranslation();
  const { says, by } = gateWords(t, id, capabilities);
  return by === "app" ? says : <EngineText>{says}</EngineText>;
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

function One({
  finding,
  folder,
  fresh,
  from,
  children,
}: {
  finding: Finding;
  folder: string;
  /** Those that were not there before, findings and places. */
  fresh: ReadonlySet<Part>;
  /** The check it comes from. */
  from: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const { severity, question, mark, message, hint, parts } = finding;
  // The message of a finding on one place says it, so the place is not shown again by itself.
  const [only, ...more] = parts;
  const isFresh = fresh.has(finding) || (only && more.length === 0 && fresh.has(only));
  return (
    <>
      <p className="chips">
        <span className="chip" data-severity={severity}>
          {t(`findings.${severity}`)}
        </span>
        {question && <span className="chip">{t("findings.question")}</span>}
        {isFresh && <Fresh />}
        {mark && (
          <span className="chip">
            <EngineText>{mark}</EngineText>
          </span>
        )}
        <span className="from">{from}</span>
      </p>
      <p className="finding-says">
        <EngineText>{message}</EngineText>
      </p>
      <Where part={finding} folder={folder} />
      {more.length > 0 && <Parts parts={parts} folder={folder} fresh={fresh} />}
      {hint && (
        <p>
          {t("findings.hint")} <EngineText>{hint}</EngineText>
        </p>
      )}
      {children}
    </>
  );
}

function Fresh() {
  const { t } = useTranslation();
  return <span className="chip">{t("findings.fresh")}</span>;
}

/** Where it is, and the words of the paper there. */
function Where({ part: { path, place, context }, folder }: { part: Part; folder: string }) {
  return (
    <>
      {path !== null && (
        <p className="where">
          <PersonText>{placed(path, folder)}</PersonText> {place && <At place={place} />}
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

function At({ place }: { place: Place }) {
  const { t } = useTranslation();
  if (place.kind === "line") return t("findings.line", place);
  if (place.kind === "page") {
    const { page, line, printed } = place;
    return printed === null
      ? t("findings.page", { page, line })
      : t("findings.page_numbered", { page, line, printed });
  }
  const { heading, paragraph } = place;
  if (heading === null) return t("findings.no_heading", { paragraph });
  return (
    <>
      <PersonText>{heading}</PersonText>{" "}
      {paragraph === 0 ? t("findings.heading") : t("findings.paragraph", { paragraph })}
    </>
  );
}

function Parts({
  parts,
  folder,
  fresh,
}: {
  parts: readonly Part[];
  folder: string;
  fresh: ReadonlySet<Part>;
}) {
  return (
    <ul className="parts">
      {parts.map((one, at) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: they are never moved
        <li key={at}>
          <EngineText>{one.message}</EngineText> {fresh.has(one) && <Fresh />}
          <Where part={one} folder={folder} />
        </li>
      ))}
    </ul>
  );
}

/** What answers this finding, where the engine says it: a tool, which opens, and a skill, by its name.
 * What it says of the finding goes first, also where that is that nothing answers it. */
function Answer({
  finding: { code, route: own },
  capabilities,
  tool,
  open,
}: {
  finding: Finding;
  capabilities: Capabilities;
  tool: string;
  open: (command: Command) => void;
}) {
  const { t } = useTranslation();
  const route = own === undefined ? routeOf(code, capabilities) : own;
  // The tool these were found with is open: it is run again, and not opened.
  const other = capabilities.commands.find(
    (one) => one.name === route?.command?.[0] && one.name !== tool,
  );
  return (
    <>
      {route?.skill && (
        <p>
          {t(route.who === "author" ? "findings.skill_author" : "findings.skill")}{" "}
          <EngineText>{route.skill}</EngineText>
        </p>
      )}
      {other && (
        <Button className="quiet-button" onPress={() => open(other)}>
          {t("findings.tool", { command: other.name })}
        </Button>
      )}
    </>
  );
}
