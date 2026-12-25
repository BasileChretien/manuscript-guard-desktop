// The question before a command that may do more than read and write in the paper's folder: what the
// engine says it may do, and what the engine does not say.

import { Fragment, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Command, Effect } from "../engine/capabilities.ts";
import { Question } from "../question.tsx";
import { EngineText, PersonText } from "../quoted.tsx";
import { type Asking, isQuestion, KINDS } from "./effects.ts";
import { OnOff } from "./FieldInput.tsx";
import { type Field, fieldsOf } from "./form.ts";

interface Given {
  command: Command;
  folder: string;
  values: Record<string, unknown>;
  /** What is asked, or `null` where nothing is now. */
  asking: Asking | null;
  /** What the person says, and what the command asks as it runs that they `left` unanswered. */
  answer: (yes: boolean, left: readonly Effect[]) => void;
}

export function Ask({ command, folder, values, asking, answer }: Given) {
  const { t } = useTranslation();
  const [agreed, setAgreed] = useState<readonly Effect[]>([]);
  const left = asking?.effects.filter((one) => isQuestion(command, one) && !agreed.includes(one));
  return (
    <Question
      title={t("ask.title", { command: command.name })}
      open={asking !== null}
      answer={(yes) => {
        setAgreed([]);
        answer(yes, left ?? []);
      }}
      yes={t("ask.yes")}
      no={t("ask.no")}
    >
      {asking && <Effects {...{ command, asking, agreed }} agree={setAgreed} />}
      <dl>
        <dt>{t("form.folder")}</dt>
        <dd>
          <PersonText>{folder}</PersonText>
        </dd>
        <Values command={command} values={values} />
      </dl>
    </Question>
  );
}

/** What the app says of an effect: by its kind, unless it is a question that can be answered here, or
 * the app does not know the kind. */
const SAID = [...KINDS, "question", "other"] as const;

interface EffectsGiven {
  command: Command;
  asking: Asking;
  /** The questions the person says yes to. */
  agreed: readonly Effect[];
  agree: (to: readonly Effect[]) => void;
}

function Effects({ command, asking: { effects, unsaid }, agreed, agree }: EffectsGiven) {
  const { t } = useTranslation();
  const saidOf = (one: Effect): (typeof SAID)[number] =>
    isQuestion(command, one) ? "question" : (KINDS.find((kind) => kind === one.kind) ?? "other");
  const groups = SAID.map((said) => ({ said, all: effects.filter((one) => saidOf(one) === said) }));
  return (
    <>
      {effects.length > 0 && (
        <ul className="effects">
          {groups
            .filter(({ all }) => all.length > 0)
            .map(({ said, all }) => (
              <li key={said}>
                <strong>{t(`ask.kinds.${said}`)}</strong>
                {all.map((one) => (
                  <Fragment key={one.says}>
                    {" "}
                    <EngineText>{one.says}</EngineText>
                    {said === "question" && (
                      <OnOff
                        label={t("ask.agree")}
                        help={t("ask.agree_help")}
                        wrong={null}
                        on={agreed.includes(one)}
                        turn={(on) =>
                          agree(on ? [...agreed, one] : agreed.filter((other) => other !== one))
                        }
                      />
                    )}
                  </Fragment>
                ))}
              </li>
            ))}
        </ul>
      )}
      {unsaid === "command" && <p>{t("ask.unknown")}</p>}
      {unsaid !== "command" && unsaid.length > 0 && (
        <p>{t("ask.unsaid", { given: unsaid.join(", ") })}</p>
      )}
    </>
  );
}

function Values({ command, values }: Pick<Given, "command" | "values">) {
  return fieldsOf(command)
    .filter((field) => field.name in values)
    .map((field) => <Filled key={field.name} field={field} value={values[field.name]} />);
}

function Filled({ field, value }: { field: Field; value: unknown }) {
  const { t } = useTranslation();
  const said = Array.isArray(value) ? value.join("\n") : String(value);
  const bare = value === field.argument["x-const"] || said === "";
  return (
    <>
      <dt>
        <EngineText>{field.written}</EngineText>
      </dt>
      <dd>
        {field.kind === "switch" && t("ask.on")}
        {field.kind !== "switch" && bare && t("ask.bare")}
        {field.kind !== "switch" && !bare && <PersonText>{said}</PersonText>}
      </dd>
    </>
  );
}
