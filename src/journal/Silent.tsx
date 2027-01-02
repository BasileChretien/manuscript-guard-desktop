// What the project has no rule of, by part. Nobody looked for it yet, or somebody did and the pages have
// none. Of the boxes, the graphical abstract and the figures' files, that is said of all at once, where the
// project has no rule of them.

import { useTranslation } from "react-i18next";
import { type Acting, SayNone } from "./Forms.tsx";
import { draftOf } from "./journal.ts";
import { Said, Went } from "./OneRule.tsx";
import { Press } from "./Press.tsx";
import { type Block, PARTS, type Part, partOf } from "./rules.ts";
import { Rules } from "./Stated.tsx";
import type { Journal, Rule } from "./told.ts";

export function Silent({ told, ...acting }: Acting & { told: Journal }) {
  const { t } = useTranslation();
  const { rules } = told;
  const asked = rules.filter(({ state }) => state !== null);
  if (asked.every(({ value, state }) => value !== null || state === "proposed")) return null;
  return (
    <section>
      <h2>{t("journal.silent.title")}</h2>
      <p>{t("journal.silent.says")}</p>
      {PARTS.map((part) => (
        <OnePart
          key={part}
          {...{ ...acting, told, part }}
          all={asked.filter(({ rule }) => partOf(rule) === part)}
        />
      ))}
    </section>
  );
}

interface InPart extends Acting {
  told: Journal;
  /** The rules of the part, those that the project has among them. */
  all: readonly Rule[];
}

function OnePart({ part, all, ...acting }: InPart & { part: Part }) {
  const { t } = useTranslation();
  const silent = all.filter(({ value, state }) => value === null && state !== "proposed");
  if (silent.length === 0) return null;
  const left = silent.filter(({ state }) => state !== "none").length;
  return (
    <details className="part">
      <summary>
        {t(`journal.parts.${part}`)}{" "}
        <span className="chip">{t("journal.silent.left", { count: left })}</span>
      </summary>
      {part !== "text" && <OfAll {...acting} part={part} all={all} />}
      <Rules {...acting} all={silent} />
    </details>
  );
}

/** That the pages have none of a whole part. */
function OfAll({ part, all, told: _, ...acting }: InPart & { part: Block }) {
  const { t } = useTranslation();
  const { rules, state, say, isHeld } = acting;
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
            <Press {...{ isHeld, called }} press={() => say(part, "open", false)}>
              {t("journal.out.again")}
            </Press>
          ) : (
            isSilent && (
              <Press {...{ isHeld, called }} press={() => rules.fill(part, { act: "none" })}>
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
