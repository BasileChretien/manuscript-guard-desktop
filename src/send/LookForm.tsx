// What a person sees in a figure: the engine's questions, each with their own answer, what they want to
// raise, and how the figure stands. Nothing is filled in for them but the name they gave last.

import { useState, useSyncExternalStore } from "react";
import { FieldError } from "react-aria-components/FieldError";
import { Label } from "react-aria-components/Label";
import { Radio, RadioGroup } from "react-aria-components/RadioGroup";
import { useTranslation } from "react-i18next";
import { TextInput } from "../commands/FieldInput.tsx";
import { EngineText } from "../quoted.tsx";
import { Sure } from "../respond/Sure.tsx";
import { FinishLook } from "./FinishLook.tsx";
import { answerTo, type FiguresOf, hasWords, type Missing, missingOf } from "./figures.ts";
import type { Answer } from "./kept-figures.ts";
import { RaisedByPerson } from "./RaisedByPerson.tsx";
import type { Figure, Question } from "./told-figures.ts";

interface Given {
  figures: FiguresOf;
  figure: Figure;
  questions: readonly Question[];
  /** Whether the picture that they were shown is the one that the engine's digest is of. */
  isSeen: boolean;
}

export function LookForm({ figures, figure, questions, isSeen }: Given) {
  const { t } = useTranslation();
  useSyncExternalStore(figures.subscribe, () => figures.state);
  // What is missing is said once they say that they have finished.
  const [isTried, setTried] = useState(false);
  const looking = figures.lookingAt(figure);
  const missing = isTried ? missingOf(looking, questions) : null;
  const { doing } = figures.state;
  const answers = (id: string, change: Partial<Answer>) => {
    const now = { ...looking.answers, [id]: { ...answerTo(looking, id), ...change } };
    figures.type(figure, { answers: now });
  };
  return (
    <>
      <p>{t("send.figure.says")}</p>
      {looking.again && (
        <p role="alert" className="wrong">
          {t(`send.figure.again.${looking.again}`)}
        </p>
      )}
      <TextInput
        label={t("send.figure.who")}
        help={t("send.figure.who_help")}
        value={looking.who}
        change={(who) => figures.type(figure, { who })}
        wrong={missing?.who ? t("wrong.missing") : null}
      />
      <ol className="questions">
        {questions.map((question) => (
          <li key={question.id}>
            <OneQuestion
              {...{ question, missing }}
              answer={answerTo(looking, question.id)}
              change={(now) => answers(question.id, now)}
            />
          </li>
        ))}
      </ol>
      <RaisedByPerson {...{ figures, figure, looking, missing }} />
      <FinishLook
        {...{ figures, figure, questions, looking, missing, isSeen }}
        tried={() => setTried(true)}
      />
      {hasWords(looking) && (
        <div className="buttons apart">
          <Sure
            label={t("send.figure.drop")}
            says={t("send.figure.drop_says")}
            yes={t("send.figure.drop_yes")}
            no={t("send.figure.drop_no")}
            isHeld={doing === "filing"}
            go={() => {
              setTried(false);
              figures.drop(figure.file);
            }}
          />
        </div>
      )}
    </>
  );
}

function OneQuestion({
  question: { id, asks },
  answer: { ok, note },
  missing,
  change,
}: {
  question: Question;
  answer: Answer;
  missing: Missing | null;
  change: (now: Partial<Answer>) => void;
}) {
  const { t } = useTranslation();
  const lacks = missing?.ok.includes(id) === true;
  return (
    <fieldset>
      <legend>
        <EngineText>{asks}</EngineText>
      </legend>
      <RadioGroup
        className="field"
        // Nothing is chosen for them, and a figure that is drawn again takes their choice back.
        value={ok === null ? null : ok ? "yes" : "no"}
        onChange={(now) => change({ ok: now === "yes" })}
        isInvalid={lacks}
      >
        <Label>{t("send.figure.is_so")}</Label>
        <div className="choices">
          {(["yes", "no"] as const).map((one) => (
            <Radio key={one} value={one} className="side">
              <span className="side-name">{t(`send.figure.${one}`)}</span>
            </Radio>
          ))}
        </div>
        <FieldError>{lacks && t("wrong.missing")}</FieldError>
      </RadioGroup>
      <TextInput
        label={t("send.figure.saw")}
        help={t("send.figure.saw_help")}
        value={note}
        change={(now) => change({ note: now })}
        wrong={missing?.note.includes(id) ? t("wrong.missing") : null}
        long
        rows={2}
      />
    </fieldset>
  );
}
