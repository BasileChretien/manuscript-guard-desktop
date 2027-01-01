// The letter of the journal, on the page where the reviewers are answered: given, divided into points,
// put right by the person, and put in the round that is open.

import { type FormEvent, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { ProgressBar } from "react-aria-components/ProgressBar";
import { useTranslation } from "react-i18next";
import { PathInput, TextInput } from "../commands/FieldInput.tsx";
import { pathFrom } from "../commands/paths.ts";
import { Failed } from "../project/Failed.tsx";
import { EngineText, OutsideText, PersonText } from "../quoted.tsx";
import type { Choose } from "../shell/choose.ts";
import { wrongFolder } from "./asking.tsx";
import type { Division } from "./division.ts";
import type { Fault, JournalLetter } from "./journal-letter.ts";
import { Pieces } from "./Pieces.tsx";
import { Sure } from "./Sure.tsx";
import type { Round } from "./told.ts";

interface Given {
  letter: JournalLetter;
  /** The round that its points go in, or `null` where there is none. */
  round: Round | null;
  /** What is said where the rounds have to be read again first, and `null` where they are as they were
   * read. */
  waits: "put_waits" | "put_again" | null;
  choose: Choose;
}

export function LetterFromJournal({ letter, round, waits, choose }: Given) {
  const { t } = useTranslation();
  const state = useSyncExternalStore(letter.subscribe, () => letter.state);
  const [isAsked, setAsked] = useState(false);
  const { doing, division, entered, failed, unread, notKept, notGone, earlier, elsewhere } = state;
  const isThere = division !== null;
  const { lead, title, done, ask } = useLead(isThere, entered !== null);
  // How the last one went is not said again to who comes back.
  useEffect(() => () => letter.forget(), [letter]);
  const isKept = isThere || unread !== null || notGone !== null || earlier !== null;
  const isToSay = isKept || elsewhere.length > 0;
  if (doing === "held" || (round === null && !isToSay)) return null;
  const discard = (
    <Sure
      label={t("respond.letter.discard")}
      says={t("respond.letter.discard_says")}
      yes={t("respond.letter.discard_yes")}
      no={t("respond.letter.discard_no")}
      isHeld={doing !== null}
      go={() => {
        lead.current = isThere;
        setAsked(false);
        letter.discard();
        if (!isThere) ask.current?.focus();
      }}
    />
  );
  const given = (start: Promise<void>) => {
    lead.current = true;
    void start;
  };
  return (
    <>
      {entered && (
        <p ref={done} tabIndex={-1} className="note">
          {t("respond.letter.entered", { count: entered.added, round: entered.round })}
          {entered.kept > 0 && ` ${t("respond.letter.were_there", { count: entered.kept })}`}
        </p>
      )}
      {!isThere && round && (
        <Button
          ref={ask}
          className="quiet-button"
          aria-expanded={isAsked}
          onPress={() => {
            letter.forget();
            setAsked(!isAsked);
          }}
        >
          {t("respond.letter.ask", { round: round.round })}
        </Button>
      )}
      {isThere && (
        <h2 ref={title} tabIndex={-1}>
          {t("respond.letter.title")}
        </h2>
      )}
      {notKept !== null && <OnDisk says="not_kept" quoted={notKept} />}
      {notGone !== null && (
        <OnDisk says={isThere ? "older_not_removed" : "not_removed"} quoted={notGone} />
      )}
      {earlier !== null && <OnDisk says="earlier_not_removed" quoted={earlier} />}
      {elsewhere.map(({ project, said, isOver }) => (
        <OnDisk
          key={project}
          says={isOver ? "elsewhere_not_removed" : "elsewhere_earlier_not_removed"}
          folder={project}
          quoted={said}
        />
      ))}
      {unread && (
        <>
          <p className="wrong">
            {t("respond.letter.not_read")}{" "}
            {unread.said !== null && <OutsideText>{unread.said}</OutsideText>}
          </p>
          {discard}
        </>
      )}
      {failed && <Why fault={failed} />}
      {!isThere && isAsked && (
        <Give
          paste={(text) => given(letter.paste(text))}
          open={(file) => given(letter.open(file))}
          isHeld={doing !== null}
          choose={choose}
        />
      )}
      {(doing === "dividing" || doing === "entering") && (
        <Going
          says={t(`respond.letter.${doing}`)}
          stop={state.canStop ? () => letter.stop() : null}
        />
      )}
      {division && (
        <>
          <Said division={division} />
          <Pieces
            division={division}
            isHeld={doing !== null}
            change={(now) => letter.change(now)}
            undo={
              state.canUndo
                ? () => {
                    letter.undo();
                    title.current?.focus();
                  }
                : null
            }
          />
          <div className="letter-end">
            <Put
              {...{ round, waits, isHeld: doing !== null }}
              isUnsure={division.pieces.some(({ doubts }) => doubts.length > 0)}
              put={() => {
                if (!round) return;
                // The next letter is asked for anew.
                setAsked(false);
                given(letter.put(round));
              }}
            />
            {discard}
          </div>
        </>
      )}
    </>
  );
}

/** What is not as it is to be with what is kept on this computer, with what Windows says. */
function OnDisk({
  says,
  folder,
  quoted,
}: {
  says:
    | "not_kept"
    | "not_removed"
    | "older_not_removed"
    | "earlier_not_removed"
    | "elsewhere_not_removed"
    | "elsewhere_earlier_not_removed";
  folder?: string;
  quoted: string;
}) {
  const { t } = useTranslation();
  return (
    <p className="wrong">
      {t(`respond.letter.${says}`)} {folder && <PersonText>{folder} </PersonText>}
      <OutsideText>{quoted}</OutsideText>
    </p>
  );
}

/** Leads the person to what came of what they asked for, since the button they pressed is gone. Who has
 * just come to the page asked for nothing. */
function useLead(isThere: boolean, isEntered: boolean) {
  const lead = useRef(false);
  const title = useRef<HTMLHeadingElement>(null);
  const done = useRef<HTMLParagraphElement>(null);
  const ask = useRef<HTMLButtonElement>(null);
  const was = useRef(isThere);
  useEffect(() => {
    if (was.current === isThere) return;
    was.current = isThere;
    if (!lead.current) return;
    lead.current = false;
    (isThere ? title : isEntered ? done : ask).current?.focus();
  }, [isThere, isEntered]);
  return { lead, title, done, ask };
}

function Give({
  paste,
  open,
  isHeld,
  choose,
}: {
  paste: (text: string) => void;
  open: (file: string) => void;
  isHeld: boolean;
  choose: Choose;
}) {
  const { t } = useTranslation();
  const [text, setText] = useState("");
  const [file, setFile] = useState("");
  /** Which of the two was asked for with nothing to divide. */
  const [tried, setTried] = useState<{ what: "text" | "file" } | null>(null);
  const [first, second] = [useRef<HTMLFormElement>(null), useRef<HTMLFormElement>(null)];
  useEffect(() => {
    if (tried?.what === "text") first.current?.querySelector("textarea")?.focus();
    if (tried?.what === "file") second.current?.querySelector("input")?.focus();
  }, [tried, first, second]);
  const isEmpty = text.trim() === "";
  const wrong = wrongFolder(file);
  const submit = (event: FormEvent, what: "text" | "file") => {
    event.preventDefault();
    if (isHeld) return;
    if (what === "text" ? isEmpty : wrong) return setTried({ what });
    setTried(null);
    if (what === "text") paste(text);
    else open(pathFrom(file));
  };
  const name = t("respond.letter.file");
  return (
    <div className="give">
      <p>{t("respond.letter.says")}</p>
      <form ref={first} onSubmit={(event) => submit(event, "text")} noValidate>
        <TextInput
          label={t("respond.letter.pasted")}
          help={t("respond.letter.pasted_help")}
          value={text}
          change={setText}
          long
          rows={10}
          wrong={tried?.what === "text" && isEmpty ? t("respond.letter.empty") : null}
        />
        <Submit isHeld={isHeld} says={t("respond.letter.divide")} />
      </form>
      <form ref={second} onSubmit={(event) => submit(event, "file")} noValidate>
        <PathInput
          label={name}
          name={name}
          help={t("respond.letter.file_help")}
          value={file}
          change={setFile}
          choices={["file"]}
          choose={choose}
          wrong={tried?.what === "file" && wrong ? t(`wrong.${wrong}`) : null}
        />
        <Submit isHeld={isHeld} says={t("respond.letter.open")} />
      </form>
    </div>
  );
}

function Submit({ isHeld, says }: { isHeld: boolean; says: string }) {
  return (
    <Button className="main-button" type="submit" aria-disabled={isHeld}>
      {says}
    </Button>
  );
}

function Going({ says, stop }: { says: string; stop: (() => void) | null }) {
  const { t } = useTranslation();
  return (
    <>
      <ProgressBar className="progress" isIndeterminate aria-label={says}>
        <div className="progress-fill" />
      </ProgressBar>
      <p role="status" className="status">
        {says}
      </p>
      {stop && (
        <Button className="quiet-button" onPress={stop}>
          {t("respond.letter.stop")}
        </Button>
      )}
    </>
  );
}

/** Why something was not done. */
function Why({ fault }: { fault: Fault }) {
  const { t } = useTranslation();
  if (fault.what === "changed") return <p className="note">{t("respond.letter.changed")}</p>;
  if (fault.what === "locked") {
    return (
      <p className="wrong">
        {t("respond.letter.locked")} <EngineText>{fault.said}</EngineText>
      </p>
    );
  }
  if (fault.what === "dividing") {
    const { outcome, printed } = fault;
    return <Failed says={t("respond.letter.not_divided")} {...{ outcome, printed }} />;
  }
  return <Failed says={t("respond.letter.not_put")} outcome={fault.outcome} printed="" />;
}

/** What is said of the letter as a whole: what it hides, what is not sure of it, and how it is
 * divided. */
function Said({ division: { pieces, doubts, screened } }: { division: Division }) {
  const { t } = useTranslation();
  const points = pieces.filter(({ kind }) => kind === "point").length;
  const look = pieces.filter((one) => one.doubts.length > 0).length;
  return (
    <>
      <p>{t("respond.letter.kept")}</p>
      {screened.said.length > 0 && (
        <>
          <p className="wrong">{t("respond.letter.hidden")}</p>
          <Lines lines={screened.said} />
        </>
      )}
      {doubts.length > 0 && (
        <>
          <p>{t("respond.letter.unsure")}</p>
          <Lines lines={doubts.map(({ says }) => says)} />
        </>
      )}
      <p>
        {t("respond.letter.points", { count: points })}{" "}
        {t("respond.letter.left", { count: pieces.length - points })}
        {look > 0 && ` ${t("respond.letter.look", { count: look })}`}
      </p>
    </>
  );
}

function Lines({ lines }: { lines: readonly string[] }) {
  return (
    <ul>
      {lines.map((line, place) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: one thing can be said twice
        <li key={place}>
          <EngineText>{line}</EngineText>
        </li>
      ))}
    </ul>
  );
}

function Put({
  round,
  waits,
  isHeld,
  isUnsure,
  put,
}: Pick<Given, "round" | "waits"> & { isHeld: boolean; isUnsure: boolean; put: () => void }) {
  const { t } = useTranslation();
  if (!round) return <p className="note">{t("respond.letter.put_none")}</p>;
  const cannot = waits ?? (round.digest === null ? "put_unread" : null);
  const why = cannot ?? (isUnsure ? "put_unsure" : null);
  return (
    <>
      {why && <p className="note">{t(`respond.letter.${why}`, { round: round.round })}</p>}
      <Button
        className="main-button"
        aria-disabled={isHeld || cannot !== null}
        onPress={() => !isHeld && cannot === null && put()}
      >
        {t("respond.letter.put", { round: round.round })}
      </Button>
    </>
  );
}
