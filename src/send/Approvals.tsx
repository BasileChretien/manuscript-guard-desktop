// What an approval is of, each author's, and where one gives theirs: the paper as it was built, and what
// the journal is given in the authors' names. A document of an earlier version is not what they approve.

import { useId } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { NotOpened, usePressed } from "../build/After.tsx";
import { calledIn, folderOf, inFolder, shown } from "../commands/paths.ts";
import { Not } from "../panel/NotRun.tsx";
import { EngineText, PersonText } from "../quoted.tsx";
import { AssentForm, NotGiven } from "./AssentForm.tsx";
import type { AssentGiven } from "./AssentLine.tsx";
import type { Approving, Author, Built } from "./assented.ts";
import { APPROVAL, type AssentState } from "./assents.ts";
import { Front } from "./Front.tsx";

type Given = Pick<AssentGiven, "assents" | "documents" | "build"> & { state: AssentState };

export function Approvals({ assents, state, documents, build }: Given) {
  const { t } = useTranslation();
  const id = useId();
  const { told, failed } = state.approvals;
  return (
    <section aria-labelledby={id} className="assent">
      <h3 id={id}>{t("send.assent.approvals.title")}</h3>
      {failed && <Not title={t("send.assent.approvals.failed")} done={failed} />}
      {failed && told && <p className="note">{t("project.old")}</p>}
      {told?.authors.length === 0 && (
        <p className="note">{t("send.assent.approvals.no_authors")}</p>
      )}
      {told && told.authors.length > 0 && (
        <>
          <ul aria-label={t("send.assent.approvals.authors")} className="assent-list">
            {told.authors.map((one, at) => {
              const isAlone = !sharesFile(one, told.authors);
              // biome-ignore lint/suspicious/noArrayIndexKey: two whom authors.yaml does not tell apart have one file
              return <OfAuthor key={`${one.file} ${at}`} author={one} isAlone={isAlone} />;
            })}
          </ul>
          {told.authors.some(isLeft) && (
            <Approve {...{ assents, state, documents, build, told, root: assents.root }} />
          )}
        </>
      )}
      <NotGiven of={APPROVAL} last={state.last} />
    </section>
  );
}

const isLeft = ({ state }: Author): boolean => state !== "approved";

/** Whether the engine keeps another author's approval in the same file, so that one would take the place of
 * the other. */
const sharesFile = (author: Author, all: readonly Author[]): boolean =>
  all.filter(({ file }) => file === author.file).length > 1;

const isOld = ({ version }: Built): boolean => version === "earlier";

/** Whether the manuscript itself is there, and can be of this version. */
const hasManuscript = (documents: readonly Built[]): boolean =>
  documents.some((one) => calledIn(one.file).startsWith("manuscript.") && !isOld(one));

/** Whether there is something to approve the paper by: its manuscript is built, and nothing that was built
 * is of an earlier version. No PDF says which version it is of, so one beside an old Word file is no better. */
const canBeRead = (documents: readonly Built[]): boolean =>
  hasManuscript(documents) && !documents.some(isOld);

function OfAuthor({ author, isAlone }: { author: Author; isAlone: boolean }) {
  const { t } = useTranslation();
  const { name, as, state, approved_on: on, note, findings } = author;
  const isTheirs = state === "approved" || state === "earlier";
  return (
    <li className="assent-item">
      <p>
        <span className="chip" data-stands={state}>
          {t(`send.assent.approvals.is.${state}`)}
        </span>{" "}
        <PersonText>{name}</PersonText>
        {isTheirs && on !== null && (
          <>
            {" "}
            {t("send.assent.approvals.on")} <EngineText>{on}</EngineText>
          </>
        )}
      </p>
      {isTheirs && note !== null && (
        <blockquote>
          <PersonText>{note}</PersonText>
        </blockquote>
      )}
      {state === "earlier" && <p>{t("send.assent.approvals.earlier")}</p>}
      {(state === "another" || state === "unread") &&
        findings.map(({ message }) => (
          <p key={message}>
            <EngineText>{message}</EngineText>
          </p>
        ))}
      {as === null && isLeft(author) && <p>{t("send.assent.approvals.unnamed")}</p>}
      {as !== null && isLeft(author) && !isAlone && <p>{t("send.assent.approvals.shared")}</p>}
    </li>
  );
}

function Approve({
  assents,
  state,
  documents,
  build,
  told,
  root,
}: Given & { told: Approving; root: string }) {
  const { t } = useTranslation();
  const { refused, press } = usePressed();
  const canRead = canBeRead(told.documents);
  // The engine lists what a build once made and none makes now, as the supplement of a paper without one.
  const isBuilt = hasManuscript(told.documents);
  return (
    <>
      <h4>{t("send.assent.approvals.read")}</h4>
      <ul aria-label={t("send.assent.approvals.documents")} className="assent-list">
        {told.documents.map(({ file, version }) => (
          <li key={file} className="assent-item">
            <p>
              <strong>
                <EngineText>{shown(file)}</EngineText>
              </strong>{" "}
              {t(`send.assent.approvals.version.${version}`)}
            </p>
            {version === "earlier" && isBuilt && (
              <>
                <p>{t("send.assent.approvals.left")}</p>
                <Button
                  className="quiet-button"
                  onPress={() => void press(documents.show, pathOf(root, file))}
                >
                  {t("build.show", { name: calledIn(file) })}
                </Button>
              </>
            )}
            {version !== "earlier" && (
              <Button
                className="quiet-button"
                onPress={() => void press(documents.open, pathOf(root, file))}
              >
                {t("send.assent.approvals.open", { name: calledIn(file) })}
              </Button>
            )}
          </li>
        ))}
      </ul>
      <NotOpened refused={refused} />
      {!isBuilt && <p className="note">{t("send.assent.approvals.not_built")}</p>}
      {!(canRead && told.documents.some(({ version }) => version === "current")) && (
        <div className="buttons">
          <Button className="quiet-button" onPress={build}>
            {t("send.assent.approvals.build")}
          </Button>
        </div>
      )}
      <h4>{t("send.assent.approvals.front")}</h4>
      <Front front={told.front} />
      {canRead && (
        <AssentForm
          {...{ assents, state }}
          of={APPROVAL}
          called={t("send.assent.approvals.give")}
          who={told.authors.filter((one) => isLeft(one) && !sharesFile(one, told.authors))}
          button={t("send.assent.approvals.button")}
        />
      )}
    </>
  );
}

/** Where a document is that the engine names from the project's folder, or whole where it is elsewhere. */
const pathOf = (root: string, file: string): string =>
  folderOf(file) === null ? inFolder(root, file) : shown(file);
