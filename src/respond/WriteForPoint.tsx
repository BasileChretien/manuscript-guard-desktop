// The page where the paper is written, for who came to change it for a point of a reviewer. The point
// stands beside the text, and is read again each time a file of the project has changed.

import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import type { OpenText } from "../write/open-text.ts";
import { type Given as OfPage, WriteScreen } from "../write/WriteScreen.tsx";
import type { Given as ForFound } from "./Found.tsx";
import { OnePoint } from "./OnePoint.tsx";
import type { Rounds } from "./rounds.ts";
import { type At, isSpoiled, pointAt } from "./told.ts";

export function WriteForPoint({
  rounds,
  at,
  toPoint,
  ...page
}: {
  rounds: Rounds;
  at: At;
  /** Leads back to it. */
  toPoint: () => void;
} & Omit<OfPage, "cameFor">) {
  const { t } = useTranslation();
  const { root, capabilities } = page;
  useEffect(() => {
    rounds.enter(root);
    return () => rounds.leave();
  }, [rounds, root]);
  return (
    <WriteScreen
      {...page}
      cameFor={{
        back: t("respond.beside.back", { point: at.id }),
        to: toPoint,
        show: (text, open) => (
          <PointBeside rounds={rounds} at={at} text={text} {...{ root, capabilities, open }} />
        ),
      }}
    />
  );
}

function PointBeside({
  rounds,
  at,
  text,
  ...given
}: { rounds: Rounds; at: At; text: OpenText } & ForFound) {
  const { t } = useTranslation();
  const { told, old, failed } = useSyncExternalStore(rounds.subscribe, () => rounds.state);
  const isUnsaved = useSyncExternalStore(text.subscribe, () => text.state.unsaved);
  const isTyped = useSyncExternalStore(
    rounds.drafts.subscribe,
    () => rounds.drafts.of(at) !== null,
  );
  const its = pointAt(told, at);
  return (
    <section
      className="asked"
      aria-label={t("respond.beside.title")}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: with no focus the keyboard cannot scroll it
      tabIndex={0}
    >
      {told && !its && (
        <p>{t(isSpoiled(told, at) ? "respond.beside.unreadable" : "respond.beside.gone")}</p>
      )}
      {failed && <p className="note">{t("respond.beside.failed")}</p>}
      {old && !failed && <p className="note">{t("respond.beside.old")}</p>}
      {its && isUnsaved && <p className="note">{t("respond.beside.unsaved")}</p>}
      {its && isTyped && <p className="note">{t("respond.beside.typed")}</p>}
      {its && (
        <OnePoint
          at={its.point}
          copy={its.round.sent.isKept ? its.round.sent.folder : null}
          focused={false}
          inText={(words) => <InText text={text} words={words} />}
          {...given}
        />
      )}
    </section>
  );
}

/** What was found of these words, in the text as it was then. */
interface Led {
  words: string;
  text: string;
  place: ReturnType<OpenText["leadTo"]>;
}

/** Leads to words that the answer says the text has. */
function InText({ text, words }: { text: OpenText; words: string }) {
  const { t } = useTranslation();
  const now = useSyncExternalStore(text.subscribe, () => text.text);
  const [last, setLast] = useState<Led | null>(null);
  // It says nothing of other words, nor of a text that was changed since: at the latest once that is saved.
  const led = last?.words === words && last.text === now ? last : null;
  const lead = () => setLast({ words, text: text.text, place: text.leadTo(words) });
  return (
    <>
      <Button className="quiet-button" onPress={lead}>
        {t("respond.beside.show")}
      </Button>
      <p role="status">
        {led && !led.place && t("respond.beside.not_here")}
        {led?.place &&
          led.place.of > 1 &&
          t("respond.beside.led", { number: led.place.number, count: led.place.of })}
      </p>
    </>
  );
}
