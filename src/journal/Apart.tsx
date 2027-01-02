// What is in the file of a journal's rules and is nobody's to confirm here: what no check reads, and what
// the engine asks nobody about.

import { useTranslation } from "react-i18next";
import { EngineText, ModelText } from "../quoted.tsx";
import type { Acting } from "./Forms.tsx";
import { BY_HAND } from "./journal.ts";
import { Went } from "./OneRule.tsx";
import { Proposals } from "./Proposals.tsx";
import type { Journal } from "./told.ts";
import { Value } from "./Value.tsx";
import { Where } from "./Where.tsx";

export function ByHand({ told, ...acting }: Acting & { told: Journal }) {
  const { t } = useTranslation();
  const { byHand, proposedByHand } = told;
  if (byHand.length === 0 && proposedByHand.length === 0) return null;
  const title = t("journal.by_hand.title");
  return (
    <section data-of={BY_HAND}>
      <h2 className="rule-title" tabIndex={-1}>
        {title}
      </h2>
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
      {proposedByHand.length > 0 && <p>{t("journal.by_hand.proposed")}</p>}
      <Proposals
        {...{ ...acting, told }}
        of={BY_HAND}
        called={title}
        proposals={proposedByHand}
        shown={({ value }) => (
          <p>
            <ModelText>{String(value)}</ModelText>
          </p>
        )}
        says={t("journal.by_hand.take")}
      />
      <Went state={acting.state} of={BY_HAND} />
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
