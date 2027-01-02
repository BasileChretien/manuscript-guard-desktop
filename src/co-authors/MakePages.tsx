// A page for each co-author, one file that they read and answer in: who gets one, the pages that are
// there, and what the engine says of them. The app sends none of them.

import { type FormEvent, useState } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { Files } from "../build/After.tsx";
import type { Documents } from "../build/build.ts";
import { inFolder } from "../commands/paths.ts";
import { Not } from "../panel/NotRun.tsx";
import { EngineText, PersonText } from "../quoted.tsx";
import type { CoAuthorsOf, State } from "./co-authors.ts";
import { Lines, When } from "./shared.tsx";
import { canHavePage, type Pages, type Person, type Standing, type Work } from "./told.ts";

interface Given {
  people: CoAuthorsOf;
  state: State;
  standing: Standing;
  documents: Documents;
}

export function MakePages({ people, state, standing, documents }: Given) {
  const { t } = useTranslation();
  const [isTried, setTried] = useState(false);
  const { doing, made, ticked } = state;
  const { chosen } = people;
  const can = standing.people.filter(canHavePage).map(({ by }) => by);
  const isAtWork = doing !== null && doing !== "reading";
  const isMissing = isTried && chosen.length === 0;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (isAtWork) return;
    setTried(chosen.length === 0);
    void people.make();
  };
  const tick = (name: string, isOn: boolean) =>
    people.tick(isOn ? [...ticked, name] : ticked.filter((one) => one !== name));
  return (
    <section aria-labelledby="pages-for-each">
      <h2 id="pages-for-each">{t("co_authors.pages.title")}</h2>
      <p>{t("co_authors.pages.says")}</p>
      <p>{t("co_authors.pages.sends")}</p>
      <p>{t("co_authors.pages.also")}</p>
      {can.length === 0 && <p className="note">{t("co_authors.pages.nobody")}</p>}
      {can.length > 0 && (
        <form onSubmit={submit} noValidate>
          <fieldset
            className="who-gets"
            aria-describedby={isMissing ? "who-gets-missing" : undefined}
          >
            <legend>{t("co_authors.pages.who")}</legend>
            {can.map((name) => (
              <label key={name}>
                <input
                  type="checkbox"
                  checked={ticked.includes(name)}
                  onChange={({ target }) => tick(name, target.checked)}
                />
                <PersonText>{name}</PersonText>
              </label>
            ))}
            {isMissing && (
              <p id="who-gets-missing" className="wrong">
                {t("co_authors.pages.none")}
              </p>
            )}
          </fieldset>
          <div className="buttons">
            <Button className="main-button" type="submit" aria-disabled={isAtWork}>
              {t("co_authors.pages.run")}
            </Button>
            <Button className="quiet-button" onPress={() => people.tick(can)}>
              {t("co_authors.pages.all")}
            </Button>
          </div>
        </form>
      )}
      {made && "failed" in made && <Not title={t("co_authors.pages.failed")} done={made.failed} />}
      {made && "pages" in made && <OfPages pages={made.pages} />}
      <There people={standing.people} root={people.root} documents={documents} />
    </section>
  );
}

/** The pages whose files are there now, to be sent. */
function There({
  people,
  root,
  documents,
}: Pick<Given, "documents"> & { people: readonly Person[]; root: string }) {
  const { t } = useTranslation();
  const files = people.flatMap(({ by, page }) =>
    page?.there
      ? [{ ...page, by, path: isWhole(page.file) ? page.file : inFolder(root, page.file) }]
      : [],
  );
  if (files.length === 0) return null;
  return (
    <Files
      title={t("co_authors.pages.there")}
      files={files.map((one) => ({ ...one, format: "html" }))}
      documents={documents}
    >
      {({ by, built_on, asks_now }) => (
        <>
          {t("co_authors.pages.for")} <PersonText>{by}</PersonText>
          <span className="said">
            {t("co_authors.pages.made_on")} <When at={built_on} />
          </span>
          {!asks_now && <span className="said">{t("co_authors.pages.old")}</span>}
        </>
      )}
    </Files>
  );
}

/** Whether the engine named it in full, as it does what is outside the project's folder. */
const isWhole = (file: string) => /^([a-z]:)?[\\/]/i.test(file);

/** What the engine says of the pages it was asked for. */
function OfPages({ pages: told }: { pages: Pages }) {
  const { t } = useTranslation();
  const { refused, pages, to, left_out: left, works, in_git: inGit, notes } = told;
  const isStopped = works.some((one) => one.stops);
  return (
    <div role={refused ? "alert" : undefined}>
      {refused && <p className="wrong">{t("co_authors.pages.failed")}</p>}
      {/* The engine's sentence on the works names each of them, as the list below does. */}
      {refused && !isStopped && (
        <p>
          <EngineText>{refused.says}</EngineText>
        </p>
      )}
      {pages.length > 0 && (
        <>
          <p>
            {t("co_authors.pages.made", { count: pages.length })}{" "}
            <PersonText>{pages.map(({ by }) => by).join(", ")}</PersonText>
          </p>
          <p>
            {to === null ? (
              t("co_authors.pages.to_nobody")
            ) : (
              <>
                {t("co_authors.pages.to")} <PersonText>{to}</PersonText>
              </>
            )}
          </p>
        </>
      )}
      {told.for_coauthors_only && <p className="note">{t("co_authors.pages.only")}</p>}
      {inGit.length > 0 && (
        <>
          <p className="wrong">{t("co_authors.pages.in_git")}</p>
          <Lines lines={inGit} />
        </>
      )}
      {left.map(({ by, why }, at) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: two authors can have one name
        <p key={at}>
          {t("co_authors.pages.left_out")} <PersonText>{by}</PersonText>
          <span className="said">
            <EngineText>{why}</EngineText>
          </span>
        </p>
      ))}
      {works.length > 0 && (
        <>
          <p>{t(isStopped ? "co_authors.pages.works_stop" : "co_authors.pages.works")}</p>
          <ul>
            {works
              .filter((one) => one.stops || !isStopped)
              .map((one) => (
                <OneWork key={one.key} work={one} />
              ))}
          </ul>
        </>
      )}
      <Lines lines={notes} />
    </div>
  );
}

function OneWork({ work: { key, state, link, items, save_as: saveAs } }: { work: Work }) {
  const { t } = useTranslation();
  return (
    <li>
      <PersonText>
        <strong>{key}</strong>
      </PersonText>{" "}
      <EngineText>{state}</EngineText> {t("co_authors.pages.items", { count: items })}
      {link !== null && (
        <span className="said">
          <PersonText>{link}</PersonText>
        </span>
      )}
      <span className="said">
        {t("co_authors.pages.save_as")} <PersonText>{saveAs}</PersonText>
      </span>
    </li>
  );
}
