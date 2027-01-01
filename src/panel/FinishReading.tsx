// How the paper stands for the person who read it, and the end of their reading: what would become of it,
// the question, and why it was not filed where it was not.

import { type ReactNode, useEffect, useRef, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { FieldError } from "react-aria-components/FieldError";
import { Label } from "react-aria-components/Label";
import { Radio, RadioGroup } from "react-aria-components/RadioGroup";
import { Text } from "react-aria-components/Text";
import { useTranslation } from "react-i18next";
import { TextInput } from "../commands/FieldInput.tsx";
import { Doing } from "../commands/InUse.tsx";
import type { Filed, Filing } from "../engine/finished.ts";
import { EngineText, PersonText } from "../quoted.tsx";
import { PaperToRead } from "./paper-to-read.ts";
import { type Missing, missingOf, type Reading, type Readings } from "./readings.ts";
import { VERDICTS } from "./told.ts";

interface Given {
  readings: Readings;
  reading: Reading;
  held: boolean;
  missing: Missing | null;
  /** The person says that they have finished, where something is missing. */
  tried: () => void;
}

export function FinishReading({ readings, reading, held, missing, tried }: Given) {
  const { t } = useTranslation();
  const { paper, doing, last } = useSyncExternalStore(readings.subscribe, () => readings.state);
  const { verdict, summary } = reading;
  const button = useRef<HTMLButtonElement>(null);
  const isMissing = missing !== null && hasAny(missing);
  // It is filed of a paper that the person has read, as it is now.
  const canFinish = paper instanceof PaperToRead && !readings.isOther;
  const finish = () => {
    if (held || !canFinish) return;
    if (hasAny(missingOf(reading))) tried();
    else void readings.look();
  };
  return (
    <>
      <RadioGroup
        className="field"
        value={verdict}
        onChange={(now) => readings.type({ verdict: VERDICTS.find((one) => one === now) ?? null })}
        isInvalid={missing?.verdict === true}
      >
        <Label>{t("reading.verdict")}</Label>
        <div className="choices">
          {VERDICTS.map((one) => (
            <Radio key={one} value={one} className="side">
              <span className="side-name">{t(`wrote.verdicts.${one}`)}</span>
            </Radio>
          ))}
        </div>
        <Text slot="description">{t("wrote.verdict_says")}</Text>
        <FieldError>{missing?.verdict && t("wrong.missing")}</FieldError>
      </RadioGroup>
      <TextInput
        label={t("reading.summary")}
        help={t("reading.summary_help")}
        value={summary}
        change={(words) => readings.type({ summary: words })}
        wrong={null}
        long
      />
      <div className="buttons">
        <Button
          ref={button}
          className="main-button"
          aria-disabled={held || !canFinish}
          onPress={finish}
        >
          {t("reading.finish")}
        </Button>
      </div>
      <p className="after">{t("reading.finish_says")}</p>
      <p role="alert">{isMissing && <span className="wrong">{t("reading.missing")}</span>}</p>
      <p role="status" className="status">
        {doing && <Doing says={t(`reading.${doing}`)} waitsFor={null} />}
      </p>
      {last?.said.kind === "given" && (
        <Ask
          {...{ readings, reading, held }}
          filed={last.said.value}
          no={() => {
            readings.notYet();
            button.current?.focus();
          }}
        />
      )}
      {last && last.said.kind !== "given" && (
        <NotFiled
          said={last.said}
          isLook={last.isLook}
          show={() => !held && void readings.show()}
          held={held}
        />
      )}
    </>
  );
}

const hasAny = ({ who, verdict, severity, words }: Missing): boolean =>
  who || verdict || severity.length > 0 || words.length > 0;

/** What would become of each point, and the question. It takes the focus as it comes. */
function Ask({
  readings,
  reading,
  held,
  no,
  filed: { findings, notPrinted },
}: Pick<Given, "readings" | "reading" | "held"> & { no: () => void; filed: Filed }): ReactNode {
  const { t } = useTranslation();
  const note = useRef<HTMLDivElement>(null);
  useEffect(() => note.current?.focus(), []);
  const isAll = findings.every(({ quote }) => quote === "found" || quote === null);
  const hasWords = findings.some(({ quote }) => quote !== null);
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset would be a part of a form, and this is a question
    <div ref={note} className="note asks" role="group" aria-labelledby="file-reading" tabIndex={-1}>
      <h2 id="file-reading">{t("reading.ask.title")}</h2>
      {isAll && hasWords && <p>{t("reading.ask.found")}</p>}
      {!isAll && (
        <ul>
          {findings.map(({ quote, words }, at) => {
            const place = at + 1;
            const { key } = reading.found[at] ?? { key: at };
            if (quote === "too-short") {
              return <li key={key}>{t("reading.ask.too_short", { place, count: words ?? 0 })}</li>;
            }
            if (quote !== "not-found") return null;
            // Where the paper could not be printed, its numbers could not be looked for.
            const says = notPrinted === null ? "not_found" : "not_known";
            return <li key={key}>{t(`reading.ask.${says}`, { place })}</li>;
          })}
        </ul>
      )}
      {notPrinted !== null && (
        <p>
          {t("reading.ask.not_printed")} <EngineText>{notPrinted}</EngineText>
        </p>
      )}
      <p>
        {t("reading.ask.who")} <PersonText>{reading.who.trim()}</PersonText>
      </p>
      <p>{t("reading.ask.says")}</p>
      <div className="buttons">
        <Button
          className="main-button"
          aria-disabled={held}
          onPress={() => !held && void readings.file()}
        >
          {t("reading.ask.yes")}
        </Button>
        <Button className="quiet-button" onPress={no}>
          {t("reading.ask.no")}
        </Button>
      </div>
    </div>
  );
}

function NotFiled({
  said,
  isLook,
  show,
  held,
}: {
  said: Exclude<Filing, { kind: "given" }>;
  isLook: boolean;
  show: () => void;
  held: boolean;
}): ReactNode {
  const { t } = useTranslation();
  if (said.kind === "changed") {
    return (
      <div role="alert" className="wrong">
        <p>{t("reading.not_filed.changed")}</p>
        <Button className="quiet-button" aria-disabled={held} onPress={show}>
          {t("reading.show_now")}
        </Button>
      </div>
    );
  }
  const isSure = said.kind === "held" || said.kind === "refused";
  const which = isSure ? said.kind : isLook ? "looked" : "not_known";
  return (
    <div role="alert" className="wrong">
      <p>
        {t(`reading.not_filed.${which}`)} {isSure && <EngineText>{said.said}</EngineText>}
        {said.kind === "lost" && t("write.why.lost")}
        {said.kind === "unread" && t("write.why.unread")}
      </p>
    </div>
  );
}
