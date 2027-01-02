// Where a person fills in a rule as the journal's page has it, or says that it has none. What they press
// says what it writes, and in whose name.

import { useRef, useState } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { TextInput } from "../commands/FieldInput.tsx";
import { Pick } from "../pick.tsx";
import { EngineText } from "../quoted.tsx";
import type { Act, Draft, Of, RulesOf, RulesState } from "./journal.ts";
import { emptiedIn, type Field, fieldsOf, isWorded, type RuleName, valuesOf } from "./rules.ts";
import type { Proposal, Rule } from "./told.ts";

export interface Acting {
  rules: RulesOf;
  state: RulesState;
  /** Has it written, once the person has said who they are. */
  say: (of: Of, act: Act, isFilledIn: boolean) => void;
  /** Has it write what a model proposes, once they have. */
  take: (of: Of, proposal: Proposal) => void;
  /** Whether the engine does something for the page, so that nothing else can begin. */
  isHeld: boolean;
}

interface Given extends Acting {
  /** What it is said of, as the page calls it. */
  called: string;
  draft: Draft;
}

export function GiveRule({
  rules,
  state,
  say,
  isHeld,
  called,
  draft,
  of,
  rule,
}: Given & { of: RuleName; rule: Rule }) {
  const { t } = useTranslation();
  const form = useRef<HTMLFormElement>(null);
  const [isTried, setTried] = useState(false);
  const fields = fieldsOf(of, rule.value);
  const { typed } = draft;
  const isStated = rule.value !== null;
  const words = draft.quote ?? rule.quote ?? "";
  const emptied = emptiedIn(of, rule.value, typed);
  const isMissing = !isStated && valuesOf(of, null, typed).join("").trim() === "";
  const wrongIn = ({ name }: Field, at: number) =>
    isTried && (name === emptied || (isMissing && at === 0)) ? t("wrong.missing") : null;
  const isWrong = emptied !== null || isMissing || words.trim() === "";
  const give = () => {
    setTried(isWrong);
    if (!isWrong) return say(of, "confirm", true);
    // It is drawn as wrong first.
    setTimeout(() =>
      form.current
        ?.querySelector<HTMLElement>("[data-invalid] :is(input, textarea, button)")
        ?.focus(),
    );
  };
  return (
    <form
      ref={form}
      className="saying"
      onSubmit={(event) => event.preventDefault()}
      noValidate
      aria-label={t("journal.give.form", { rule: called })}
    >
      {fields.map((field, at) => (
        <OneField
          key={field.name}
          field={field}
          text={typed[field.name] ?? field.now}
          fill={(text) => rules.fill(of, { typed: { ...typed, [field.name]: text } })}
          wrong={wrongIn(field, at)}
          isKept={isStated && field.name === "statement"}
        />
      ))}
      <TextInput
        label={t("journal.give.words")}
        help={t("journal.give.words_help")}
        value={words}
        change={(quote) => rules.fill(of, { quote })}
        wrong={isTried && words.trim() === "" ? t("wrong.missing") : null}
        long
      />
      <Buttons {...{ rules, state, isHeld, of, called }} says="journal.give.yes" press={give} />
    </form>
  );
}

function OneField({
  field: { name, takes },
  text,
  fill,
  wrong,
  isKept,
}: {
  field: Field;
  text: string;
  fill: (text: string) => void;
  wrong: string | null;
  /** Whether what is there stays where the field is left empty. */
  isKept: boolean;
}) {
  const { t } = useTranslation();
  const label = t(`journal.field.${name}`);
  if (takes === "line" || takes === "lines") {
    const long = takes === "lines";
    const help = isKept ? t("journal.give.kept") : long && t("field.lines");
    return <TextInput {...{ label, help, wrong, long }} value={text} change={fill} />;
  }
  return (
    <Pick
      {...{ label, wrong }}
      help=""
      value={text === "" ? null : text}
      pick={fill}
      options={takes.map((one) => {
        const said = isWorded(one) ? t(`journal.${one}`) : null;
        return { id: one, text: said ?? one, shown: said ?? <EngineText>{one}</EngineText> };
      })}
    />
  );
}

/** That the pages have no such rule, or none of a whole part. */
export function SayNone({
  rules,
  state,
  say,
  isHeld,
  called,
  draft,
  of,
  isStated,
}: Given & { of: Of; isStated: boolean }) {
  const { t } = useTranslation();
  return (
    <form
      className="saying"
      onSubmit={(event) => event.preventDefault()}
      noValidate
      aria-label={t("journal.none.form", { rule: called })}
    >
      <p>{t("journal.none.says")}</p>
      {isStated && <p className="note">{t("journal.none.goes")}</p>}
      <TextInput
        label={t("journal.none.words")}
        help={t("journal.none.words_help")}
        value={draft.silent}
        change={(silent) => rules.fill(of, { silent })}
        wrong={null}
        long
      />
      <Buttons
        {...{ rules, state, isHeld, of, called }}
        says="journal.none.yes"
        press={() => say(of, "none", true)}
      />
    </form>
  );
}

/** The press that writes it, which says in whose name, and the way out. Enter in a field writes nothing. */
function Buttons({
  rules,
  state: { who },
  isHeld,
  of,
  called,
  says,
  press,
}: Pick<Given, "rules" | "state" | "isHeld" | "called"> & {
  of: Of;
  says: "journal.give.yes" | "journal.none.yes";
  press: () => void;
}) {
  const { t } = useTranslation();
  const yes = inNameOf(t(says), who.trim(), (name) => t("journal.as", { name }));
  const leave = t("journal.leave");
  return (
    <div className="buttons">
      <Button
        className="main-button"
        aria-disabled={isHeld}
        aria-label={`${yes}: ${called}`}
        onPress={() => !isHeld && press()}
      >
        {yes}
      </Button>
      <Button
        className="quiet-button"
        aria-label={`${leave}: ${called}`}
        onPress={() => rules.drop(of)}
      >
        {leave}
      </Button>
    </div>
  );
}

/** What a button says that writes something in a person's name. */
export const inNameOf = (says: string, who: string, as: (name: string) => string): string =>
  who === "" ? says : `${says}${as(who)}`;
