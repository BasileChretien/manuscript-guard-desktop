// One point of a reviewer: the comment, the answer, what the answer says was changed, and what the
// checks found of each.

import { type ReactNode, useEffect, useId, useRef } from "react";
import { useTranslation } from "react-i18next";
import { PersonText } from "../quoted.tsx";
import { AuthorsWord } from "./AuthorsWord.tsx";
import { Found, type Given } from "./Found.tsx";
import type { Claim, Listed, Point, State } from "./told.ts";
import { Beside, Words } from "./Words.tsx";
import { TakeOutClaim, WriteWords, type Writing } from "./WritePoint.tsx";

export function OnePoint({
  at,
  copy,
  focused,
  inText,
  writing,
  children,
  ...given
}: {
  at: Listed;
  /** The folder of the copy that words an answer calls new are compared with. */
  copy: string | null;
  focused: boolean;
  /** Leads to words that the answer says the text has, where the text is beside this. */
  inText?: (words: string) => ReactNode;
  /** What it takes to write in it, where the person can. Beside the text only what it claims is changed, and
   * its words are read. */
  writing?: Writing;
  children?: ReactNode;
} & Given) {
  const { t } = useTranslation();
  const id = useId();
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focused) title.current?.focus();
  }, [focused]);
  const { reviewer, point } = at;
  const { state, comment, where, answer, why, claims, findings } = point;
  const isClear = [point, ...claims].every((one) => one.findings.length === 0);
  const about = where !== null && (
    <p>
      {t("respond.where")} <PersonText>{where}</PersonText>
    </p>
  );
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
      {writing && !inText ? (
        <WriteWords {...{ writing, at }}>{about}</WriteWords>
      ) : (
        <ReadWords point={point}>{about}</ReadWords>
      )}
      {claims.length > 0 && (
        <>
          <h4>{t("respond.claims")}</h4>
          {/* The engine looks at none before, and nothing found of one would read as nothing wrong. */}
          {state === "unanswered" && <p>{t("respond.unchecked")}</p>}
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
                {writing && one.unsure && (
                  <AuthorsWord
                    key={one.unsure.finding}
                    asking={writing.asking}
                    words={one.quote ?? ""}
                    unsure={one.unsure}
                  />
                )}
                {writing && <TakeOutClaim {...{ writing, at }} place={place + 1} />}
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

/** The comment and the answer as they are in the file. */
function ReadWords({ point, children }: { point: Point; children: ReactNode }) {
  const { t } = useTranslation();
  const { comment, answer, why } = point;
  return (
    <>
      <h4>{t("respond.comment")}</h4>
      <Words>{comment}</Words>
      {children}
      <h4>{t("respond.answer")}</h4>
      {answer.trim() === "" ? <p>{t("respond.no_answer")}</p> : <Words>{answer}</Words>}
      {why.trim() !== "" && (
        <>
          <h4>{t("respond.why")}</h4>
          <Words>{why}</Words>
        </>
      )}
    </>
  );
}

function OneClaim({ claim: { kind, name, quote, section, note, unsure } }: { claim: Claim }) {
  const { t } = useTranslation();
  /** The words that its own are to be read beside. */
  const nearest = quote !== null && unsure && !unsure.signed ? unsure.nearest : null;
  return (
    <>
      {quote !== null && nearest !== null ? (
        <Beside label={t(`respond.kinds.${kind}`)} words={quote} nearest={nearest} />
      ) : (
        <>
          <p>
            {t(`respond.kinds.${kind}`)} {name !== null && <PersonText>{name}</PersonText>}
          </p>
          {quote !== null && <Words>{quote}</Words>}
        </>
      )}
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
      {unsure?.signed && (
        <p>
          {t("respond.signed")}{" "}
          <PersonText>{`${unsure.signed.by}, ${unsure.signed.on}`}</PersonText>
        </p>
      )}
    </>
  );
}
