// An author's word that the words of a change are new, where the engine cannot tell for sure. The engine
// keeps it with the other sign-offs of the project, and it counts for these words and this file alone.

import { type FormEvent, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { askedOf } from "../commands/effects.ts";
import type { Command } from "../engine/capabilities.ts";
import { Pick } from "../pick.tsx";
import { Question } from "../question.tsx";
import { EngineText, OutsideText, PersonText } from "../quoted.tsx";
import { type Asking, How, useWork } from "./asking.tsx";
import { type Act, valuesOf } from "./sent.ts";
import type { Unsure } from "./told.ts";
import { Beside, Words } from "./Words.tsx";

interface Given {
  asking: Asking;
  unsure: Unsure;
}

export function AuthorsWord({ asking, unsure }: Given) {
  const { t } = useTranslation();
  const { sign } = asking;
  const { filled, signed } = unsure;
  // An engine that has no such command asks for no word either.
  if (!sign) return null;
  // Nobody is asked to vouch for words that they are not shown.
  if (filled === null) return signed ? null : <p>{t("respond.word.in_part")}</p>;
  return <TheWord asking={{ ...asking, command: sign }} {...{ unsure }} words={filled} />;
}

function TheWord({
  asking,
  words,
  unsure: { finding, nearest, signed },
}: Given & { words: string }) {
  const { t } = useTranslation();
  const { command, sent, root, use } = asking;
  const [isAsked, setAsked] = useState(false);
  const [by, setBy] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  /** The author the person is asked about. */
  const [asks, setAsks] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const { isAtWork, run } = useWork(
    asking,
    (act) => act.kind === "word" && act.finding === finding,
  );
  useEffect(() => {
    if (tries > 0) form.current?.querySelector<HTMLElement>("button")?.focus();
  }, [tries]);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (isAtWork) return;
    if (by === null) setTries(tries + 1);
    else setAsks(by);
  };
  const answer = (isYes: boolean) => {
    setAsks(null);
    if (isYes && asks !== null) void sent.start(command, root, wordOf(finding, asks));
  };
  const isOpen = isAsked && !signed;
  return (
    <>
      {!signed && (
        <Button
          className="quiet-button"
          aria-expanded={isAsked}
          onPress={() => {
            if (!isAsked) void use.look();
            setAsked(!isAsked);
          }}
        >
          {t("respond.word.button")}
        </Button>
      )}
      {isOpen && (
        <form ref={form} className="give" onSubmit={submit} noValidate>
          <p>{t("respond.word.says")}</p>
          <ByWhom use={use} by={by} pick={setBy} isMissing={tries > 0 && by === null} />
          <Button className="main-button" type="submit" aria-disabled={isAtWork}>
            {t("respond.word.run")}
          </Button>
        </form>
      )}
      <AskForWord {...{ command, asks, words, finding, nearest, answer }} />
      <How
        asking={asking}
        label={t("respond.word.how")}
        isAsking={isOpen}
        run={run}
        done={t("respond.word.done", { name: sent.act?.kind === "word" ? sent.act.by : "" })}
        not={t("respond.word.not")}
        unsure={t("respond.word.unsure")}
        isBrief
      />
    </>
  );
}

const wordOf = (finding: string, by: string): Act => ({ kind: "word", finding, by });

/** The question before it is said in an author's name, with all that they say. */
function AskForWord({
  command,
  asks,
  words,
  finding,
  nearest,
  answer,
}: {
  command: Command;
  asks: string | null;
  words: string;
  answer: (isYes: boolean) => void;
} & Pick<Unsure, "finding" | "nearest">) {
  const { t } = useTranslation();
  const values = asks === null ? null : valuesOf(wordOf(finding, asks));
  const effects = (values && askedOf(command, values)?.effects) ?? [];
  return (
    <Question
      title={t("respond.word.title", { name: asks ?? "" })}
      open={asks !== null}
      answer={answer}
      yes={t("respond.word.yes")}
      no={t("ask.no")}
    >
      <p>
        {t("respond.word.you")} <EngineText>{effects.map((one) => one.says).join(" ")}</EngineText>
      </p>
      {nearest === null ? (
        <>
          <p>{t("respond.word.new")}</p>
          <Words>{words}</Words>
        </>
      ) : (
        <Beside label={t("respond.word.new")} words={words} nearest={nearest} />
      )}
      <p>{t("respond.word.until")}</p>
    </Question>
  );
}

/** The authors, as the engine names them, of whom one says so. */
function ByWhom({
  use,
  by,
  pick,
  isMissing,
}: {
  use: Asking["use"];
  by: string | null;
  pick: (name: string) => void;
  isMissing: boolean;
}) {
  const { t } = useTranslation();
  const { told, failed, doing, waitsFor } = useSyncExternalStore(use.subscribe, () => use.state);
  if (!told && failed && !doing) {
    return (
      <p className="wrong">
        {t("respond.word.failed")} <OutsideText>{failed.said}</OutsideText>
      </p>
    );
  }
  if (!told) {
    const isWaiting = waitsFor !== null;
    return <p>{t(isWaiting ? "respond.word.waits" : "respond.word.reading")}</p>;
  }
  if (told.authors.length === 0) return <p className="note">{t("respond.word.no_authors")}</p>;
  return (
    <Pick
      label={t("respond.word.by")}
      help={t("respond.word.by_help")}
      value={by}
      pick={pick}
      wrong={isMissing ? t("wrong.missing") : null}
      options={[...new Set(told.authors)].map((name) => ({
        id: name,
        text: name,
        shown: <PersonText>{name}</PersonText>,
      }))}
    />
  );
}
