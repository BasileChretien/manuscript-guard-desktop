// What is in the file of a journal's rules and is nobody's to confirm here: what no check reads, and what
// the engine asks nobody about.

import { useTranslation } from "react-i18next";
import { EngineText } from "../quoted.tsx";
import type { Journal } from "./told.ts";
import { Value } from "./Value.tsx";
import { Where } from "./Where.tsx";

export function ByHand({ told: { byHand, proposedByHand } }: { told: Journal }) {
  const { t } = useTranslation();
  if (byHand.length === 0 && proposedByHand === 0) return null;
  return (
    <section>
      <h2>{t("journal.by_hand.title")}</h2>
      <p>{t("journal.by_hand.says")}</p>
      <ul className="rules">
        {byHand.map((one) => (
          <li key={one.rule} className="one-rule">
            <h3>
              <EngineText>{one.rule}</EngineText>
            </h3>
            <Where {...one} />
          </li>
        ))}
      </ul>
      {proposedByHand > 0 && <p className="note">{t("journal.by_hand.proposed")}</p>}
    </section>
  );
}

export function Others({ told: { rules } }: { told: Journal }) {
  const { t } = useTranslation();
  const others = rules.filter(({ state }) => state === null);
  if (others.length === 0) return null;
  return (
    <details>
      <summary>{t("journal.others.title")}</summary>
      <p>{t("journal.others.says")}</p>
      <ul className="rules">
        {others.map((one) => (
          <li key={one.rule} className="one-rule">
            <h3>
              <EngineText>{one.rule}</EngineText>
            </h3>
            <Value value={one.value} />
            {one.quote !== null && <Where {...one} />}
          </li>
        ))}
      </ul>
    </details>
  );
}
