// Where the checking of each co-author stands: their page, what came back, their comments and whether they
// approved the paper as it is; then what they did not confirm, and what counts for nothing now.

import { useTranslation } from "react-i18next";
import { EngineText, PersonText } from "../quoted.tsx";
import { Words } from "../respond/Words.tsx";
import { Lines, Says, When } from "./shared.tsx";
import { ANSWERS, type Approval, type Person, type Recorded, type Standing } from "./told.ts";

interface Given {
  standing: Standing;
  approvals: readonly Approval[] | null;
}

export function Stands({ standing, approvals }: Given) {
  const { t } = useTranslation();
  const { counts, people, flags, disagreements, unread_comments: unread, notes } = standing;
  return (
    <section aria-labelledby="where-each-stands">
      <h2 id="where-each-stands">{t("co_authors.stands.title")}</h2>
      {counts && (
        <p>
          {t("co_authors.stands.items", { count: counts.items })}{" "}
          {t("co_authors.stands.outstanding", { count: counts.outstanding })}
          {counts.already > 0 && ` ${t("co_authors.stands.already", { count: counts.already })}`}
        </p>
      )}
      {approvals === null && <p className="note">{t("co_authors.stands.approvals_unknown")}</p>}
      <ul className="on-record" aria-label={t("co_authors.stands.title")}>
        {people.map((one) => (
          <OnePerson
            key={one.by}
            of={one}
            approval={approvals?.filter(({ name }) => name === one.by) ?? []}
          />
        ))}
      </ul>
      {unread.length > 0 && (
        <>
          <p className="wrong">{t("co_authors.stands.unread")}</p>
          <Lines lines={unread} />
        </>
      )}
      {flags.length > 0 && (
        <>
          <h3>{t("co_authors.flags")}</h3>
          <Answers answers={flags} label={t("co_authors.flags")} />
        </>
      )}
      {disagreements.length > 0 && (
        <>
          <h3>{t("co_authors.disagree")}</h3>
          <ul aria-label={t("co_authors.disagree")}>
            {disagreements.map(({ id, title, answers }) => (
              <li key={id}>
                <PersonText>{title}</PersonText>
                <Answers answers={answers} label={null} />
              </li>
            ))}
          </ul>
        </>
      )}
      <ForNothing standing={standing} />
      <Lines lines={notes} />
    </section>
  );
}

function OnePerson({ of, approval }: { of: Person; approval: readonly Approval[] }) {
  const { t } = useTranslation();
  const { by, author, why, page, answers, not_from_a_page: claimed, comments } = of;
  const given = ANSWERS.filter((one) => answers[one] > 0);
  const [whose, another] = approval;
  return (
    <li className="one-record">
      <p>
        <PersonText>
          <strong>{by}</strong>
        </PersonText>
      </p>
      {!author && <p>{t("co_authors.file.not_author")}</p>}
      {author && why !== null && (
        <p className="wrong">
          <EngineText>{why}</EngineText>
        </p>
      )}
      <p>
        {page ? (
          <>
            {t("co_authors.stands.page")} <When at={page.built_on} />
            {page.there === false && (
              <span className="said">{t("co_authors.stands.page_gone")}</span>
            )}
            {page.there === null && (
              <span className="said">{t("co_authors.stands.page_away")}</span>
            )}
            {!page.asks_now && <span className="said">{t("co_authors.pages.old")}</span>}
          </>
        ) : (
          t("co_authors.stands.page_none")
        )}
      </p>
      <p>
        {given.length === 0
          ? t("co_authors.stands.answers_none")
          : [
              t("co_authors.stands.answers"),
              ...given.map((one) => t(`co_authors.count.${one}`, { count: answers[one] })),
            ].join(" ")}
        {claimed > 0 && (
          <span className="said">{t("co_authors.stands.claimed", { count: claimed })}</span>
        )}
      </p>
      {comments.filed > 0 && (
        <p>
          {t("co_authors.stands.comments", { count: comments.filed })}{" "}
          {t("co_authors.stands.open", { count: comments.open })}
        </p>
      )}
      {/* Two authors of one name have an approval each, and nothing here tells which is whose. */}
      {whose && !another && (
        <p>
          {t(`co_authors.approval.${whose.state}`)}
          {whose.approved_on !== null && (
            <>
              {" ("}
              <When at={whose.approved_on} />
              {")"}
            </>
          )}
          {whose.came_by !== null && <span className="said">{t("co_authors.stands.by_page")}</span>}
        </p>
      )}
    </li>
  );
}

function Answers({ answers, label }: { answers: readonly Recorded[]; label: string | null }) {
  const { t } = useTranslation();
  return (
    <ul className="findings" aria-label={label ?? undefined}>
      {answers.map(({ by, title, status, note, from_page: isFromPage }, at) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: one person can have answered one thing twice
        <li key={at} data-severity={status === "ok" ? undefined : "fail"}>
          {label !== null && (
            <p>
              <PersonText>{title}</PersonText>
            </p>
          )}
          <p>
            <Says status={status} />
            <span className="said">
              {t("co_authors.stands.by")} <PersonText>{by}</PersonText>
            </span>
            {!isFromPage && <span className="said">{t("co_authors.stands.claims")}</span>}
          </p>
          {note !== "" && <Words>{note}</Words>}
        </li>
      ))}
    </ul>
  );
}

/** The answers that count for nothing now, by why. */
function ForNothing({ standing }: Pick<Given, "standing">) {
  const { t } = useTranslation();
  const kinds = (["changed", "earlier", "gone"] as const).filter((one) => standing[one].length > 0);
  if (kinds.length === 0) return null;
  const count = kinds.reduce((sum, one) => sum + standing[one].length, 0);
  return (
    <details>
      <summary>{t("co_authors.for_nothing.title", { count })}</summary>
      {kinds.map((one) => (
        <div key={one}>
          <p>{t(`co_authors.for_nothing.${one}`)}</p>
          <Answers answers={standing[one]} label={t(`co_authors.for_nothing.${one}`)} />
        </div>
      ))}
    </details>
  );
}
