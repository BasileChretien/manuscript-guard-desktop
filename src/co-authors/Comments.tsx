// The comments of the co-authors, by whose they are: each word for word, with its place in the paper and
// what was replied in Word, and below it what the authors answer.

import { type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";
import { Checked } from "../panel/Checked.tsx";
import { PersonText } from "../quoted.tsx";
import { Words } from "../respond/Words.tsx";
import type { Comment, Commented } from "./comments.ts";
import { When } from "./shared.tsx";

/** What the engine says of one with no answer, which the page says in words of its own. */
const OPEN = "comment-unanswered";

/** A comment, and which of its record it is, from 1. */
export interface Placed {
  comment: Comment;
  place: number;
}

interface Given {
  records: readonly Commented[];
  /** The paper's folder. */
  folder: string;
  /** What stands below a comment: its answer. */
  children: (one: Placed, record: Commented) => ReactNode;
}

export function Comments({ records, folder, children }: Given) {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="their-comments">
      <h2 id="their-comments">{t("co_authors.comments.title")}</h2>
      {records.length === 0 ? (
        <p>{t("co_authors.comments.none")}</p>
      ) : (
        <>
          <p>{t("co_authors.comments.says")}</p>
          <p>{t("co_authors.comments.label")}</p>
        </>
      )}
      {records.map((record) => (
        <OneRecord key={record.file} record={record} folder={folder}>
          {(one) => children(one, record)}
        </OneRecord>
      ))}
    </section>
  );
}

interface RecordGiven {
  record: Commented;
  folder: string;
  children: (one: Placed) => ReactNode;
}

function OneRecord({ record, folder, children }: RecordGiven) {
  const { t } = useTranslation();
  const named = useId();
  const { commenter, document, filed_on: day, counts, raised, findings } = record;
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
        {raised.map((comment, at) => (
          // Two comments of one record can have one name.
          // biome-ignore lint/suspicious/noArrayIndexKey: the place is what tells them apart
          <li key={at} data-severity={comment.answered ? "info" : "fail"}>
            <OneComment comment={comment} folder={folder} />
            {children({ comment, place: at + 1 })}
          </li>
        ))}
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
