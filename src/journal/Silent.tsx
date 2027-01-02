// What the project has no rule of, by part. Nobody looked for it yet, or somebody did and the pages have
// none. Of the boxes, the graphical abstract and the figures' files, that is said of all at once, where the
// project has no rule of them.

import { useTranslation } from "react-i18next";
import { type Acting, SayNone } from "./Forms.tsx";
import { draftOf } from "./journal.ts";
import { OneRule, Press, Said, Went } from "./OneRule.tsx";
import { type Block, isRule, PARTS, type Part, partOf } from "./rules.ts";
import { Unnamed } from "./Stated.tsx";
import type { Journal, Rule } from "./told.ts";

export function Silent({ told: { rules }, ...acting }: Acting & { told: Journal }) {
  const { t } = useTranslation();
  const asked = rules.filter(({ state }) => state !== null);
  if (asked.every(({ value }) => value !== null)) return null;
  return (
    <section>
      <h2>{t("journal.silent.title")}</h2>
      <p>{t("journal.silent.says")}</p>
      {PARTS.map((part) => (
        <OnePart
          key={part}
          {...acting}
          part={part}
          all={asked.filter(({ rule }) => partOf(rule) === part)}
        />
      ))}
    </section>
  );
}

function OnePart({ part, all, ...acting }: Acting & { part: Part; all: readonly Rule[] }) {
  const { t } = useTranslation();
  const silent = all.filter(({ value }) => value === null);
  if (silent.length === 0) return null;
  const left = silent.filter(({ state }) => state !== "none").length;
  return (
    <details className="part">
      <summary>
        {t(`journal.parts.${part}`)}{" "}
        <span className="chip">{t("journal.silent.left", { count: left })}</span>
      </summary>
      {part !== "text" && <OfAll {...acting} part={part} all={all} />}
      <ul className="rules">
        {silent.map((one) =>
          isRule(one.rule) ? (
            <OneRule key={one.rule} {...acting} rule={one} of={one.rule} />
          ) : (
            <Unnamed key={one.rule} rule={one} />
          ),
        )}
      </ul>
    </details>
  );
}

/** That the pages have none of a whole part. */
function OfAll({ part, all, ...acting }: Acting & { part: Block; all: readonly Rule[] }) {
  const { t } = useTranslation();
  const { rules, state, say } = acting;
  const called = t(`journal.parts.${part}`);
  const word = all.find(({ person }) => person?.of === part)?.person ?? null;
  const draft = draftOf(state, part);
  const isSilent = all.every(({ value }) => value === null);
  return (
    <div data-of={part} className="of-all">
      {word && <Said word={word} />}
      {draft ? (
        <SayNone {...acting} called={called} draft={draft} of={part} isStated={false} />
      ) : (
        <div className="buttons">
          {word ? (
            <Press {...{ state, called }} press={() => say(part, "open", false)}>
              {t("journal.out.again")}
            </Press>
          ) : (
            isSilent && (
              <Press {...{ state, called }} press={() => rules.fill(part, { act: "none" })}>
                {t("journal.none.open_block")}
              </Press>
            )
          )}
        </div>
      )}
      <Went state={state} of={part} />
    </div>
  );
}
