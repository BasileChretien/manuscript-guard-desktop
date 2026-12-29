// What no record shows: what an author declares of it, and the form to declare it or to change that.

import { type FormEvent, useEffect, useRef, useState } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import type { Command } from "../engine/capabilities.ts";
import { Not } from "../panel/NotRun.tsx";
import { PersonText } from "../quoted.tsx";
import { AskToDeclare } from "./AskToDeclare.tsx";
import type { Last, UseOfAi, UseState } from "./ai-use.ts";
import { type Asked, askedOf, begun, type Draft, missingOf } from "./declaring.ts";
import { Form } from "./Form.tsx";
import type { AiUse, Declaration } from "./told.ts";
import { Uses } from "./Uses.tsx";

interface Given {
  /** The engine's `declare`. */
  command: Command;
  use: UseOfAi;
  state: UseState;
  told: AiUse;
}

export function Declared({ command, use, state, told }: Given) {
  const { t } = useTranslation();
  const { draft, last, doing } = state;
  const { declaration, unread, authors } = told;
  const title = useRef<HTMLHeadingElement>(null);
  const isNothing = declaration === null && unread.length === 0;
  // Where nothing is declared the questions are there from the start.
  const filled = draft ?? (declaration === null ? begun(told) : null);
  const isOpen = filled !== null;
  useEffect(() => {
    // What was pressed can have gone with the form, or have opened it.
    if (document.activeElement === document.body && (isOpen || last)) title.current?.focus();
  }, [isOpen, last]);
  return (
    <section aria-labelledby="no-record">
      <h2 id="no-record" ref={title} tabIndex={-1}>
        {t("ai_use.declared.title")}
      </h2>
      <p>{t("ai_use.declared.says")}</p>
      {isNothing && <p>{t("ai_use.declared.nobody")}</p>}
      {declaration && <Now declaration={declaration} told={told} />}
      {unread.length > 0 && <Unread unread={unread} />}
      {authors.length === 0 && <p className="note">{t("ai_use.declared.no_authors")}</p>}
      {authors.length > 0 && filled && (
        <Declare
          {...{ command, use, told, draft: filled }}
          isHeld={doing !== null}
          refused={last?.kind === "refused" ? <Refused last={last} /> : null}
          keep={declaration ? () => use.keep() : null}
        />
      )}
      {authors.length > 0 && !filled && (
        <div className="buttons">
          <Button className="quiet-button" onPress={() => use.fill(begun(told))}>
            {t("ai_use.declared.change")}
          </Button>
        </div>
      )}
    </section>
  );
}

function Now({ declaration, told }: { declaration: Declaration; told: AiUse }) {
  const { t } = useTranslation();
  const { declared_by: by, declared_on: on, reviewed, uses } = declaration;
  return (
    <div className="declared">
      <p>
        {by === null ? (
          t("ai_use.declared.by_nobody")
        ) : (
          <>
            {t("ai_use.declared.by")} <PersonText>{by}</PersonText>
          </>
        )}
        {on !== null && (
          <span className="said">
            {t("ai_use.records.on")} <PersonText>{on}</PersonText>
          </span>
        )}
      </p>
      <Uses uses={uses} purposes={told.purposes} />
      {reviewed && <p>{t("ai_use.reviewed.is")}</p>}
    </div>
  );
}

/** Never beside words that nobody declared anything: somebody wrote these. */
function Unread({ unread }: { unread: readonly string[] }) {
  const { t } = useTranslation();
  return (
    <div className="note unread">
      <p>{t("ai_use.declared.unread")}</p>
      <ul>
        {unread.map((one) => (
          <li key={one}>
            <PersonText>{one}</PersonText>
          </li>
        ))}
      </ul>
      <p>{t("ai_use.declared.unread_what")}</p>
    </div>
  );
}

function Refused({ last }: { last: Extract<Last, { kind: "refused" }> }) {
  const { t } = useTranslation();
  return <Not title={t(`ai_use.refused.${last.why}`)} done={last} />;
}

interface DeclareGiven {
  command: Command;
  use: UseOfAi;
  told: AiUse;
  draft: Draft;
  isHeld: boolean;
  /** Why the last one was not written. */
  refused: React.ReactNode;
  /** Leaves what is declared as it is, where something is. */
  keep: (() => void) | null;
}

function Declare({ command, use, told, draft, isHeld, refused, keep }: DeclareGiven) {
  const { t } = useTranslation();
  const [tries, setTries] = useState(0);
  const [asking, setAsking] = useState<Asked | null>(null);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (tries === 0) return;
    form.current
      ?.querySelector<HTMLElement>("[data-invalid] :is(input, textarea, button)")
      ?.focus();
  }, [tries]);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (isHeld) return;
    const asked = askedOf(draft, told);
    if (asked) setAsking(asked);
    else setTries(tries + 1);
  };
  return (
    <form ref={form} onSubmit={submit} noValidate aria-labelledby="no-record">
      <Form
        draft={draft}
        fill={(now) => use.fill(now)}
        told={told}
        missing={tries > 0 ? missingOf(draft, told) : null}
      />
      {refused}
      <div className="buttons">
        <Button className="main-button" type="submit" aria-disabled={isHeld}>
          {t("ai_use.declare")}
        </Button>
        {keep && (
          <Button className="quiet-button" onPress={keep} aria-disabled={isHeld}>
            {t("ai_use.declared.keep")}
          </Button>
        )}
      </div>
      <AskToDeclare
        command={command}
        asked={asking}
        purposes={told.purposes}
        answer={(yes) => {
          setAsking(null);
          if (yes && asking) {
            setTries(0);
            void use.declare(asking);
          }
        }}
      />
    </form>
  );
}
