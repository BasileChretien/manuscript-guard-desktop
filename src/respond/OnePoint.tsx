// One point of a reviewer: the comment, the answer, what the answer says was changed, and what the
// checks found of each.

import { type ReactNode, useEffect, useId, useRef } from "react";
import { useTranslation } from "react-i18next";
import { PersonText } from "../quoted.tsx";
import { Found, type Given } from "./Found.tsx";
import type { Claim, Listed, State } from "./told.ts";

export function OnePoint({
  at: { reviewer, point },
  copy,
  focused,
  inText,
  children,
  ...given
}: {
  at: Listed;
  /** The folder of the copy that words an answer calls new are compared with. */
  copy: string | null;
  focused: boolean;
  /** Leads to words that the answer says the text has, where the text is beside this. */
  inText?: (words: string) => ReactNode;
  children?: ReactNode;
} & Given) {
  const { t } = useTranslation();
  const id = useId();
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focused) title.current?.focus();
  }, [focused]);
  const { state, comment, where, answer, why, claims, findings } = point;
  const isClear = [point, ...claims].every((one) => one.findings.length === 0);
  return (
    <section className="point" aria-labelledby={id}>
      <h3 id={id} ref={title} tabIndex={-1}>
        {t("respond.point", { point: point.id, reviewer })}
      </h3>
      {/* Beside the text it changes with what the person does there, and is heard. */}
      <p role={inText ? "status" : undefined}>
        <StateOf state={state} />
      </p>
      {state === "refused" && <p>{t("respond.refused")}</p>}
      {state === "answered" && isClear && <p>{t("respond.clear")}</p>}
      <h4>{t("respond.comment")}</h4>
      <Words>{comment}</Words>
      {where !== null && (
        <p>
          {t("respond.where")} <PersonText>{where}</PersonText>
        </p>
      )}
      <h4>{t("respond.answer")}</h4>
      {answer.trim() === "" ? <p>{t("respond.no_answer")}</p> : <Words>{answer}</Words>}
      {why.trim() !== "" && (
        <>
          <h4>{t("respond.why")}</h4>
          <Words>{why}</Words>
        </>
      )}
      {claims.length > 0 && (
        <>
          <h4>{t("respond.claims")}</h4>
          {copy !== null && claims.some(({ kind }) => kind === "text") && (
            <p>
              {t("respond.kept")} <PersonText>{copy}</PersonText>
            </p>
          )}
          <ul className="claims">
            {claims.map((one, place) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: a note can say one thing twice
              <li key={place}>
                <OneClaim claim={one} />
                {one.quote !== null && inText?.(one.quote)}
                <Found
                  findings={one.findings}
                  label={t("respond.found_claim")}
                  beside={[one.quote, answer]}
                  {...given}
                />
              </li>
            ))}
          </ul>
        </>
      )}
      {findings.length > 0 && (
        <>
          <h4>{t("respond.found")}</h4>
          <Found
            findings={findings}
            label={t("respond.found")}
            beside={[comment, answer, why]}
            {...given}
          />
        </>
      )}
      {children}
    </section>
  );
}

export function StateOf({ state }: { state: State }) {
  const { t } = useTranslation();
  return (
    <span className="chip" data-state={state}>
      {t(`respond.states.${state}`)}
    </span>
  );
}

/** What a person wrote, in the paragraphs they wrote it in. */
export function Words({ children }: { children: string }) {
  return (
    <blockquote className="words">
      <PersonText>{children}</PersonText>
    </blockquote>
  );
}

function OneClaim({ claim: { kind, name, quote, section, note } }: { claim: Claim }) {
  const { t } = useTranslation();
  return (
    <>
      <p>
        {t(`respond.kinds.${kind}`)} {name !== null && <PersonText>{name}</PersonText>}
      </p>
      {quote !== null && <Words>{quote}</Words>}
      {section !== null && (
        <p>
          {t("respond.section")} <PersonText>{section}</PersonText>
        </p>
      )}
      {note !== null && (
        <p>
          {t("respond.note")} <PersonText>{note}</PersonText>
        </p>
      )}
    </>
  );
}
