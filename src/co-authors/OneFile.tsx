// A file that came back: whose it is and how far that can be trusted, how many answers it has, and each
// that the person should see before they say yes. All its words are the co-author's.

import { useId } from "react";
import { useTranslation } from "react-i18next";
import { calledIn } from "../commands/paths.ts";
import { EngineText, PersonText } from "../quoted.tsx";
import { Words } from "../respond/Words.tsx";
import { Lines, Says, When } from "./shared.tsx";
import {
  ANSWERS,
  type ApprovalGiven,
  answerIn,
  type Filing,
  type Given,
  isOlder,
  isOnRecord,
  type Returned,
  toSee,
} from "./told.ts";

/** `isRecorded`: the person has said yes, so nothing in it waits to be looked at. */
export function OneFile({ of, isRecorded }: { of: Returned; isRecorded: boolean }) {
  const { t } = useTranslation();
  const { file, answers, counts, comments, approval, screened } = of;
  const id = useId();
  const see = isRecorded ? [] : toSee(of);
  const odd = answers.filter(({ status }) => answerIn(status) === null).length;
  const parts = ANSWERS.map((one) => ({
    one,
    count: answers.filter(({ status }) => status === one).length,
  })).filter(({ count }) => count > 0);
  return (
    <article className="returned" aria-labelledby={id}>
      <h4 id={id}>
        <PersonText>{calledIn(file)}</PersonText>
      </h4>
      <Whose of={of} />
      {screened.said.length > 0 && (
        <>
          <p className="wrong">{t("co_authors.file.hidden")}</p>
          <Lines lines={screened.said} />
        </>
      )}
      <p>
        {t("co_authors.file.answers", { count: answers.length })}{" "}
        {parts.map(({ one, count }) => t(`co_authors.count.${one}`, { count })).join(" ")}
        {odd > 0 && ` ${t("co_authors.count.other", { count: odd })}`}
      </p>
      {counts.already > 0 && <p>{t("co_authors.file.already", { count: counts.already })}</p>}
      {see.length > 0 && (
        <>
          <p>{t("co_authors.file.see")}</p>
          <ul className="findings" aria-label={t("co_authors.file.see")}>
            {see.map((one, at) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: a file changed by hand can have one twice
              <li key={`${one.id} ${at}`} data-severity={one.status === "ok" ? undefined : "fail"}>
                <OneAnswer of={one} />
              </li>
            ))}
          </ul>
        </>
      )}
      {comments.map((one) => (
        <Notes key={one.file} of={one} isRecorded={isRecorded} />
      ))}
      {approval && <Approves of={approval} isRecorded={isRecorded} />}
    </article>
  );
}

/** Whose it is, by the page it came from or by its own word alone. */
function Whose({
  of: { by, says_by: named, author, orcid_differs: differs, page },
}: {
  of: Returned;
}) {
  const { t } = useTranslation();
  return (
    <>
      {page ? (
        <p>
          {t("co_authors.file.page")} <PersonText>{page.built_for}</PersonText>
          <span className="said">
            {t("co_authors.pages.made_on")} <When at={page.built_on} />
          </span>
          <span className="said">{t("co_authors.file.held")}</span>
        </p>
      ) : (
        <p className="note">
          <strong>{t("co_authors.file.claims")}</strong> {t("co_authors.file.name")}{" "}
          <PersonText>{named}</PersonText>
        </p>
      )}
      {by !== named && (
        <p>
          {t("co_authors.file.under")} <PersonText>{by}</PersonText>
        </p>
      )}
      {!author && !differs && <p className="note">{t("co_authors.file.not_author")}</p>}
      {differs && <p className="note">{t("co_authors.file.orcid")}</p>}
      {page && !page.asks_now && <p>{t("co_authors.file.old")}</p>}
    </>
  );
}

function OneAnswer({ of }: { of: Given }) {
  const { t } = useTranslation();
  const { title, status, note, became, why, replaces } = of;
  return (
    <>
      <p>
        <PersonText>{title}</PersonText>
      </p>
      <p>
        <Says status={status} />
      </p>
      {note !== "" && <Words>{note}</Words>}
      {became !== "counts" && (
        <p>
          {t(
            became === "not-recorded"
              ? "co_authors.file.not_recorded"
              : "co_authors.file.for_nothing",
          )}{" "}
          <EngineText>{why}</EngineText>
        </p>
      )}
      {replaces && (
        <>
          <p>
            {t("co_authors.file.replaces")} <Says status={replaces.status} />
            {replaces.at !== null && (
              <>
                {" ("}
                <When at={replaces.at} />
                {")"}
              </>
            )}
          </p>
          {replaces.note !== "" && <Words>{replaces.note}</Words>}
          {isOlder(of) && <p className="wrong">{t("co_authors.file.older")}</p>}
        </>
      )}
    </>
  );
}

/** Their notes on the paper, which go in a record of comments. */
function Notes({
  of: { refused, filed, already, reworded },
  isRecorded,
}: {
  of: Filing;
  isRecorded: boolean;
}) {
  const { t } = useTranslation();
  return (
    <>
      {refused !== null && (
        <p>
          <span className="wrong">{t("co_authors.notes.refused")}</span>{" "}
          <EngineText>{refused}</EngineText>
        </p>
      )}
      {filed.length > 0 && isRecorded && (
        <p>{t("co_authors.notes.kept", { count: filed.length })}</p>
      )}
      {filed.length > 0 && !isRecorded && (
        <>
          <p>{t("co_authors.notes.title", { count: filed.length })}</p>
          <ul
            className="findings"
            aria-label={t("co_authors.notes.title", { count: filed.length })}
          >
            {filed.map(({ id, anchored, text }) => (
              <li key={id}>
                {anchored !== "" && (
                  <p>
                    {t("co_authors.notes.on")} <PersonText>{anchored}</PersonText>
                  </p>
                )}
                <Words>{text}</Words>
              </li>
            ))}
          </ul>
        </>
      )}
      {already > 0 && <p>{t("co_authors.notes.already", { count: already })}</p>}
      {reworded.length > 0 && <p>{t("co_authors.notes.reworded", { count: reworded.length })}</p>}
    </>
  );
}

const AS_IT_BECAME = {
  approves: "as_it_is",
  earlier: "earlier",
  already: "already",
  stands: "stands",
  "not-recorded": "not_recorded",
} as const satisfies Record<ApprovalGiven["became"], string>;

/** Their approval of the paper. It stands apart, since a yes to what they answered is a yes to it too. */
function Approves({ of, isRecorded }: { of: ApprovalGiven; isRecorded: boolean }) {
  const { t } = useTranslation();
  const { at, became, why } = of;
  return (
    <div className="note">
      <p>
        <strong>{t("co_authors.approves.title")}</strong> {t("co_authors.approves.given")}{" "}
        <When at={at} />
      </p>
      <p>
        {t(`co_authors.approves.${AS_IT_BECAME[became]}`)}{" "}
        {isOnRecord(of) && t(`co_authors.approves.${isRecorded ? "on_record" : "yes"}`)}
        {why !== null && <EngineText>{why}</EngineText>}
      </p>
    </div>
  );
}
