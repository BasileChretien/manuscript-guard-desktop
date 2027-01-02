// The end of a person's look at a figure: how it stands for them, what would be filed and where, the
// question, and why it was not filed where it was not.

import { type ReactNode, useEffect, useRef, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { FieldError } from "react-aria-components/FieldError";
import { Label } from "react-aria-components/Label";
import { Radio, RadioGroup } from "react-aria-components/RadioGroup";
import { useTranslation } from "react-i18next";
import { Doing } from "../commands/InUse.tsx";
import type { Filed } from "../engine/figure-reading.ts";
import { EngineText, PersonText } from "../quoted.tsx";
import {
  type FiguresOf,
  isWhole,
  type Last,
  type Looking,
  type Missing,
  missingOf,
} from "./figures.ts";
import { type Figure, type Question, stops, VERDICTS } from "./told-figures.ts";

interface Given {
  figures: FiguresOf;
  figure: Figure;
  questions: readonly Question[];
  looking: Looking;
  missing: Missing | null;
  isSeen: boolean;
  /** The person says that they have finished, where something is missing. */
  tried: () => void;
}

export function FinishLook(given: Given) {
  const { figures, figure, questions, looking, missing, isSeen, tried } = given;
  const { t } = useTranslation();
  const { doing, waitsFor, last } = useSyncExternalStore(figures.subscribe, () => figures.state);
  const button = useRef<HTMLButtonElement>(null);
  const its = last?.file === figure.file ? last : null;
  const finish = () => {
    if (doing || !isSeen) return;
    if (isWhole(missingOf(looking, questions))) void figures.propose(figure.file);
    else tried();
  };
  return (
    <>
      <RadioGroup
        className="field"
        value={looking.verdict}
        onChange={(now) =>
          figures.type(figure, { verdict: VERDICTS.find((one) => one === now) ?? null })
        }
        isInvalid={missing?.verdict === true}
      >
        <Label>{t("send.figure.verdict")}</Label>
        <div className="choices">
          {VERDICTS.map((one) => (
            <Radio key={one} value={one} className="side">
              <span className="side-name">{t(`send.figure.verdict_of.${one}`)}</span>
            </Radio>
          ))}
        </div>
        <FieldError>{missing?.verdict && t("wrong.missing")}</FieldError>
      </RadioGroup>
      <div className="buttons">
        <Button
          ref={button}
          className="main-button"
          aria-disabled={doing !== null || !isSeen}
          onPress={finish}
        >
          {t("send.figure.finish")}
        </Button>
      </div>
      <p className="after">{t(`send.figure.${isSeen ? "finish_says" : "not_seen"}`)}</p>
      <p role="alert">
        {missing && !isWhole(missing) && <span className="wrong">{t("send.figure.missing")}</span>}
      </p>
      <p role="status" className="status">
        {doing && (
          <Doing
            // Until the engine has said how the figure is, nothing is finished.
            says={t(doing === "reading" ? "send.figures.stands.reading" : `send.figure.${doing}`)}
            waitsFor={waitsFor}
          />
        )}
      </p>
      {its?.said.kind === "given" && (
        <Ask
          {...{ figures, figure, looking, questions }}
          isHeld={doing !== null || !isSeen}
          filed={its.said.value}
          no={() => {
            figures.notYet();
            button.current?.focus();
          }}
        />
      )}
      {its && its.said.kind !== "given" && <NotFiled said={its.said} isLook={its.isLook} />}
    </>
  );
}

/** What is filed, where, and the question. It takes the focus as it comes. */
function Ask({
  figures,
  figure,
  questions,
  looking,
  isHeld,
  filed: { file, earlier },
  no,
}: Pick<Given, "figures" | "figure" | "questions" | "looking"> & {
  isHeld: boolean;
  filed: Filed;
  no: () => void;
}) {
  const { t } = useTranslation();
  const note = useRef<HTMLDivElement>(null);
  useEffect(() => note.current?.focus(), []);
  const { who, verdict, answers, found } = looking;
  const checks = questions.map(({ id }) => ({ ok: answers[id]?.ok ?? null }));
  const count = checks.filter(({ ok }) => ok === false).length;
  const isStop = stops({ verdict, checks, raised: found });
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset would be a part of a form, and this is a question
    <div ref={note} className="note asks" role="group" aria-labelledby="file-look" tabIndex={-1}>
      <h3 id="file-look">{t("send.figure.ask.title")}</h3>
      <p>
        {t("send.figure.ask.who")} <PersonText>{who.trim()}</PersonText>
      </p>
      <p>
        {t("send.figure.ask.file")} <PersonText>{file}</PersonText>
      </p>
      {earlier !== null && (
        <p>
          {t("send.figure.ask.earlier")} <PersonText>{earlier}</PersonText>
        </p>
      )}
      {count > 0 && <p>{t("send.figure.ask.no_to", { count })}</p>}
      <p>{t(`send.figure.ask.${isStop ? "stops" : "stops_not"}`)}</p>
      <div className="buttons">
        <Button
          className="main-button"
          aria-disabled={isHeld}
          onPress={() => !isHeld && void figures.give(figure.file)}
        >
          {t("send.figure.ask.yes")}
        </Button>
        <Button className="quiet-button" aria-disabled={isHeld} onPress={() => !isHeld && no()}>
          {t("send.figure.ask.no")}
        </Button>
      </div>
    </div>
  );
}

function NotFiled({
  said,
  isLook,
}: {
  said: Exclude<Last["said"], { kind: "given" }>;
  isLook: boolean;
}): ReactNode {
  const { t } = useTranslation();
  const isSure = said.kind === "held" || said.kind === "refused";
  const which = isSure || said.kind === "changed" ? said.kind : isLook ? "looked" : "not_known";
  return (
    <div role="alert" className="wrong">
      <p>
        {t(`send.figure.not_filed.${which}`)} {isSure && <EngineText>{said.said}</EngineText>}
        {said.kind === "lost" && t("write.why.lost")}
        {said.kind === "unread" && t("write.why.unread")}
      </p>
    </div>
  );
}
