// The page where the paper is written, for who came to write the covering letter. What the journal asks of
// it stands beside it, with whether anything in it still stops the pack.

import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { Not } from "../panel/NotRun.tsx";
import type { Followed } from "../project/of-paper.ts";
import { EngineText } from "../quoted.tsx";
import type { OpenText } from "../write/open-text.ts";
import { type Given as OfPage, WriteScreen } from "../write/WriteScreen.tsx";
import { Asks, IsOld, Stands } from "./CoveringLine.tsx";
import { type CoveringOf, type CoveringState, standingOf } from "./covering.ts";

export function WriteLetter({
  letter,
  file,
  follows,
  toSend,
  ...page
}: {
  letter: CoveringOf;
  /** The letter, as the engine names it among the files of the text. */
  file: string;
  follows: Followed;
  /** Leads back to where the paper is sent. */
  toSend: () => void;
} & Omit<OfPage, "cameFor">) {
  const { t } = useTranslation();
  const { writing, root } = page;
  const paper = writing.of(root);
  /** Whether the files were listed since the person came. */
  const [isListed, setListed] = useState(false);
  const isMissing = useSyncExternalStore(paper.subscribe, () => paper.lacks(file));
  useEffect(() => letter.enter(follows), [letter, follows]);
  useEffect(() => {
    // The files are listed first: one that was just begun is not known yet.
    void paper.look().then(() => {
      setListed(true);
      return paper.open(file);
    });
  }, [paper, file]);
  return (
    <WriteScreen
      {...page}
      cameFor={{
        back: t("send.letter.back"),
        to: toSend,
        first: isListed && isMissing && (
          <div role="alert">
            <p className="wrong">{t("send.letter.not_open")}</p>
            <p>{t("send.letter.not_open_why")}</p>
          </div>
        ),
        show: (text) => (text.of.file === file ? <Beside letter={letter} text={text} /> : null),
      }}
    />
  );
}

/** What is said of this letter. The engine speaks of the letter of the next submission alone, which can be
 * another one by now. */
function Beside({ letter, text }: { letter: CoveringOf; text: OpenText }) {
  const { t } = useTranslation();
  const state = useSyncExternalStore(letter.subscribe, () => letter.state);
  const isUnsaved = useSyncExternalStore(text.subscribe, () => text.state.unsaved);
  const stands = standingOf(state);
  const isIts = state.told === null || state.told.letter?.file === text.of.file;
  return (
    <section
      className="asked"
      aria-label={t("send.letter.title")}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: with no focus the keyboard cannot scroll it
      tabIndex={0}
    >
      {isIts ? (
        <>
          <Stands state={state} />
          {state.failed && <Not title={t("send.letter.failed")} done={state.failed} />}
          {stands.kind === "left" && <p>{t("send.letter.below")}</p>}
          {isUnsaved && <p className="note">{t("send.letter.unsaved")}</p>}
          <Asks asks={state.told?.asks ?? []} level="h3" />
        </>
      ) : (
        <OfAnother state={state} />
      )}
    </section>
  );
}

/** What is said beside a letter that the engine does not speak of. */
function OfAnother({ state }: { state: CoveringState }) {
  const { t } = useTranslation();
  const { told, failed } = state;
  return (
    <>
      {failed ? <p className="note">{t("project.old")}</p> : <IsOld state={state} />}
      {told?.letter ? (
        <p>{t("send.letter.another")}</p>
      ) : (
        <p>
          {t("send.letter.no_next")} <EngineText>{told?.none}</EngineText>
        </p>
      )}
      {failed && <Not title={t("send.letter.failed")} done={failed} />}
    </>
  );
}
