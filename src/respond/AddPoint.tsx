// A point that the round has not, such as one the letter was read without.

import { type FormEvent, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { TextInput } from "../commands/FieldInput.tsx";
import { type Asking, How, useWork } from "./asking.tsx";
import { type Drafts, newIn } from "./drafts.ts";
import { Sure } from "./Sure.tsx";
import { keyOf, listed, type Round } from "./told.ts";

interface Given {
  asking: Asking;
  /** What is typed here is kept with what is typed for the points, until it is one of them. */
  drafts: Drafts;
  round: Round;
  /** The reviewer whose point the person is at. */
  reviewer: string;
  added: (key: string) => void;
}

const FIELDS = ["reviewer", "id", "comment"] as const;

export function AddPoint({ asking, drafts, round, reviewer, added }: Given) {
  const { t } = useTranslation();
  const [isAsked, setAsked] = useState(false);
  const here = newIn(round.round);
  const begun = useSyncExternalStore(drafts.subscribe, () => drafts.of(here));
  const none = { reviewer, id: "", comment: "" };
  const typed = begun ? { ...begun, comment: begun.typed.comment ?? "" } : none;
  const [tries, setTries] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  const points = listed(round);
  // One that is there is no longer added: how it went is said beside it.
  const { isAtWork, run } = useWork(
    asking,
    (act) =>
      act.kind === "point" &&
      act.change.kind === "add" &&
      act.at.round === round.round &&
      !points.some(({ key }) => key === act.at.key),
  );
  useEffect(() => {
    if (tries > 0) form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }, [tries]);
  const its = { reviewer: typed.reviewer.trim(), id: typed.id.trim() };
  const key = keyOf(its.reviewer, its.id);
  // The engine would take the comment for that of the point that is there.
  const isThere = points.some((one) => one.key === key);
  const wrongs = {
    reviewer: its.reviewer === "" ? t("wrong.missing") : null,
    id: its.id === "" ? t("wrong.missing") : isThere ? t("respond.add.there", its) : null,
    comment: typed.comment.trim() === "" ? t("wrong.missing") : null,
  };
  const isWrong = FIELDS.some((one) => wrongs[one] !== null);
  const { digest } = round;
  const isHeld = isAtWork || digest === null;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (isHeld) return;
    if (isWrong) return setTries(tries + 1);
    const { sent, command, root } = asking;
    const at = { round: round.round, key, id: its.id };
    const change = { kind: "add", comment: typed.comment } as const;
    const act = { kind: "point", at, reviewer: its.reviewer, digest, change } as const;
    if (!(await sent.start(command, root, act))) return;
    // What was typed since is for another one.
    if (drafts.of(here) === begun) drafts.drop(here);
    setTries(0);
    setAsked(false);
    added(key);
  };
  const field = (one: (typeof FIELDS)[number]) => ({
    label: t(`respond.add.${one}`),
    help: t(`respond.add.${one}_help`),
    value: typed[one],
    change: (text: string) => {
      const now = { ...typed, [one]: text };
      if (FIELDS.every((each) => now[each] === none[each])) drafts.drop(here);
      else drafts.begin(round.round, now);
    },
    wrong: tries > 0 ? wrongs[one] : null,
  });
  return (
    <>
      <Button className="quiet-button" aria-expanded={isAsked} onPress={() => setAsked(!isAsked)}>
        {t("respond.add.title")}
      </Button>
      {begun && !isAsked && <p className="note">{t("respond.add.begun")}</p>}
      {isAsked && (
        <form ref={form} className="give" onSubmit={(event) => void submit(event)} noValidate>
          <TextInput {...field("reviewer")} />
          <TextInput {...field("id")} />
          <TextInput {...field("comment")} long rows={6} />
          <div className="buttons">
            <Button className="main-button" type="submit" aria-disabled={isHeld}>
              {t("respond.add.run")}
            </Button>
            <Sure
              label={t("respond.write.undo")}
              says={t("respond.write.undo_says")}
              yes={t("respond.write.undo_yes")}
              no={t("respond.write.undo_no")}
              isHeld={!begun}
              go={() => {
                drafts.drop(here);
                setTries(0);
              }}
            />
          </div>
        </form>
      )}
      <How
        asking={asking}
        label={t("respond.add.how")}
        isAsking={isAsked}
        run={run}
        done={null}
        not={t("respond.add.not")}
        unsure={t("respond.add.unsure")}
        isBrief
      />
    </>
  );
}
