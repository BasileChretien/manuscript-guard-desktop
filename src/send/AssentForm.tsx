// Where a person says who they are and gives their word. The press is their yes: what they press says what
// it is, and nothing is filled in for them.

import { type ReactNode, useEffect, useRef, useState } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { TextInput } from "../commands/FieldInput.tsx";
import { Not } from "../panel/NotRun.tsx";
import { Pick } from "../pick.tsx";
import { PersonText } from "../quoted.tsx";
import type { Author } from "./assented.ts";
import { type AssentState, type AssentsOf, askedOf, draftOf } from "./assents.ts";

interface Given {
  /** What is given, by what it goes by (`Asked`). */
  of: string;
  /** What the form is called. */
  called: string;
  assents: AssentsOf;
  state: AssentState;
  /** Those who may give it and have not. */
  who: readonly Pick<Author, "name" | "as">[];
  /** What the press says. */
  button: string;
}

type Named = { name: string; as: string };

export function AssentForm({ of, called, assents, state, who, button }: Given) {
  const { t } = useTranslation();
  const form = useRef<HTMLFormElement>(null);
  const [tries, setTries] = useState(0);
  const { as, note, hasChanged } = draftOf(state, of);
  const { doing } = state;
  const named = who.filter((one): one is Named => one.as !== null);
  const isChosen = named.some((one) => one.as === as);
  useEffect(() => {
    if (tries > 0) form.current?.querySelector<HTMLElement>("[data-invalid] button")?.focus();
  }, [tries]);
  if (named.length === 0) return null;
  const give = () => {
    if (doing !== null) return;
    const asked = isChosen ? askedOf(state, of) : null;
    if (!asked) {
      setTries(tries + 1);
      return;
    }
    setTries(0);
    void assents.give(asked);
  };
  return (
    // Enter in a field gives nothing: only the button says what it is that they give.
    <form ref={form} onSubmit={(event) => event.preventDefault()} noValidate aria-label={called}>
      {hasChanged && <p className="note">{t("send.assent.has_changed")}</p>}
      <Pick
        label={t("send.assent.who")}
        help={t("send.assent.who_help")}
        value={isChosen ? as : null}
        pick={(chosen) => assents.fill(of, { as: chosen, note })}
        wrong={tries > 0 && !isChosen ? t("wrong.missing") : null}
        options={named.map((one) => ({ id: one.as, ...calledIn(one, named) }))}
      />
      <TextInput
        label={t("send.assent.note")}
        help={t("send.assent.note_help")}
        value={note}
        change={(typed) => assents.fill(of, { as, note: typed })}
        wrong={null}
      />
      <div className="buttons">
        <Button className="main-button" aria-disabled={doing !== null} onPress={give}>
          {button}
        </Button>
      </div>
    </form>
  );
}

/** That the last one was not written, and why. It is apart from the form, which can be gone by then. */
export function NotGiven({ of, last }: { of: string } & Pick<AssentState, "last">) {
  const { t } = useTranslation();
  if (last?.kind !== "refused" || last.of !== of) return null;
  return <Not title={t(`send.assent.refused.${last.why}`)} done={last} />;
}

/** A name, with what tells the person from another of that name. */
function calledIn({ name, as }: Named, all: readonly Named[]): { text: string; shown: ReactNode } {
  const isOne = all.filter((one) => one.name === name).length === 1;
  const text = isOne ? name : `${name} (${as})`;
  return { text, shown: <PersonText>{text}</PersonText> };
}
