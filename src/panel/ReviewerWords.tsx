// The words of a reviewer, in a form: what the person calls them, what they look at, and why they are
// asked. What is typed stays until it is written or thrown away, or the app is closed.

import { type FormEvent, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { TextInput } from "../commands/FieldInput.tsx";
import { Sure } from "../respond/Sure.tsx";
import { Not } from "./NotRun.tsx";
import { roleOf } from "./told.ts";
import {
  isOther,
  type Last,
  NO_WORDS,
  type Reviewer,
  type WhoReads,
  type Words,
  wordsOf,
} from "./who.ts";

/** Why the last change was not written, where it was about this. */
export function Refused({ last, about }: { last: Last | null; about: string | null }) {
  const { t } = useTranslation();
  if (!last || last.how.kind === "written" || last.about !== about) return null;
  if (last.how.kind === "unread") {
    return (
      <p role="alert" className="wrong">
        {t("who.refused.unread")}
      </p>
    );
  }
  return <Not title={t(`who.refused.${last.how.why}`)} done={last.how} />;
}

interface Given {
  who: WhoReads;
  folder: string;
  held: boolean;
  /** The one whose words these are, or `null` for one that is to be added. */
  reviewer: Reviewer | null;
  /** What a screen reader calls the button that opens the form. */
  named: string;
}

export function ReviewerWords({ who, folder, held, reviewer, named }: Given) {
  const { t } = useTranslation();
  const about = reviewer?.id ?? null;
  const [isOpen, setOpen] = useState(false);
  const typed = useSyncExternalStore(who.subscribe, () => who.of(folder, about));
  const isForm = isOpen || typed !== null;
  const button = useRef<HTMLButtonElement>(null);
  const was = useRef(isForm);
  useEffect(() => {
    // What was pressed has gone with the form.
    if (was.current && !isForm && document.activeElement === document.body) button.current?.focus();
    was.current = isForm;
  }, [isForm]);
  const close = () => {
    who.drop(folder, about);
    setOpen(false);
  };
  if (!isForm) {
    return (
      <Button
        ref={button}
        className="quiet-button"
        aria-label={named}
        onPress={() => setOpen(true)}
      >
        {t(reviewer ? "who.change" : "who.add")}
      </Button>
    );
  }
  return (
    <Form
      {...{ who, folder, held, reviewer, close }}
      typed={typed ?? (reviewer ? wordsOf(reviewer) : NO_WORDS)}
      saved={() => setOpen(false)}
    />
  );
}

interface FormGiven extends Omit<Given, "named"> {
  typed: Words;
  close: () => void;
  saved: () => void;
}

const FIELDS = ["role", "remit", "why"] as const;

function Form({ who, folder, held, reviewer, typed, close, saved }: FormGiven) {
  const { t } = useTranslation();
  const { last } = useSyncExternalStore(who.subscribe, () => who.state);
  const [tries, setTries] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  const isEmpty = typed.remit.trim() === "";
  const about = reviewer?.id ?? null;
  useEffect(() => {
    const first = tries === 0 ? "input" : "[data-invalid] textarea";
    form.current?.querySelector<HTMLElement>(first)?.focus();
  }, [tries]);
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (held) return;
    if (isEmpty) return setTries(tries + 1);
    if (reviewer && !isOther(typed, reviewer)) return close();
    const change = reviewer
      ? ({ kind: "words", reviewer, words: typed } as const)
      : ({ kind: "add", words: typed } as const);
    if (await who.change(change)) saved();
  };
  return (
    <form
      ref={form}
      className="answer"
      onSubmit={(event) => void save(event)}
      noValidate
      aria-label={reviewer ? t("who.form", { reviewer: roleOf(reviewer) }) : t("who.add")}
    >
      {FIELDS.map((one) => (
        <TextInput
          key={one}
          label={t(`who.words.${one}`)}
          help={t(`who.words_help.${one}`)}
          value={typed[one]}
          change={(words) => who.type(folder, about, { ...typed, [one]: words })}
          wrong={one === "remit" && tries > 0 && isEmpty ? t("wrong.missing") : null}
          long={one === "remit"}
        />
      ))}
      {reviewer === null && last?.kind === "add" && <Refused last={last} about={null} />}
      <div className="buttons">
        <Button className="main-button" type="submit" aria-disabled={held}>
          {t(reviewer ? "who.save" : "who.add_do")}
        </Button>
        {isOther(typed, reviewer) ? (
          <Sure
            label={t("who.cancel")}
            says={t("who.goes")}
            yes={t("who.drop")}
            no={t("who.keep")}
            isHeld={false}
            go={close}
          />
        ) : (
          <Button className="quiet-button" onPress={close}>
            {t("who.cancel")}
          </Button>
        )}
      </div>
    </form>
  );
}
