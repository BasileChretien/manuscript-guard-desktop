// One point of a reader: the words of the paper it is about, what it says, what it asks for, and what
// was answered. The words are the reader's, and none of them is taken for the engine's or the app's.

import { useTranslation } from "react-i18next";
import { OutsideText, PersonText } from "../quoted.tsx";
import { type Answering, AnswerPoint } from "./AnswerPoint.tsx";
import { Checked } from "./Checked.tsx";
import {
  type Answer,
  type Looked,
  namedOf,
  type Point,
  type Raised,
  type Standing,
  standingOf,
} from "./told.ts";

/** What the engine says of a serious point with no answer, which the page says in words of its own. */
const OPEN = "open-major-finding";

export interface PointsGiven extends Answering {
  /** Whether the engine could look for a point's words in the paper as it is printed. */
  isPrinted: boolean;
}

/** How it is marked: a major point with no answer is what stops a submission. */
export const toneOf = ({ severity, answered }: Raised) =>
  severity === "major" && !answered ? "fail" : "info";

export function OnePoint({ point, isPrinted, ...answering }: { point: Point } & PointsGiven) {
  const { t } = useTranslation();
  const { raised, who, role, others } = point;
  const { severity, finding, quote, where, missing, ask, edits, answered, answer } = raised;
  const standing = standingOf(raised, isPrinted);
  // Once it has an answer, what the checks said before that waits to be read again.
  const isDue = !answered && raised.findings.some(({ code }) => code === OPEN);
  return (
    <>
      <p className="chips">
        <span className="chip" data-severity={toneOf(raised)}>
          {t(`wrote.severity.${severity}`)}
        </span>
        <span className="chip">{t(answered ? "wrote.answered" : "wrote.unanswered")}</span>
        <span className="from">
          <PersonText>{namedOf(role, who)}</PersonText>
        </span>
      </p>
      <p className="finding-says description">
        <OutsideText>{finding}</OutsideText>
      </p>
      {quote !== null && (
        <blockquote>
          <OutsideText>{quote}</OutsideText>
        </blockquote>
      )}
      {standing && <Stands standing={standing} {...raised} />}
      {where !== null && (
        <p className="where">
          {t("wrote.where")} <OutsideText>{where}</OutsideText>
        </p>
      )}
      {others.length > 0 && (
        <p>
          {t("wrote.others", { count: others.length })}{" "}
          <OutsideText>{others.join(", ")}</OutsideText>
        </p>
      )}
      {missing !== null && (
        <p>
          {t("wrote.left_out")} <OutsideText>{missing}</OutsideText>
        </p>
      )}
      {ask !== null && <p>{t(`wrote.asks.${ask}`)}</p>}
      {edits.length > 0 && <Edits edits={edits} />}
      {isDue && <p>{t("wrote.due")}</p>}
      {answer && <Answered answer={answer} />}
      <AnswerPoint point={point} standing={standing} {...answering} />
      <Checked
        findings={raised.findings.filter(({ code }) => code !== OPEN)}
        folder={answering.folder}
        label={t("wrote.checked_point")}
      />
    </>
  );
}

/** Whether the words it is about are in the paper, and where they stand, or stood. */
function Stands({ standing, filed, today }: { standing: Standing; filed: Looked; today: Looked }) {
  const { t } = useTranslation();
  const isThere = today.quote === "found";
  const places = new Set(
    (isThere ? today : filed).places?.map(({ label, file }) => `${label} (${file})`),
  );
  return (
    <>
      {standing !== "stands" && <p>{t(`wrote.standing.${standing}`)}</p>}
      {places.size > 0 && (
        <p className="where">
          {t(isThere ? "wrote.stands_in" : "wrote.stood_in")}{" "}
          <PersonText>{[...places].join("; ")}</PersonText>
        </p>
      )}
    </>
  );
}

function Edits({ edits }: { edits: readonly { old: string; new: string }[] }) {
  const { t } = useTranslation();
  return (
    <>
      <p>{t("wrote.edits")}</p>
      <ul className="parts">
        {edits.map((one) => (
          <li key={`${one.old} ${one.new}`}>
            {t("wrote.edit_old")} <OutsideText>{one.old}</OutsideText>
            <br />
            {t("wrote.edit_new")} <OutsideText>{one.new}</OutsideText>
          </li>
        ))}
      </ul>
    </>
  );
}

export function Answered({ answer }: { answer: Answer }) {
  const { t } = useTranslation();
  const { resolution, resolved_on: day, overridden, overridden_by: by } = answer;
  return (
    <>
      {resolution !== null && (
        <p className="description">
          {t("wrote.done")} <PersonText>{resolution}</PersonText>
        </p>
      )}
      {day !== null && (
        <p className="where">
          {t("wrote.done_on")} <PersonText>{day}</PersonText>
        </p>
      )}
      {overridden !== null && (
        <p className="description">
          {t("wrote.left")} <PersonText>{overridden}</PersonText>
        </p>
      )}
      {overridden !== null && (
        <p>
          {by === null ? (
            t("wrote.left_by_nobody")
          ) : (
            <>
              {t("wrote.left_by")} <PersonText>{by}</PersonText>
            </>
          )}
        </p>
      )}
    </>
  );
}
