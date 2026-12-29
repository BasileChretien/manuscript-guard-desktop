// A round of review, opened. What the checks compare the answers with is the copy that is made then, so
// the person is asked first whether the project is still as the journal received it.

import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { Button } from "react-aria-components/Button";
import { FieldError } from "react-aria-components/FieldError";
import { Label } from "react-aria-components/Label";
import { Radio, RadioGroup } from "react-aria-components/RadioGroup";
import { useTranslation } from "react-i18next";
import { pathFrom, samePath } from "../commands/paths.ts";
import { type Asking, FolderAsSent, How, useWork, wrongFolder } from "./asking.tsx";
import { openedIn } from "./sent.ts";

interface Given {
  asking: Asking;
  /** Whether the person asks for one. */
  isAsked: boolean;
  /** Whether it is the first of the project. */
  isFirst: boolean;
  /** Why none can be opened at this moment, or `null`. A round may be open that is not on the page, and
   * the engine would open one more. */
  held: string | null;
  /** Whether some of the paper's text is not saved. */
  isUnsaved: boolean;
  /** Called once it is open. */
  opened: () => void;
}

export function NewRound({ asking, isAsked, isFirst, held, isUnsaved, opened }: Given) {
  const { t } = useTranslation();
  const { isAtWork, run } = useWork(asking, (act) => act.kind === "open");
  const start = async (folder: string | null) => {
    const { sent, command, root } = asking;
    if (await sent.start(command, root, { kind: "open", sent: folder })) opened();
  };
  const round = run && openedIn(run);
  return (
    <>
      {isAsked && (
        <Form
          choose={asking.choose}
          itself={[asking.root, asking.named]}
          isFirst={isFirst}
          isUnsaved={isUnsaved}
          isHeld={isAtWork || held !== null}
          start={(folder) => void start(folder)}
        >
          {held && !isAtWork && <p className="note">{held}</p>}
        </Form>
      )}
      <How
        asking={asking}
        label={t("respond.new.how")}
        isAsking={isAsked}
        run={run}
        done={round === null ? null : t("respond.new.done", { round })}
        not={t("respond.new.not")}
        unsure={t("respond.new.unsure")}
      />
    </>
  );
}

const ANSWERS = ["yes", "no"] as const;
type Answer = (typeof ANSWERS)[number];

function Form({
  choose,
  itself,
  isFirst,
  isUnsaved,
  isHeld,
  start,
  children,
}: Pick<Asking, "choose"> &
  Pick<Given, "isFirst" | "isUnsaved"> & {
    /** The names that the app knows the project's own folder by. */
    itself: readonly string[];
    isHeld: boolean;
    /** Opens it from this folder, or from the project as it is. */
    start: (folder: string | null) => void;
    children: ReactNode;
  }) {
  const { t } = useTranslation();
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [typed, setTyped] = useState("");
  /** What was asked for and could not be done, by the answer it was asked with. */
  const [tried, setTried] = useState<{ answer: Answer | null } | null>(null);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!tried) return;
    const kind = tried.answer === null ? "radio" : "text";
    form.current?.querySelector<HTMLElement>(`input[type="${kind}"]`)?.focus();
  }, [tried]);
  const folder = pathFrom(typed);
  /** What is wrong with the folder. The project itself is none: the person has just said so. */
  const isItself = itself.some((one) => samePath(folder, one));
  const wrong = wrongFolder(typed) ?? (isItself ? "itself" : null);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (isHeld) return;
    if (answer === null || (answer === "no" && wrong)) setTried({ answer });
    else start(answer === "no" ? folder : null);
  };
  const why = wrong && t(wrong === "itself" ? "respond.new.itself" : `wrong.${wrong}`);
  return (
    <form ref={form} onSubmit={submit} noValidate>
      <h2>{t(isFirst ? "respond.new.first" : "respond.new.title")}</h2>
      {!isFirst && <p>{t("respond.new.when")}</p>}
      <RadioGroup
        className="field"
        value={answer}
        onChange={(now) => setAnswer(now === "yes" ? "yes" : "no")}
        isInvalid={tried !== null && answer === null}
      >
        <Label>{t("respond.new.same")}</Label>
        {ANSWERS.map((one) => (
          <Radio key={one} value={one} className="side">
            <span className="side-name">{t(`respond.new.${one}`)}</span>
          </Radio>
        ))}
        <FieldError>{t("respond.new.unsaid")}</FieldError>
      </RadioGroup>
      {answer === "yes" && isUnsaved && <p className="note">{t("respond.new.unsaved")}</p>}
      {answer === "no" && (
        <FolderAsSent
          typed={typed}
          type={setTyped}
          choose={choose}
          wrong={tried?.answer === "no" ? why : null}
        />
      )}
      {children}
      <Button className="main-button" type="submit" aria-disabled={isHeld}>
        {t("respond.new.run")}
      </Button>
    </form>
  );
}
