// The questions only an author can answer: whether an AI tool did anything that no record shows, what it
// was, who says so, and whether the authors answer for it.

import { useEffect, useRef } from "react";
import { Button } from "react-aria-components/Button";
import { FieldError } from "react-aria-components/FieldError";
import { Label } from "react-aria-components/Label";
import { Radio, RadioGroup } from "react-aria-components/RadioGroup";
import { Text } from "react-aria-components/Text";
import { useTranslation } from "react-i18next";
import { OnOff, TextInput } from "../commands/FieldInput.tsx";
import { Pick } from "../pick.tsx";
import { EngineText, PersonText } from "../quoted.tsx";
import {
  answered,
  changed,
  type Draft,
  hasTools,
  type Missing,
  type MissingInUse,
  type UseTyped,
  withAnother,
  without,
} from "./declaring.ts";
import type { AiUse } from "./told.ts";

interface Given {
  draft: Draft;
  fill: (draft: Draft) => void;
  told: AiUse;
  /** What is missing, once the person has tried to declare without it. */
  missing: Missing | null;
}

export function Form({ draft, fill, told, missing }: Given) {
  const { t } = useTranslation();
  const needed = t("wrong.missing");
  const wasReviewed = told.declaration?.reviewed === true;
  return (
    <>
      <RadioGroup
        className="field"
        value={draft.more === null ? null : draft.more ? "yes" : "no"}
        onChange={(said) => fill(answered(draft, said === "yes"))}
        isInvalid={missing?.more === true}
      >
        <Label>{t("ai_use.more.ask")}</Label>
        <div className="choices">
          {(["yes", "no"] as const).map((one) => (
            <Radio key={one} value={one} className="side">
              <span className="side-name">{t(`ai_use.more.${one}`)}</span>
            </Radio>
          ))}
        </div>
        <Text slot="description">{t("ai_use.more.help")}</Text>
        <FieldError>{missing?.more && needed}</FieldError>
      </RadioGroup>
      {draft.more === true && <Tools {...{ draft, fill, told, missing }} />}
      {hasTools(draft, told) && (
        <OnOff
          label={t("ai_use.reviewed.is")}
          help={
            <>
              {t("ai_use.reviewed.help")}{" "}
              {wasReviewed && !draft.reviewed && t("ai_use.reviewed.was")}
            </>
          }
          on={draft.reviewed}
          turn={(reviewed) => fill({ ...draft, reviewed })}
          wrong={null}
        />
      )}
      <Pick
        label={t("ai_use.by.label")}
        help={t("ai_use.by.help")}
        value={draft.by}
        pick={(by) => fill({ ...draft, by })}
        wrong={missing?.by ? needed : null}
        options={[...new Set(told.authors)].map((name) => ({
          id: name,
          text: name,
          shown: <PersonText>{name}</PersonText>,
        }))}
      />
    </>
  );
}

function Tools({ draft, fill, told, missing }: Given) {
  const { t } = useTranslation();
  const list = useRef<HTMLDivElement>(null);
  const { uses } = draft;
  const had = useRef(uses.length);
  useEffect(() => {
    // A tool that is added is where the person goes on. One that is removed takes the focus with it.
    const isMore = uses.length > had.current;
    had.current = uses.length;
    if (isMore) list.current?.querySelector<HTMLElement>("fieldset:last-of-type input")?.focus();
    else if (document.activeElement === document.body)
      list.current?.querySelector<HTMLElement>(":scope > button")?.focus();
  }, [uses.length]);
  return (
    <div ref={list} className="tools-used">
      {uses.map((one, at) => (
        <Tool
          key={one.id}
          of={one}
          number={at + 1}
          told={told}
          missing={missing?.uses.get(one.id) ?? null}
          change={(now) => fill(changed(draft, one.id, now))}
          remove={() => fill(without(draft, one.id))}
        />
      ))}
      <Button className="quiet-button" onPress={() => fill(withAnother(draft))}>
        {t("ai_use.use.add")}
      </Button>
    </div>
  );
}

interface ToolGiven {
  of: UseTyped;
  number: number;
  told: AiUse;
  missing: MissingInUse | null;
  change: (now: Partial<UseTyped>) => void;
  remove: () => void;
}

function Tool({ of, number, told, missing, change, remove }: ToolGiven) {
  const { t } = useTranslation();
  const needed = t("wrong.missing");
  return (
    <fieldset>
      <legend>{t("ai_use.use.title", { number })}</legend>
      <TextInput
        label={t("ai_use.use.tool")}
        help={t("ai_use.use.tool_help")}
        value={of.tool}
        change={(tool) => change({ tool })}
        wrong={missing?.tool ? needed : null}
      />
      <TextInput
        label={t("ai_use.use.provider")}
        help={t("ai_use.use.provider_help")}
        value={of.provider}
        change={(provider) => change({ provider })}
        wrong={null}
      />
      <Pick
        label={t("ai_use.use.purpose")}
        help={t("ai_use.use.purpose_help")}
        value={of.purpose}
        pick={(purpose) => change({ purpose })}
        wrong={missing?.purpose ? needed : null}
        options={told.purposes.map(({ purpose, says }) => ({
          id: purpose,
          text: says,
          shown: <EngineText>{says}</EngineText>,
        }))}
      />
      <TextInput
        label={t("ai_use.use.what")}
        help={t("ai_use.use.what_help")}
        value={of.what}
        change={(what) => change({ what })}
        long
        wrong={missing?.what ? needed : null}
      />
      <Button
        className="quiet-button"
        aria-label={t("ai_use.use.remove_for", { number })}
        onPress={remove}
      >
        {t("ai_use.use.remove")}
      </Button>
    </fieldset>
  );
}
