// What the readers of the panel wrote, round by round, the last one first: who read and what they made
// of the paper, each point with the words it is about, and what the checks say of the round.

import { type ReactNode, useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { Doing } from "../commands/InUse.tsx";
import { EngineText, OutsideText, PersonText } from "../quoted.tsx";
import { LeftTyped, NotSaved } from "./AnswerPoint.tsx";
import { OfRound, type Worded } from "./Asked.tsx";
import type { Answers } from "./answers.ts";
import { Checked } from "./Checked.tsx";
import { Not } from "./NotRun.tsx";
import { OnePoint, type PointsGiven, toneOf } from "./OnePoint.tsx";
import {
  awaited,
  lacksOf,
  namedOf,
  type Point,
  pointsOf,
  type Round,
  roleOf,
  SEVERITIES,
  type Told,
} from "./told.ts";
import type { Wrote as Store } from "./wrote.ts";

interface Given {
  wrote: Store;
  answers: Answers;
  worded: Worded;
  /** The paper's folder, as the person has typed it. */
  folder: string;
  /** Whether the engine does something else for the panel. */
  held: boolean;
  show: () => void;
  /** Asks what would be sent to those of this round who have not read. */
  ask: (round: number) => void;
}

export function Wrote({ wrote, answers, worded, folder, held, show, ask }: Given) {
  const { t } = useTranslation();
  const state = useSyncExternalStore(wrote.subscribe, () => wrote.state);
  // What was read of another paper is not shown for this one.
  const { doing, waitsFor, told, failed } = state.folder === folder ? state : NOTHING;
  const [came] = useState({ again: told !== null && !held });
  useEffect(() => {
    // The paper can have changed while the person was elsewhere.
    if (came.again) void wrote.look(folder);
    came.again = false;
  }, [came, wrote, folder]);
  return (
    <section aria-labelledby="wrote">
      <h2 id="wrote">{t("wrote.title")}</h2>
      <p>{t("wrote.says")}</p>
      <div className="buttons">
        <Button className="quiet-button" aria-disabled={held} onPress={() => !held && show()}>
          {t(told ? "wrote.again" : "wrote.show")}
        </Button>
      </div>
      <p role="status" className="status">
        {doing && <Doing says={t("wrote.reading")} waitsFor={waitsFor} />}
        {!doing && told && t("wrote.read", { count: told.rounds.length })}
      </p>
      {failed && <Not title={t("wrote.failed")} done={failed} />}
      {failed && told && <p className="note">{t("wrote.old")}</p>}
      {told && <Rounds {...{ told, answers, worded, folder, held, ask }} />}
    </section>
  );
}

const NOTHING = { doing: false, waitsFor: null, told: null, failed: null };

type Shown = Pick<Given, "answers" | "worded" | "folder" | "held" | "ask">;

function Rounds({ told, ...given }: { told: Told } & Shown) {
  const { t } = useTranslation();
  const { rounds, rounds_required: required, rounds_complete: complete, not_printed: why } = told;
  const [last, ...before] = rounds.toReversed();
  const one = (round: Round) => <OneRound round={round} isPrinted={why === null} {...given} />;
  return (
    <>
      <p>{t("wrote.rounds", { required, complete })}</p>
      <p>{t("wrote.rounds_say")}</p>
      {why !== null && (
        <p className="note">
          {t("wrote.not_printed")} <EngineText>{why}</EngineText>
        </p>
      )}
      <Checked findings={told.findings} folder={given.folder} label={t("wrote.checked_review")} />
      <NotSaved {...given} points={rounds.flatMap(pointsOf)} />
      <LeftTyped {...given} points={rounds.flatMap(pointsOf)} />
      {last && (
        <>
          <h3>{t("wrote.round", { round: last.round })}</h3>
          {pointsOf(last).length > 0 && <p className="note">{t("wrote.answer.before")}</p>}
          {one(last)}
        </>
      )}
      {before.map((round) => (
        <Part
          key={round.file}
          isOpen={hasBack(given, pointsOf(round))}
          summary={
            <>
              {t("wrote.before", { round: round.round })} <Count points={pointsOf(round)} />
            </>
          }
        >
          {one(round)}
        </Part>
      ))}
    </>
  );
}

/** Whether one of these has words that were typed before the app was closed. */
const hasBack = (
  { answers, folder }: Pick<Given, "answers" | "folder">,
  points: readonly Point[],
): boolean => points.some(({ mark }) => answers.isBack(folder, mark));

interface PartGiven {
  summary: ReactNode;
  /** Whether it is open as it comes. After that it is as the person has it. */
  isOpen: boolean;
  children: ReactNode;
}

function Part({ summary, isOpen, children }: PartGiven) {
  const [isFirst] = useState(isOpen);
  return (
    <details open={isFirst}>
      <summary>{summary}</summary>
      {children}
    </details>
  );
}

function OneRound({ round, isPrinted, ask, ...answering }: OneGiven) {
  const { t } = useTranslation();
  const { file, readable, opened_on: day, outdated, findings } = round;
  const points = pointsOf(round);
  const ofReadings = round.reviewers.flatMap((one) =>
    one.readings.flatMap((each) => each.findings),
  );
  return (
    <div className="panel-round">
      <p className="where">
        {t("wrote.file")} <PersonText>{file}</PersonText>
        {day !== null && (
          <>
            {" "}
            {t("wrote.opened")} <PersonText>{day}</PersonText>
          </>
        )}
      </p>
      {!readable && <p className="wrong">{t("wrote.unreadable")}</p>}
      {outdated && <Behind round={round} />}
      <Readers round={round} />
      <Missing round={round} held={answering.held} ask={ask} />
      <Checked
        findings={[...findings, ...ofReadings]}
        folder={answering.folder}
        label={t("wrote.checked_round")}
      />
      {readable && (
        <>
          <h4>{t("wrote.points")}</h4>
          <p>
            <Count points={points} />
          </p>
          <OfRound round={round} {...answering} />
          <Points points={points} isPrinted={isPrinted} {...answering} />
        </>
      )}
    </div>
  );
}

/** That a round does not cover the paper as it is now, and why, as far as the engine says it. */
function Behind({ round }: { round: Round }) {
  const { t } = useTranslation();
  const { superseded_by: later } = round;
  const { isChanged, isUncovered } = lacksOf(round);
  return (
    <p className="note">
      {isChanged && `${t("wrote.changed")} `}
      {isUncovered && `${t("wrote.uncovered")} `}
      {later === null ? t("wrote.outdated") : t("wrote.superseded", { round: later })}
    </p>
  );
}

interface OneGiven extends Shown {
  round: Round;
  isPrinted: boolean;
}

function Count({ points }: { points: readonly Point[] }) {
  const { t } = useTranslation();
  const open = points.filter(({ raised }) => !raised.answered).length;
  return <span>{t("wrote.count", { count: points.length, open })}</span>;
}

/** Who has read, and what each made of the paper. */
function Readers({ round }: { round: Round }) {
  const { t } = useTranslation();
  const all = round.reviewers.flatMap((reviewer) =>
    reviewer.readings.map((reading) => ({ reading, role: roleOf(reviewer) })),
  );
  if (all.length === 0) return null;
  return (
    <>
      <h4>{t("wrote.readers")}</h4>
      <ul>
        {all.map(({ reading: { who, verdict, reviewed_on: day, summary }, role }) => (
          <li key={`${role} ${who}`}>
            <PersonText>{namedOf(role, who)}</PersonText>
            <br />
            {t("wrote.verdict")} <strong>{t(`wrote.verdicts.${verdict}`)}</strong>
            <br />
            <span className="where">
              {t("wrote.read_on")} <PersonText>{day}</PersonText>
            </span>
            {summary !== null && (
              <details>
                <summary>{t("wrote.summary")}</summary>
                <p className="description">
                  <OutsideText>{summary}</OutsideText>
                </p>
              </details>
            )}
          </li>
        ))}
      </ul>
      <p>{t("wrote.verdict_says")}</p>
    </>
  );
}

/** Those of whom no reading counts, and what to do about it. */
function Missing({ round, held, ask }: { round: Round } & Pick<Given, "held" | "ask">) {
  const { t } = useTranslation();
  const missing = awaited(round);
  if (missing.length === 0) return null;
  return (
    <div className="note">
      <p>{t("wrote.missing")}</p>
      <ul>
        {missing.map(({ reader, role }) => (
          <li key={`${role} ${reader}`}>
            <PersonText>{reader === null ? role : namedOf(role, reader)}</PersonText>
            {reader === null && ` ${t("wrote.anybody")}`}
          </li>
        ))}
      </ul>
      <Button
        className="quiet-button"
        aria-disabled={held}
        onPress={() => !held && ask(round.round)}
      >
        {t("wrote.ask")}
      </Button>
      <p className="after">{t("wrote.ask_says")}</p>
    </div>
  );
}

/** The points by how serious they are. The most serious are open, and the others wait, unless words that
 * were typed before are among them. */
function Points({ points, ...given }: { points: readonly Point[] } & PointsGiven) {
  const { t } = useTranslation();
  const groups = SEVERITIES.map((severity) => ({
    severity,
    among: points.filter(({ raised }) => raised.severity === severity),
  })).filter(({ among }) => among.length > 0);
  return groups.map(({ severity, among }, at) => (
    <Part
      key={severity}
      isOpen={at === 0 || hasBack(given, among)}
      summary={
        <>
          {t(`wrote.severities.${severity}`)} <Count points={among} />
        </>
      }
    >
      <ul className="findings">
        {among.map((point) => (
          <li key={point.key} data-severity={toneOf(point.raised)}>
            <OnePoint point={point} {...given} />
          </li>
        ))}
      </ul>
    </Part>
  ));
}
