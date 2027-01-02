// One rule that a person is asked about: what is known of it, what they can say of it, and how the last of
// it went.

import { type ReactNode, useState } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { Not } from "../panel/NotRun.tsx";
import { Question } from "../question.tsx";
import { EngineText } from "../quoted.tsx";
import { dayOf } from "./About.tsx";
import { type Acting, GiveRule, inNameOf, SayNone } from "./Forms.tsx";
import { draftOf, type Of, type RulesState } from "./journal.ts";
import type { RuleName } from "./rules.ts";
import { Now } from "./Stands.tsx";
import type { Rule, Word } from "./told.ts";
import { Value } from "./Value.tsx";
import { Where } from "./Where.tsx";

export function OneRule({ rule, of, ...acting }: Acting & { rule: Rule; of: RuleName }) {
  const { t } = useTranslation();
  const { state } = acting;
  const called = t(`journal.rule.${of}`);
  const isStated = rule.value !== null;
  return (
    <li className="one-rule" data-of={of}>
      <h3 className="rule-title" tabIndex={-1}>
        {called}{" "}
        {rule.state && (
          <span className="chip" data-stands={rule.state}>
            {t(`journal.state.${rule.state}`)}
          </span>
        )}
      </h3>
      {isStated && <Value value={rule.value} />}
      {(isStated || rule.quote !== null) && <Where {...rule} />}
      {/* What was said of a part as a whole is said there. */}
      {rule.person && rule.person.of === null && <Said word={rule.person} />}
      {rule.proposals > 0 && (
        <p className="note">{t("journal.proposals", { count: rule.proposals })}</p>
      )}
      <Saying {...acting} of={of} called={called} rule={rule} />
      <Went state={state} of={of} />
    </li>
  );
}

/** What a person said of it, and whether that still counts. */
export function Said({ word: { says, by, on, stands, of } }: { word: Word }) {
  const { t } = useTranslation();
  const what = of === null ? says : "block";
  return (
    <p>
      {t(`journal.word.${what}`, { name: by, date: dayOf(on) ?? on })}{" "}
      {!stands && t("journal.word.moved")}
    </p>
  );
}

/** What can be said of it: the buttons, or what is being filled in. */
function Saying({
  rules,
  state,
  say,
  of,
  called,
  rule,
}: Acting & { of: RuleName; called: string; rule: Rule }) {
  const { t } = useTranslation();
  const [isAsking, setAsking] = useState(false);
  const draft = draftOf(state, of);
  const isStated = rule.value !== null;
  const given = { rules, state, say, called };
  if (draft?.act === "confirm") return <GiveRule {...given} draft={draft} of={of} rule={rule} />;
  if (draft?.act === "none") {
    return <SayNone {...given} draft={draft} of={of} isStated={isStated} />;
  }
  // Where its words are on no page, there is nothing to have compared it with.
  const canConfirm = rule.state === "unconfirmed" && rule.times > 0;
  const isNone = rule.state === "none";
  return (
    <div className="buttons">
      {canConfirm && (
        <Press {...{ state, called }} main press={() => say(of, "confirm", false)}>
          {inNameOf(t("journal.confirm"), state.who.trim(), (name) => t("journal.as", { name }))}
        </Press>
      )}
      <Press {...{ state, called }} press={() => rules.fill(of, { act: "confirm" })}>
        {t(isStated ? "journal.change" : "journal.give.open")}
      </Press>
      {!isNone && (
        <Press {...{ state, called }} press={() => rules.fill(of, { act: "none" })}>
          {t("journal.none.open")}
        </Press>
      )}
      {isNone && rule.person?.of === null && (
        <Press {...{ state, called }} press={() => say(of, "open", false)}>
          {t("journal.out.again")}
        </Press>
      )}
      {isStated && (
        <Press {...{ state, called }} press={() => setAsking(true)}>
          {t("journal.out.open")}
        </Press>
      )}
      <Question
        title={t("journal.out.title")}
        open={isAsking}
        answer={(yes) => {
          setAsking(false);
          if (yes) say(of, "open", false);
        }}
        yes={t("journal.out.yes")}
        no={t("ask.no")}
      >
        <p>{called}</p>
        <p>{t("journal.out.says")}</p>
      </Question>
    </div>
  );
}

/** A button of a rule, which a screen reader tells from the same one of another. */
export function Press({
  state: { doing },
  called,
  main = false,
  press,
  children,
}: {
  state: RulesState;
  called: string;
  main?: boolean;
  press: () => void;
  children: string;
}): ReactNode {
  return (
    <Button
      className={main ? "main-button" : "quiet-button"}
      aria-label={`${children}: ${called}`}
      aria-disabled={doing !== null}
      onPress={() => doing === null && press()}
    >
      {children}
    </Button>
  );
}

/** How what was said of it goes, or went. */
export function Went({ state, of }: { state: RulesState; of: Of }) {
  const { t } = useTranslation();
  const mine = state.last?.of === of ? state.last : null;
  return (
    <>
      <p role="status" className="status">
        {state.on === of && <Now state={state} />}
        {mine?.kind === "written" && t(`journal.went.${mine.act}`)}
      </p>
      {(mine?.kind === "not" || mine?.kind === "no-answer") && (
        <Not title={t(`journal.not.${mine.kind}`)} done={mine} />
      )}
      {(mine?.kind === "changed" || mine?.kind === "unread") && (
        <p role="alert" className="wrong">
          {t(`journal.not.${mine.kind}`)}
        </p>
      )}
      {mine?.kind === "refused" && (
        <p role="alert" className="wrong">
          {t("journal.not.refused")} <EngineText>{mine.says}</EngineText>
        </p>
      )}
    </>
  );
}
