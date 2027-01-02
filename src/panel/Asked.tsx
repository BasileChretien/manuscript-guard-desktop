// The wordings that a point asks for. One that can be put in the text is shown in its paragraph, struck
// through and underlined, and the person takes it or refuses it there. Of every other the page says why it
// is not.

import { useEffect, useId, useRef, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { NotGiven } from "../assistant/NotGiven.tsx";
import { Change, Differences, NotDone, Report, Shows } from "../assistant/Proposed.tsx";
import { piecesOf, type Taking, wordsOf } from "../assistant/proposals.ts";
import { TextInput } from "../commands/FieldInput.tsx";
import { samePath } from "../commands/paths.ts";
import type { Spot } from "../engine/suggested.ts";
import { EngineText, OutsideText, PersonText } from "../quoted.tsx";
import { shortOf } from "./AnswerPoint.tsx";
import { type Point, pointsOf, type Round } from "./told.ts";
import { isWhich, type Shown, type Went, type Which, type Wordings } from "./wordings.ts";

export interface Worded {
  wordings: Wordings;
  /** Whether the paper is the project that is open. */
  isOpen: boolean;
  /** Leads to where its text is written, and opens the project for that where it is not. */
  write: () => void;
}

interface Given {
  worded: Worded;
  /** The paper's folder, as the person has typed it. */
  folder: string;
  /** Whether the engine does something else for the panel. */
  held: boolean;
}

/** What there is to say of the wordings of a round, above its points. */
export function OfRound({ round, worded: { wordings }, folder }: Given & { round: Round }) {
  const { t } = useTranslation();
  const state = useSyncExternalStore(wordings.subscribe, () => wordings.state);
  if (pointsOf(round).every(({ raised }) => raised.edits.length === 0)) return null;
  const isHere = state.round === round.round;
  const look = (says: string) => (
    <Button
      className="quiet-button"
      aria-disabled={wordings.busy}
      onPress={() => void wordings.ask(folder, round.round)}
    >
      {says}
    </Button>
  );
  return (
    <div>
      <p>{t("wording.says")}</p>
      {!isHere && look(t("wording.look"))}
      <p role="status" className="status">
        {isHere && state.asking && t("wording.looking")}
      </p>
      {isHere && state.failed && (
        <>
          <NotGiven title={t("wording.failed")} got={state.failed} />
          {look(t("wording.look_again"))}
        </>
      )}
      {isHere && state.leftOut.length > 0 && (
        <div className="note">
          <p>{t("wording.left_out")}</p>
          <ul>
            {state.leftOut.map(({ record, why }) => (
              <li key={record}>
                <PersonText>{record}</PersonText> {t(`wording.unread.${why}`)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** The wordings of one point. */
export function AskedFor({ point, ...given }: Given & { point: Point }) {
  const { t } = useTranslation();
  const { record, place, raised } = point;
  return (
    <>
      <p>{t("wrote.edits")}</p>
      <ul className="parts">
        {raised.edits.map((edit, at) => {
          const which = { record: record.file, point: place, edit: at + 1 };
          return (
            <li key={`${which.edit} ${edit.old} ${edit.new}`}>
              <One edit={edit} which={which} {...given} />
            </li>
          );
        })}
      </ul>
    </>
  );
}

interface OneGiven extends Given {
  edit: { old: string; new: string };
  which: Which;
}

function One({ edit, which, ...given }: OneGiven) {
  const { t } = useTranslation();
  const { worded, folder } = given;
  const { wordings, isOpen, write } = worded;
  const { doing, last } = useSyncExternalStore(wordings.subscribe, () => wordings.state);
  const isIts = (of: { folder: string; which: Which } | null): boolean =>
    of !== null && samePath(of.folder, folder) && isWhich(of.which, which);
  const shown = wordings.of(folder, which, edit);
  const came = last && isIts(last) ? last.went : null;
  // The point was answered since, or its answer was taken back.
  const isPast =
    came?.kind === "refused" && shown !== null && came.isWritten !== shown.wording.answered;
  const went = isPast ? null : came;
  const taking = shown?.taking ?? null;
  const box = useRef<HTMLDivElement>(null);
  const had = useRef(taking !== null);
  useEffect(() => {
    // What was pressed has gone with the change, and the focus with it.
    const isLost = had.current && taking === null && document.activeElement === document.body;
    if (isLost) box.current?.focus();
    had.current = taking !== null;
  }, [taking]);
  return (
    <>
      <div ref={box} role="status" className="answered" tabIndex={-1}>
        {doing && isIts(doing) && <p>{t(`wording.doing.${doing.as}`)}</p>}
        {went && went.kind !== "not-taken" && <p>{t(saysOf(went))}</p>}
      </div>
      {went?.kind === "taken" && (
        <Shows
          lead={() => wordings.text(folder).leadToMade(went.file, went.words)}
          says={t(isOpen ? "assistant.proposed.see" : "wording.see_and_open")}
          write={write}
        />
      )}
      {shown?.typed != null && (
        <div className="note typed">
          <p>{t("wording.typed")}</p>
          <blockquote dir="auto">
            <PersonText>{shown.typed}</PersonText>
          </blockquote>
        </div>
      )}
      {shown && taking ? (
        <InText {...{ shown, taking, which, went, ...given }} />
      ) : (
        <>
          <p>
            {t("wrote.edit_old")} <OutsideText>{edit.old}</OutsideText>
            <br />
            {t("wrote.edit_new")} <OutsideText>{edit.new}</OutsideText>
          </p>
          {shown && !isOver(went) && <WhyNot {...shown} />}
        </>
      )}
    </>
  );
}

/** Whether what came of the answer says already where the wording stands. */
const isOver = (went: Went | null): boolean => went?.kind === "taken" || went?.kind === "refused";

function saysOf(went: Exclude<Went, { kind: "not-taken" }>) {
  if (went.kind === "taken") return `wording.taken.${went.how}` as const;
  if (went.kind !== "refused") return `wording.${went.kind}` as const;
  return went.isWritten ? "wording.refused_in_answer" : "wording.refused";
}

/** Why one is not there to be taken. */
function WhyNot({ wording, isRefused }: Shown) {
  const { t } = useTranslation();
  const { state, why, answered, spots } = wording;
  if (state === "no-place") {
    return (
      <>
        <p>
          {t("wording.no_place")} <EngineText>{why}</EngineText>
        </p>
        <Spots spots={spots} />
      </>
    );
  }
  if (state === "reads-so") {
    return (
      <>
        <p>
          {t("wording.reads_so")} {!answered && t("wording.still_open")}
        </p>
        <Spots spots={spots} />
      </>
    );
  }
  if (isRefused && !answered) return <p>{t("wording.refused")}</p>;
  return (
    <>
      <p>{t(answered ? "wording.decided" : "wording.not_offered")}</p>
      <Spots spots={spots} />
    </>
  );
}

function Spots({ spots }: { spots: readonly Spot[] }) {
  const { t } = useTranslation();
  if (spots.length === 0) return null;
  return (
    <ul className="where">
      {spots.map(({ file, line, section }, at) => (
        // Two can stand in one line.
        // biome-ignore lint/suspicious/noArrayIndexKey: they are as the engine lists them, and have no state
        <li key={at}>
          <PersonText>{file}</PersonText> {t("wording.line", { line })}{" "}
          {section !== null && <PersonText>{section}</PersonText>}
        </li>
      ))}
    </ul>
  );
}

interface InTextGiven extends Given {
  shown: Shown;
  taking: Taking;
  which: Which;
  went: Went | null;
}

/** One in its paragraph, with the person's answers to it. */
function InText({ shown, taking, which, went, worded, folder, held }: InTextGiven) {
  const { t } = useTranslation();
  const title = useId();
  const { wordings, isOpen, write } = worded;
  const { proposal, own } = taking;
  const { file, section, report, passage } = proposal;
  const text = wordings.text(folder);
  const isUnsaved = useSyncExternalStore(text.subscribe, () => text.unsaved.includes(file));
  const isHeld = held || wordings.busy || wordings.state.asking;
  const named = { words: shortOf(wordsOf(taking)) };
  return (
    <article className="change" aria-labelledby={title}>
      <h5 id={title}>
        <PersonText>{file}</PersonText> {section !== null && <PersonText>{section}</PersonText>}
      </h5>
      {shown.wording.answered && <p className="note">{t("wording.added")}</p>}
      <Report findings={report.findings} folder={text.root} />
      <Change
        pieces={piecesOf(taking)}
        isOwn={own !== null}
        Theirs={OutsideText}
        around={shown.around}
      />
      {own === null ? (
        <Differences
          taking={taking}
          tick={(part, isTaken) => wordings.tick(which, part, isTaken)}
          isBusy={wordings.busy}
          Theirs={OutsideText}
        />
      ) : (
        <TextInput
          label={t("assistant.proposed.own")}
          help={t("wording.own_help")}
          wrong={null}
          long
          value={own}
          change={(words) => wordings.word(which, words)}
        />
      )}
      {isUnsaved && <p className="note">{t("assistant.proposed.unsaved")}</p>}
      {went?.kind === "not-taken" && <NotDone trouble={went.trouble} text={text} write={write} />}
      <div className="buttons">
        <Button
          className="main-button"
          aria-label={t(isUnsaved ? "wording.save_and_accept_for" : "wording.accept_for", named)}
          aria-disabled={isHeld}
          onPress={() => void wordings.take(which)}
        >
          {t(isUnsaved ? "assistant.proposed.save_and_accept" : "assistant.proposed.accept")}
        </Button>
        <Button
          className="quiet-button"
          aria-label={t("wording.refuse_for", named)}
          aria-disabled={isHeld}
          onPress={() => void wordings.refuse(which)}
        >
          {t("wording.refuse")}
        </Button>
        <Button
          className="quiet-button"
          aria-describedby={title}
          aria-disabled={wordings.busy}
          onPress={() => wordings.word(which, own === null ? wordsOf(taking) : null)}
        >
          {t(own === null ? "assistant.proposed.word" : "wording.unword")}
        </Button>
        <Shows
          lead={() => text.lead(file, passage)}
          says={t(isOpen ? "assistant.proposed.see" : "wording.see_and_open")}
          write={write}
        />
      </div>
    </article>
  );
}
