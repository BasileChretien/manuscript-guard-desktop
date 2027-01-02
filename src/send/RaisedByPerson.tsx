// What a person wants to raise about a figure, beside their answers.

import { useEffect, useRef, useState } from "react";
import { Button } from "react-aria-components/Button";
import { FieldError } from "react-aria-components/FieldError";
import { Label } from "react-aria-components/Label";
import { Radio, RadioGroup } from "react-aria-components/RadioGroup";
import { Text } from "react-aria-components/Text";
import { useTranslation } from "react-i18next";
import { TextInput } from "../commands/FieldInput.tsx";
import { SEVERITIES } from "../findings/findings.ts";
import { Sure } from "../respond/Sure.tsx";
import type { FiguresOf, Looking, Missing } from "./figures.ts";
import type { Found } from "./kept-figures.ts";
import type { Figure } from "./told-figures.ts";

interface Given {
  figures: FiguresOf;
  figure: Figure;
  looking: Looking;
  missing: Missing | null;
}

export function RaisedByPerson({ figures, figure, looking: { found }, missing }: Given) {
  const { t } = useTranslation();
  /** The one that was just added, which takes the focus. */
  const [fresh, setFresh] = useState<number | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const becomes = (now: readonly Found[]) => figures.type(figure, { found: now });
  const add = () => {
    const key = Math.max(0, ...found.map((one) => one.key)) + 1;
    setFresh(key);
    becomes([...found, { key, severity: null, words: "", where: "" }]);
  };
  return (
    <section className="raise" aria-labelledby="raised-by-person">
      <h3 id="raised-by-person" ref={title} tabIndex={-1}>
        {t("send.figure.raise")}
      </h3>
      <p>{t("send.figure.raise_says")}</p>
      <ol className="findings">
        {found.map((one, at) => (
          <li key={one.key} data-severity={one.severity ?? "info"}>
            <One
              {...{ one, missing }}
              place={at + 1}
              isFresh={one.key === fresh}
              change={(now) =>
                becomes(found.map((each) => (each.key === one.key ? { ...each, ...now } : each)))
              }
              out={() => {
                becomes(found.filter((each) => each.key !== one.key));
                title.current?.focus();
              }}
            />
          </li>
        ))}
      </ol>
      <div className="buttons">
        <Button className="quiet-button" onPress={add}>
          {t("send.figure.raise_one")}
        </Button>
      </div>
    </section>
  );
}

interface OneGiven {
  one: Found;
  place: number;
  missing: Missing | null;
  isFresh: boolean;
  change: (now: Partial<Found>) => void;
  out: () => void;
}

function One({ one, place, missing, isFresh, change, out }: OneGiven) {
  const { t } = useTranslation();
  const { key, severity, words, where } = one;
  const group = useRef<HTMLDivElement>(null);
  const [came] = useState(isFresh);
  useEffect(() => {
    if (came) group.current?.querySelector("input")?.focus();
  }, [came]);
  const lacks = missing?.severity.includes(key) === true;
  const takesOut = { label: t("send.figure.out"), named: t("send.figure.out_for", { place }) };
  return (
    <fieldset>
      <legend>{t("send.figure.raised_one", { place })}</legend>
      <RadioGroup
        ref={group}
        className="field"
        value={severity}
        onChange={(now) => change({ severity: SEVERITIES.find((each) => each === now) ?? null })}
        isInvalid={lacks}
      >
        <Label>{t("send.figure.severity")}</Label>
        <div className="choices">
          {SEVERITIES.map((each) => (
            <Radio key={each} value={each} className="side">
              <span className="side-name">{t(`send.figure.severities.${each}`)}</span>
            </Radio>
          ))}
        </div>
        <Text slot="description">{t("send.figure.severity_help")}</Text>
        <FieldError>{lacks && t("wrong.missing")}</FieldError>
      </RadioGroup>
      <TextInput
        label={t("send.figure.words")}
        help={t("send.figure.words_help")}
        value={words}
        change={(now) => change({ words: now })}
        wrong={missing?.words.includes(key) ? t("wrong.missing") : null}
        long
        rows={2}
      />
      <TextInput
        label={t("send.figure.where")}
        help={t("send.figure.where_help")}
        value={where}
        change={(now) => change({ where: now })}
        wrong={null}
      />
      <div className="buttons">
        {`${words}${where}`.trim() === "" ? (
          <Button className="quiet-button" aria-label={takesOut.named} onPress={out}>
            {takesOut.label}
          </Button>
        ) : (
          <Sure
            {...takesOut}
            says={t("send.figure.out_says")}
            yes={t("send.figure.out_yes")}
            no={t("send.figure.out_no")}
            isHeld={false}
            go={out}
          />
        )}
      </div>
    </fieldset>
  );
}
