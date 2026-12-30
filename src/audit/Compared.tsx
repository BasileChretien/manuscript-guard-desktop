// What a comparison of two versions found, by its parts: the person's own comments first, then the
// authors' letter, what the checks found in the revised version, and what changed. It says of no comment
// that it was answered: that is the person's to judge.

import { Fragment, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { Capabilities, Command } from "../engine/capabilities.ts";
import type { Finding, Report } from "../findings/findings.ts";
import { Answer, GateName, OneFinding } from "../findings/OneFinding.tsx";
import { EngineText, PersonText } from "../quoted.tsx";
import { type Part, type PartId, partsOf } from "./revision.ts";

interface Given {
  /** The engine's `compare`. */
  command: Command;
  report: Report;
  /** The two that were compared: by now the form can name others. */
  versions: { old: string; new: string };
  /** Where it ran. */
  folder: string;
  capabilities: Capabilities;
  /** Opens the tool that answers a finding. */
  open: (command: Command) => void;
}

/** Those a reviewer comes for. The others are folded. */
const OPEN: ReadonlySet<PartId | null> = new Set(["comments", "letter", "audited"]);

export function Compared({ versions, ...given }: Given) {
  const { t } = useTranslation();
  return (
    <>
      <h2>{t("audit.again.found")}</h2>
      <p>{t("audit.again.v1_v2")}</p>
      <ul aria-label={t("audit.again.v1_v2")}>
        <li>
          {t("audit.again.v1")} <PersonText>{versions.old}</PersonText>
        </li>
        <li>
          {t("audit.again.v2")} <PersonText>{versions.new}</PersonText>
        </li>
      </ul>
      {partsOf(given.report).map((part) => (
        <OnePart key={part.name} part={part} {...given} />
      ))}
    </>
  );
}

type Shown = Omit<Given, "versions">;

function OnePart({ part, ...given }: Shown & { part: Part }) {
  const { t } = useTranslation();
  const { id, name, found, stood, same } = part;
  const list = (findings: readonly Finding[]) => <List findings={findings} {...given} />;
  const read = [...found, ...stood];
  const those = (["fail", "warn"] as const)
    .map((one) => ({ one, number: read.filter(({ severity }) => severity === one).length }))
    .filter(({ number }) => number > 0);
  return (
    <details className="part" open={OPEN.has(id)}>
      <summary>
        {id === null ? <EngineText>{name}</EngineText> : t(`audit.again.parts.${id}`)}{" "}
        {t("audit.again.number", { count: read.length + same.length })}
        {those.map(({ one, number }) => (
          <Fragment key={one}>
            {" "}
            <span className="chip" data-severity={one}>
              {t(`findings.those_${one}`, { number })}
            </span>
          </Fragment>
        ))}
      </summary>
      {id === "comments" && <p>{t("audit.again.yours")}</p>}
      {id === "audited" && <p>{t("audit.again.new_there", { count: found.length })}</p>}
      {list(found)}
      <Folded says={t("audit.again.stood", { count: stood.length })} among={stood} list={list} />
      <Folded says={t("audit.again.same", { count: same.length })} among={same} list={list} />
    </details>
  );
}

function Folded(given: {
  says: string;
  among: readonly Finding[];
  list: (findings: readonly Finding[]) => ReactNode;
}) {
  const { says, among, list } = given;
  if (among.length === 0) return null;
  return (
    <details>
      <summary>{says}</summary>
      {list(among)}
    </details>
  );
}

function List({
  findings,
  command,
  folder,
  capabilities,
  open,
}: Shown & { findings: readonly Finding[] }) {
  if (findings.length === 0) return null;
  return (
    <ul className="findings">
      {findings.map((one, at) => (
        // Two findings can share a key.
        // biome-ignore lint/suspicious/noArrayIndexKey: the key and the place tell them apart
        <li key={`${one.key} ${at}`} data-severity={one.severity}>
          <OneFinding
            finding={one}
            folder={folder}
            // The comparison is what the whole page is about, so only another check is named.
            from={one.gate !== command.name && <GateName id={one.gate} {...{ capabilities }} />}
          >
            <Answer
              finding={one}
              capabilities={capabilities}
              tool={command.name}
              open={open}
              // The paper was sent in confidence.
              noAgent
            />
          </OneFinding>
        </li>
      ))}
    </ul>
  );
}
