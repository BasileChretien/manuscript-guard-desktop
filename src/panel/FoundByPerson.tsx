// What a person found as they read, each point with the words of the paper it is about.

import { useEffect, useRef, useState } from "react";
import { Button } from "react-aria-components/Button";
import { FieldError } from "react-aria-components/FieldError";
import { Label } from "react-aria-components/Label";
import { Radio, RadioGroup } from "react-aria-components/RadioGroup";
import { Text } from "react-aria-components/Text";
import { useTranslation } from "react-i18next";
import { TextInput } from "../commands/FieldInput.tsx";
import { PersonText } from "../quoted.tsx";
import { Sure } from "../respond/Sure.tsx";
import type { Finding } from "./kept-readings.ts";
import type { About, PaperToRead } from "./paper-to-read.ts";
import type { Missing, Reading, Readings } from "./readings.ts";
import { SEVERITIES } from "./told.ts";

interface Given {
  readings: Readings;
  reading: Reading;
  paper: PaperToRead;
  missing: Missing | null;
  /** What is selected in the text that is on the screen. */
  selected: () => About | null;
  /** Shows these words in the text. */
  lead: (about: About) => void;
}

export function FoundByPerson({ readings, reading, paper, missing, selected, lead }: Given) {
  const { t } = useTranslation();
  /** The one that was just added, which takes the focus. */
  const [fresh, setFresh] = useState<number | null>(null);
  /** Where the person pressed what needs words, and had selected none: a point's key, or 0. */
  const [lacks, setLacks] = useState<number | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const withWords = (at: number, todo: (about: About) => void) => {
    const about = selected();
    setLacks(about ? null : at);
    if (about) todo(about);
  };
  const { found } = reading;
  return (
    <section className="asked" aria-labelledby="found-by-person">
      <h3 id="found-by-person" ref={title} tabIndex={-1}>
        {t("reading.points")}
      </h3>
      <div className="buttons">
        <Button
          className="main-button"
          onPress={() => withWords(0, (about) => setFresh(readings.add(about)))}
        >
          {t("reading.add_selected")}
        </Button>
        <Button
          className="quiet-button"
          onPress={() => {
            setLacks(null);
            setFresh(readings.add(null));
          }}
        >
          {t("reading.add_whole")}
        </Button>
      </div>
      <p role="alert">{lacks === 0 && <span className="wrong">{t("reading.nothing")}</span>}</p>
      <ol className="findings">
        {found.map((one, at) => (
          <li key={one.key} data-severity={one.severity === "major" ? "fail" : "info"}>
            <Point
              {...{ readings, paper, missing, lead, one }}
              place={at + 1}
              isFresh={one.key === fresh}
              lacks={lacks === one.key}
              instead={() => withWords(one.key, (about) => readings.typeOf(one.key, { about }))}
              out={() => {
                readings.takeOut(one.key);
                title.current?.focus();
              }}
            />
          </li>
        ))}
      </ol>
    </section>
  );
}

interface PointGiven extends Pick<Given, "readings" | "paper" | "missing" | "lead"> {
  one: Finding;
  place: number;
  isFresh: boolean;
  lacks: boolean;
  /** It is about the words that are selected now. */
  instead: () => void;
  out: () => void;
}

function Point(given: PointGiven) {
  const { readings, paper, missing, lead, one, place, isFresh, lacks, instead, out } = given;
  const { t } = useTranslation();
  const { key, severity, words, about } = one;
  const group = useRef<HTMLDivElement>(null);
  const [came] = useState(isFresh);
  useEffect(() => {
    if (came) group.current?.querySelector("input")?.focus();
  }, [came]);
  const isGone = about !== null && paper.placeOf(about) === null;
  const lacksSeverity = missing?.severity.includes(key) === true;
  return (
    <>
      <h4>{t("reading.point.name", { place })}</h4>
      {about && (
        <blockquote>
          <PersonText>{about.quote}</PersonText>
        </blockquote>
      )}
      {isGone && <p className="wrong">{t("reading.point.gone")}</p>}
      <div className="buttons">
        {about && !isGone && (
          <Button
            className="quiet-button"
            aria-label={t("reading.point.show_for", { place })}
            onPress={() => lead(about)}
          >
            {t("reading.point.show")}
          </Button>
        )}
        <Button
          className="quiet-button"
          aria-label={t("reading.point.instead_for", { place })}
          onPress={instead}
        >
          {t("reading.point.instead")}
        </Button>
      </div>
      <p role="alert">{lacks && <span className="wrong">{t("reading.nothing")}</span>}</p>
      <RadioGroup
        ref={group}
        className="field"
        value={severity}
        onChange={(now) =>
          readings.typeOf(key, { severity: SEVERITIES.find((each) => each === now) ?? null })
        }
        isInvalid={lacksSeverity}
      >
        <Label>{t("reading.point.severity")}</Label>
        <div className="choices">
          {SEVERITIES.map((each) => (
            <Radio key={each} value={each} className="side">
              <span className="side-name">{t(`wrote.severity.${each}`)}</span>
            </Radio>
          ))}
        </div>
        <Text slot="description">{t("reading.point.severity_help")}</Text>
        <FieldError>{lacksSeverity && t("wrong.missing")}</FieldError>
      </RadioGroup>
      <TextInput
        label={t("reading.point.words")}
        help={t("reading.point.words_help")}
        value={words}
        change={(now) => readings.typeOf(key, { words: now })}
        wrong={missing?.words.includes(key) ? t("wrong.missing") : null}
        long
      />
      {words.trim() === "" ? (
        <Button
          className="quiet-button"
          aria-label={t("reading.point.out_for", { place })}
          onPress={out}
        >
          {t("reading.point.out")}
        </Button>
      ) : (
        <div className="buttons">
          <Sure
            label={t("reading.point.out")}
            named={t("reading.point.out_for", { place })}
            says={t("reading.point.out_says")}
            yes={t("reading.point.out_yes")}
            no={t("reading.point.out_no")}
            isHeld={false}
            go={out}
          />
        </div>
      )}
    </>
  );
}
