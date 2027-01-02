// What a rule says, whole: a person's yes is to all of it.

import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { EngineText, OutsideText } from "../quoted.tsx";
import { headingOf, typedFlag } from "./rules.ts";
import type { Rule } from "./told.ts";

/** What the app has a word for, of a rule that has several parts. */
const PARTS = [
  ...([
    "heading",
    "required",
    "items_min",
    "items_max",
    "item_max_chars",
    "item_max_words",
  ] as const),
  ...(["max_words", "headings", "file", "halftone", "combination", "line_art"] as const),
  ...(["style_name", "numbered"] as const),
];

export function Value({ value }: Pick<Rule, "value">): ReactNode {
  const { t } = useTranslation();
  if (value === null) return null;
  if (typeof value !== "object" || Array.isArray(value)) {
    return (
      <p className="rule-value">
        <Plain name="value" value={value} />
      </p>
    );
  }
  const parts = Object.entries(value);
  const pattern = parts.find(([name]) => name === "pattern")?.[1];
  const why = parts.find(([name]) => name === "why")?.[1];
  if (pattern !== undefined) {
    return (
      <>
        {why !== undefined && (
          <p>
            <EngineText>{String(why)}</EngineText>
          </p>
        )}
        <details>
          <summary>{t("journal.looked_for")}</summary>
          <p>
            <EngineText>{String(pattern)}</EngineText>
          </p>
        </details>
      </>
    );
  }
  return (
    <dl>
      {parts
        .filter(([name]) => name !== "id")
        .map(([name, one]) => (
          <div key={name}>
            <dt>
              <PartName name={name} />
            </dt>
            <dd>
              <Plain name={name} value={name === "heading" ? headingOf(String(one)) : one} />
            </dd>
          </div>
        ))}
    </dl>
  );
}

/** What a part of a rule is called: in the app's words, or by the engine's name for it. */
export function PartName({ name }: { name: string }) {
  const { t } = useTranslation();
  const known = PARTS.find((each) => each === name);
  return known ? t(`journal.field.${known}`) : <EngineText>{name}</EngineText>;
}

function Plain({ name, value }: { name: string; value: unknown }) {
  const { t } = useTranslation();
  if (typeof value === "boolean") return t(`journal.${typedFlag(name, value)}`);
  if (Array.isArray(value)) return <OutsideText>{value.map(String).join(", ")}</OutsideText>;
  if (typeof value === "object") return <EngineText>{JSON.stringify(value)}</EngineText>;
  return <OutsideText>{String(value)}</OutsideText>;
}
