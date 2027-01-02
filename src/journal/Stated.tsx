// The rules that the paper is held to, in the engine's order. One that is confirmed stays where it is, so
// that the person goes down the list.

import { useTranslation } from "react-i18next";
import { EngineText } from "../quoted.tsx";
import type { Acting } from "./Forms.tsx";
import { OneRule } from "./OneRule.tsx";
import { isRule } from "./rules.ts";
import type { Journal, Rule } from "./told.ts";
import { Value } from "./Value.tsx";
import { Where } from "./Where.tsx";

export function Stated({ told: { rules }, ...acting }: Acting & { told: Journal }) {
  const { t } = useTranslation();
  const stated = rules.filter(({ state, value }) => state !== null && value !== null);
  return (
    <section>
      <h2>{t("journal.stated.title")}</h2>
      <p>{t(stated.length > 0 ? "journal.stated.says" : "journal.stated.none")}</p>
      <ul className="rules">
        {stated.map((one) =>
          isRule(one.rule) ? (
            <OneRule key={one.rule} {...acting} rule={one} of={one.rule} />
          ) : (
            <Unnamed key={one.rule} rule={one} />
          ),
        )}
      </ul>
    </section>
  );
}

/** A rule of an engine that is newer than the app. It is shown, and the engine's own tool confirms it. */
export function Unnamed({ rule }: { rule: Rule }) {
  const { t } = useTranslation();
  return (
    <li className="one-rule">
      <h3>
        <EngineText>{rule.rule}</EngineText>{" "}
        {rule.state && <span className="chip">{t(`journal.state.${rule.state}`)}</span>}
      </h3>
      <Value value={rule.value} />
      {rule.quote !== null && <Where {...rule} />}
    </li>
  );
}
