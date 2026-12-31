// What needs a person's signature, in the engine's words, who may give it, and where one gives theirs. The
// engine refuses anybody else.

import { useId } from "react";
import { useTranslation } from "react-i18next";
import { Not } from "../panel/NotRun.tsx";
import { EngineText, PersonText } from "../quoted.tsx";
import { AssentForm, NotGiven } from "./AssentForm.tsx";
import type { Signing, SignOff } from "./assented.ts";
import { APPROVAL, type AssentState, type AssentsOf } from "./assents.ts";

interface Given {
  assents: AssentsOf;
  state: AssentState;
}

export function SignOffs({ assents, state }: Given) {
  const { t } = useTranslation();
  const id = useId();
  const { told, failed } = state.signOffs;
  const { last } = state;
  // What needed a signature can need none by the time that it is given.
  const isNoMore = last?.of !== APPROVAL && !told?.sign_offs.some(({ id }) => id === last?.of);
  const title = t("send.assent.sign_offs.title");
  return (
    <section aria-labelledby={id} className="assent">
      <h3 id={id}>{title}</h3>
      {failed && <Not title={t("send.assent.sign_offs.failed")} done={failed} />}
      {failed && told && <p className="note">{t("project.old")}</p>}
      {told?.sign_offs.length === 0 && <p>{t("send.assent.none_to_sign")}</p>}
      {told && told.sign_offs.length > 0 && (
        <ul aria-label={title} className="assent-list">
          {told.sign_offs.map((one, at) => (
            <OneSignOff key={one.id} one={one} number={at + 1} {...{ assents, state }} />
          ))}
        </ul>
      )}
      {last && isNoMore && <NotGiven of={last.of} last={last} />}
      {told && <LeftOut named={told.named_only} />}
    </section>
  );
}

function OneSignOff({ one, number, assents, state }: Given & { one: SignOff; number: number }) {
  const { t } = useTranslation();
  const { id, state: stands, signed, quotes, findings, who, nobody, role_says: role } = one;
  const isOpen = stands !== "signed" && nobody === null;
  const what = findings.map(({ message }) => message).join(" ");
  return (
    <li className="assent-item">
      <p>
        <span className="chip" data-stands={stands}>
          {t(`send.assent.sign_offs.is.${stands}`)}
        </span>{" "}
        <EngineText>{what === "" ? id : what}</EngineText>
      </p>
      <Quotes quotes={quotes} />
      {(stands === "earlier" || stands === "another" || stands === "unread") && (
        <p>{t(`send.assent.sign_offs.${stands}`)}</p>
      )}
      {signed && <Signed by={signed} />}
      {nobody !== null && (
        <p>
          <EngineText>{nobody}</EngineText>
        </p>
      )}
      {isOpen && (
        <>
          <p>
            {t("send.assent.sign_offs.may", { role })}{" "}
            <PersonText>{who.map(({ name }) => name).join(", ")}</PersonText>
          </p>
          {who.some(({ as }) => as === null) && <p>{t("send.assent.sign_offs.unnamed")}</p>}
          <AssentForm
            {...{ assents, state, who }}
            of={id}
            called={t("send.assent.sign_offs.form", { number, what: what === "" ? id : what })}
            button={t("send.assent.sign_offs.button")}
          />
        </>
      )}
      <NotGiven of={id} last={state.last} />
    </li>
  );
}

function Signed({ by: { person, on, note } }: { by: NonNullable<SignOff["signed"]> }) {
  const { t } = useTranslation();
  return (
    <>
      <p>
        {t("send.assent.sign_offs.by")} <PersonText>{person}</PersonText>{" "}
        {t("send.assent.approvals.on")} <EngineText>{on}</EngineText>
      </p>
      {note !== null && (
        <blockquote>
          <PersonText>{note}</PersonText>
        </blockquote>
      )}
    </>
  );
}

function Quotes({ quotes }: Pick<SignOff, "quotes">) {
  const { t } = useTranslation();
  if (quotes.length === 0) return null;
  const title = t("send.assent.sign_offs.words");
  return (
    <>
      <p>{title}</p>
      <ul aria-label={title}>
        {quotes.map(({ of, quote }) => (
          <li key={`${of} ${quote}`}>
            <EngineText>{of}</EngineText>
            <blockquote>
              <EngineText>{quote}</EngineText>
            </blockquote>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Not to be left out: without it, an empty list would say that nothing is left to sign. */
function LeftOut({ named }: { named: Signing["named_only"] }) {
  const { t } = useTranslation();
  if (named.length === 0) return null;
  const says = t("send.assent.sign_offs.left_out");
  return (
    <>
      <p>{says}</p>
      <ul aria-label={says}>
        {named.map(({ starts, says: what, command }) => (
          <li key={starts}>
            <EngineText>{what}</EngineText>
            {command !== null && <> {t("send.assent.sign_offs.command", { command })}</>}
          </li>
        ))}
      </ul>
    </>
  );
}
