// One finding, with the same words, hint and button wherever it is shown: on the page of a report, and
// beside the text it stands in.

import type { TFunction } from "i18next";
import type { ReactNode } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { type Capabilities, type Command, routeOf } from "../engine/capabilities.ts";
import { EngineText, PersonText } from "../quoted.tsx";
import { type Finding, type Part, type Place, placed } from "./findings.ts";

const NONE: ReadonlySet<Part> = new Set();

/** `where` says where it is in another way than by its file, its line and its words. */
export function OneFinding({
  finding,
  folder,
  fresh = NONE,
  from,
  where = (part) => <Where part={part} folder={folder} />,
  saysId,
  children,
}: {
  finding: Finding;
  folder: string;
  /** Those that were not there before, findings and places. */
  fresh?: ReadonlySet<Part> | undefined;
  /** The check it comes from. */
  from: ReactNode;
  where?: (part: Part) => ReactNode;
  /** Names what it says, for a button that is about it. */
  saysId?: string;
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
      <p className="finding-says" id={saysId}>
        <EngineText>{message}</EngineText>
      </p>
      {where(finding)}
      {more.length > 0 && <Parts parts={parts} fresh={fresh} where={where} />}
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
export function Where({ part: { path, place, context }, folder }: { part: Part; folder: string }) {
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
  if (place.kind === "line") return t("findings.line", { line: place.line });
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

export function Parts({
  parts,
  fresh = NONE,
  where,
}: {
  parts: readonly Part[];
  fresh?: ReadonlySet<Part> | undefined;
  where: (part: Part) => ReactNode;
}) {
  return (
    <ul className="parts">
      {parts.map((one, at) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: they are never moved
        <li key={at}>
          <EngineText>{one.message}</EngineText> {fresh.has(one) && <Fresh />}
          {where(one)}
        </li>
      ))}
    </ul>
  );
}

/** What answers this finding, where the engine says it: a tool, which opens, and a skill, by its name.
 * What it says of the finding goes first, also where that is that nothing answers it. */
export function Answer({
  finding: { code, route: own },
  capabilities,
  tool,
  open,
  noAgent = false,
}: {
  finding: Finding;
  capabilities: Capabilities;
  tool: string;
  open: (command: Command) => void;
  noAgent?: boolean | undefined;
}) {
  const { t } = useTranslation();
  const route = own === undefined ? routeOf(code, capabilities) : own;
  // The tool these were found with is open: it is run again, and not opened.
  const other = capabilities.commands.find(
    (one) => one.name === route?.command?.[0] && one.name !== tool,
  );
  return (
    <>
      {route?.skill && !noAgent && (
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

/** What a gate is about, in the engine's words. A command that has findings of its own gives its name
 * for their gate. */
export function gateWords(t: TFunction, id: string, { gates, commands }: Capabilities) {
  const says = gates.find((one) => one.id === id)?.says;
  if (says !== undefined) return { says: `${id}: ${says}`, by: "engine" } as const;
  if (commands.some((one) => one.name === id)) {
    return { says: t("findings.own", { command: id }), by: "app" } as const;
  }
  return { says: id, by: "engine" } as const;
}

export function GateName({ id, capabilities }: { id: string; capabilities: Capabilities }) {
  const { t } = useTranslation();
  const { says, by } = gateWords(t, id, capabilities);
  return by === "app" ? says : <EngineText>{says}</EngineText>;
}
