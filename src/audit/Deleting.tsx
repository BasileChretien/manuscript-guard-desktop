// The review is sent. The person is asked whether the paper goes, with the name of each file that would.

import { useTranslation } from "react-i18next";
import { shown, shownIn } from "../commands/paths.ts";
import type { Command } from "../engine/capabilities.ts";
import { Question } from "../question.tsx";
import { PersonText } from "../quoted.tsx";
import type { Audit } from "./audit.ts";
import type { Deletion } from "./held.ts";

export function Deleting({ command, audit }: { command: Command; audit: Audit }) {
  const { t } = useTranslation();
  const { asks, again } = audit.theirs.state;
  return (
    <Question
      title={t("audit.delete.ask")}
      open={asks !== null}
      answer={(yes) => void audit.answer(command, yes)}
      yes={t("audit.delete.yes")}
      no={t("audit.delete.no")}
    >
      {asks && (
        <>
          {again && <p className="wrong">{t(`audit.delete.${again}`)}</p>}
          <p>{t("audit.delete.says")}</p>
          <p>
            <PersonText>{shown(asks.folder)}</PersonText>
          </p>
          <AllOfIt list={asks} />
          <p>{t("audit.delete.beyond")}</p>
          {asks.readings.length > 0 && <p>{t("audit.delete.ollama")}</p>}
          {asks.repository !== null && (
            <p className="wrong">
              {t("audit.delete.repository")} <PersonText>{shown(asks.repository)}</PersonText>
            </p>
          )}
        </>
      )}
    </Question>
  );
}

function AllOfIt({ list: { folder, files, bytes } }: { list: Deletion }) {
  const { t } = useTranslation();
  const size = useSize();
  const says = t("audit.delete.files", { count: files.length, size: size(bytes) });
  return (
    <>
      <p>{says}</p>
      <ul
        className="going"
        aria-label={says}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: with no focus the keyboard cannot scroll it
        tabIndex={0}
      >
        {files.map((one) => (
          <li key={one.path}>
            <PersonText>{shownIn(folder, one.path)}</PersonText>{" "}
            {one.link ? t("audit.delete.link") : t("audit.delete.size", { size: size(one.size) })}
          </li>
        ))}
      </ul>
    </>
  );
}

const UNITS = ["byte", "kilobyte", "megabyte", "gigabyte"] as const;

/** A size in the person's language, as Windows would round it. */
export function sizeIn(language: string, bytes: number): string {
  const at = Math.min(Math.floor(Math.log10(Math.max(bytes, 1)) / 3), UNITS.length - 1);
  const how = { style: "unit", unit: UNITS[at], unitDisplay: at === 0 ? "long" : "short" } as const;
  const few = { maximumFractionDigits: at > 1 ? 1 : 0 };
  return new Intl.NumberFormat(language, { ...how, ...few }).format(bytes / 1000 ** at);
}

function useSize() {
  const { i18n } = useTranslation();
  return (bytes: number) => sizeIn(i18n.language, bytes);
}
