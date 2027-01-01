// The comments of the co-authors, by whose they are: each word for word, with its place in the paper and
// what was replied in Word, and below it what the authors answer.

import { useId, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { Doing } from "../commands/InUse.tsx";
import { type Answering, AnswerPoint, LeftTyped, NotSaved } from "../panel/AnswerPoint.tsx";
import { Checked } from "../panel/Checked.tsx";
import type { Comment, Commented } from "../panel/comments.ts";
import { Not } from "../panel/NotRun.tsx";
import { Answered } from "../panel/OnePoint.tsx";
import { answerablesOf, placedIn, type Told } from "../panel/told.ts";
import { readOf } from "../panel/wrote.ts";
import { PersonText } from "../quoted.tsx";
import { Words } from "../respond/Words.tsx";
import type { Reviews } from "./co-authors.ts";
import { When } from "./shared.tsx";

/** What the engine says of one with no answer, which the page says in words of its own. */
const OPEN = "comment-unanswered";

interface Given {
  reviews: Reviews;
  /** The paper's folder. */
  folder: string;
  /** Whether the engine puts on record what came back, in which there can be comments. */
  isRecording: boolean;
}

export function Comments({ reviews, folder, isRecording }: Given) {
  const { t } = useTranslation();
  const { wrote, answers } = reviews;
  const state = useSyncExternalStore(wrote.subscribe, () => wrote.state);
  const isHeld = useHeld(reviews);
  const { doing, waitsFor, told, failed } = readOf(state, folder);
  return (
    <section aria-labelledby="their-comments">
      <h2 id="their-comments">{t("co_authors.comments.title")}</h2>
      <p role="status" className="status">
        {doing && <Doing says={t("co_authors.comments.reading")} waitsFor={waitsFor} />}
      </p>
      {failed && <Not title={t("co_authors.comments.failed")} done={failed} />}
      {failed && told && <p className="note">{t("wrote.old")}</p>}
      {reviews.busy && <p className="note">{t("co_authors.comments.panel_runs")}</p>}
      {told && <Records {...{ told, answers, folder }} held={isHeld || isRecording} />}
    </section>
  );
}

/** Whether the engine does something for the panel, which an answer waits for. */
function useHeld(reviews: Reviews): boolean {
  const { models, wrote, answers, who, readings } = reviews;
  const isHeld = () => reviews.held;
  useSyncExternalStore(models.subscribe, isHeld);
  useSyncExternalStore(wrote.subscribe, isHeld);
  useSyncExternalStore(answers.subscribe, isHeld);
  useSyncExternalStore(who.subscribe, isHeld);
  useSyncExternalStore(readings.subscribe, isHeld);
  return useSyncExternalStore(reviews.subscribe, isHeld);
}

function Records({ told, ...answering }: { told: Told } & Answering) {
  const { t } = useTranslation();
  const { comments, findings } = told;
  // A record that cannot be read is in no list but this one. What is said of a round is the panel's page's.
  const ofRecords = findings.filter(({ code }) => code.startsWith("comments-"));
  return (
    <>
      <Checked
        findings={ofRecords}
        folder={answering.folder}
        label={t("co_authors.comments.checked_all")}
      />
      <NotSaved
        {...answering}
        points={comments.flatMap((one) => placedIn(one))}
        context="comment"
      />
      <LeftTyped {...answering} points={answerablesOf(told)} />
      {comments.length === 0 ? (
        ofRecords.length === 0 && <p>{t("co_authors.comments.none")}</p>
      ) : (
        <>
          <p>{t("co_authors.comments.says")}</p>
          <p>{t("co_authors.comments.label")}</p>
        </>
      )}
      {comments.map((record) => (
        <OneRecord key={record.file} record={record} {...answering} />
      ))}
    </>
  );
}

function OneRecord({ record, ...answering }: { record: Commented } & Answering) {
  const { t } = useTranslation();
  const named = useId();
  const { commenter, document, filed_on: day, counts, findings } = record;
  const { folder } = answering;
  return (
    <>
      <h3 id={named}>
        <PersonText>{commenter}</PersonText>
      </h3>
      <p>
        {t(`co_authors.comments.in.${document}`)}{" "}
        {t("co_authors.comments.count", { count: counts.raised, open: counts.open })}
      </p>
      <p className="where">
        {t("co_authors.comments.filed")} <When at={day} />
      </p>
      <Checked findings={findings} folder={folder} label={t("co_authors.comments.checked")} />
      <ul className="findings" aria-labelledby={named}>
        {placedIn(record).map((one) => {
          const { raised: comment, place } = one;
          const { answered, answer, paragraph } = comment;
          return (
            // Two comments of one record can have one name.
            <li key={place} data-severity={answered ? "info" : "fail"}>
              <OneComment comment={comment} folder={folder} />
              {answer && <Answered answer={answer} />}
              <AnswerPoint
                point={one}
                standing={paragraph === "as-filed" ? "stands" : null}
                context="comment"
                {...answering}
              />
            </li>
          );
        })}
      </ul>
    </>
  );
}

function OneComment({ comment, folder }: { comment: Comment; folder: string }) {
  const { t } = useTranslation();
  const { severity, finding, date, answered, on_the_page: isFromPage, findings } = comment;
  return (
    <>
      <p className="chips">
        <span className="chip" data-severity={answered ? "info" : "fail"}>
          {t(answered ? "wrote.answered" : "wrote.unanswered")}
        </span>
        {severity !== "comment" && <span className="chip">{t(`wrote.severity.${severity}`)}</span>}
        {date !== null && (
          <span className="from">
            <When at={date} />
          </span>
        )}
      </p>
      {finding === "" ? <p>{t("co_authors.comments.no_words")}</p> : <Words>{finding}</Words>}
      {isFromPage && <p>{t("co_authors.comments.from_page")}</p>}
      <Where comment={comment} />
      <InWord comment={comment} />
      <Checked
        findings={findings.filter(({ code }) => code !== OPEN)}
        folder={folder}
        label={t("co_authors.comments.checked_one")}
      />
    </>
  );
}

/** What it was made on, where that is now, and whether it is still as it was. */
function Where({ comment: { anchored, block, at, paragraph } }: { comment: Comment }) {
  const { t } = useTranslation();
  return (
    <>
      {anchored === "" ? (
        <p>{t(`co_authors.comments.at_point.${block}`)}</p>
      ) : (
        <>
          <p>{t("co_authors.comments.on_words")}</p>
          <Words>{anchored}</Words>
        </>
      )}
      {at ? (
        <p className="where">
          {t("co_authors.comments.stands_in")} <PersonText>{at.file}</PersonText>{" "}
          {t("findings.line", { line: at.line })}
        </p>
      ) : (
        <p>{t("co_authors.comments.nowhere")}</p>
      )}
      {paragraph === "changed" && <p>{t("co_authors.comments.changed")}</p>}
      {paragraph === "not-known" && <p>{t("co_authors.comments.changed_unknown")}</p>}
    </>
  );
}

/** What was done with it in Word, none of which is an answer. */
function InWord({ comment }: { comment: Comment }) {
  const { t } = useTranslation();
  const { resolved_in_word: isResolved, replies } = comment;
  const label = t("co_authors.comments.replies");
  return (
    <>
      {replies.length > 0 && (
        <>
          <p>{label}</p>
          <ul aria-label={label}>
            {replies.map(({ by, date, text }, at) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: one person can reply twice alike
              <li key={at}>
                <PersonText>{by}</PersonText>
                {date !== null && (
                  <span className="said">
                    <When at={date} />
                  </span>
                )}
                <Words>{text}</Words>
              </li>
            ))}
          </ul>
        </>
      )}
      {isResolved && <p>{t("co_authors.comments.resolved")}</p>}
    </>
  );
}
