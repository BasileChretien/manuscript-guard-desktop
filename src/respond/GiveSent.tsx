// The text as it was sent, given to a round that has no copy of it, such as one that was opened by an
// older version. The engine takes it only where it is the text that the round was opened for.

import { type FormEvent, useEffect, useRef, useState } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { pathFrom } from "../commands/paths.ts";
import { type Asking, FolderAsSent, How, useWork, wrongFolder } from "./asking.tsx";
import { isKeptIn } from "./sent.ts";
import type { Round } from "./told.ts";

export function GiveSent({ asking, round }: { asking: Asking; round: Round }) {
  const { t } = useTranslation();
  const { isAtWork, run } = useWork(
    asking,
    (act) => act.kind === "give" && act.round === round.round,
  );
  const [isAsked, setAsked] = useState(false);
  const [typed, setTyped] = useState("");
  const [tries, setTries] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (tries > 0) form.current?.querySelector("input")?.focus();
  }, [tries]);
  const wrong = wrongFolder(typed);
  const isWithout = !round.sent.isKept;
  if (!isWithout && !run) return null;
  const isKept = run && isKeptIn(run, round.round);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (wrong) return setTries(tries + 1);
    const { sent, command, root } = asking;
    void sent.start(command, root, { kind: "give", round: round.round, sent: pathFrom(typed) });
  };
  return (
    <>
      {isWithout && (
        <>
          <p className="note">{t("respond.not_kept")}</p>
          <Button
            className="quiet-button"
            aria-expanded={isAsked}
            onPress={() => setAsked(!isAsked)}
          >
            {t("respond.give.title")}
          </Button>
        </>
      )}
      {isWithout && isAsked && (
        <form ref={form} className="give" onSubmit={submit} noValidate>
          <p>{t("respond.give.says")}</p>
          <FolderAsSent
            typed={typed}
            type={setTyped}
            choose={asking.choose}
            wrong={tries > 0 && wrong ? t(`wrong.${wrong}`) : null}
          />
          <Button className="main-button" type="submit" aria-disabled={isAtWork}>
            {t("respond.give.run")}
          </Button>
        </form>
      )}
      <How
        asking={asking}
        label={t("respond.give.how")}
        isAsking={isWithout && isAsked}
        run={run}
        done={isKept === null ? null : t(isKept ? "respond.give.done" : "respond.give.other")}
        not={t("respond.give.not")}
        unsure={t("respond.give.unsure")}
      />
    </>
  );
}
