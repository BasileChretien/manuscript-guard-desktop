// The page where the paper is written, for who came to change it for a point of a reviewer. The point
// stands beside the text, and is read again each time a file of the project has changed.

import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import type { UseOfAi } from "../ai-use/ai-use.ts";
import type { Command } from "../engine/capabilities.ts";
import type { Choose } from "../shell/choose.ts";
import type { OpenText } from "../write/open-text.ts";
import { type Given as OfPage, WriteScreen } from "../write/WriteScreen.tsx";
import { type Asking, commandsOf, useForgetting } from "./asking.tsx";
import { ClaimFromText } from "./ClaimFromText.tsx";
import type { Given as ForFound } from "./Found.tsx";
import { OnePoint } from "./OnePoint.tsx";
import type { Rounds } from "./rounds.ts";
import { type At, isSpoiled, pointAt } from "./told.ts";

export function WriteForPoint({
  rounds,
  at,
  toPoint,
  choose,
  use,
  named,
  ...page
}: {
  rounds: Rounds;
  at: At;
  choose: Choose;
  use: UseOfAi;
  /** The project's folder as the person named it. */
  named: string;
  /** Leads back to it. */
  toPoint: () => void;
} & Omit<OfPage, "cameFor">) {
  const { t } = useTranslation();
  const { root, capabilities } = page;
  useEffect(() => {
    rounds.enter(root);
    return () => rounds.leave();
  }, [rounds, root]);
  const { sent } = rounds;
  const [command, sign] = commandsOf(capabilities);
  useForgetting(sent, command);
  useForgetting(sent, sign);
  const asks = (open: (tool: Command) => void): Asking | undefined =>
    command && { command, sign, use, sent, choose, root, named, capabilities, open };
  return (
    <WriteScreen
      {...page}
      cameFor={{
        back: t("respond.beside.back", { point: at.id }),
        to: toPoint,
        show: (text, open) => (
          <PointBeside {...{ rounds, at, text, root, capabilities, open }} asking={asks(open)} />
        ),
      }}
    />
  );
}

function PointBeside({
  rounds,
  at,
  text,
  asking,
  ...given
}: { rounds: Rounds; at: At; text: OpenText; asking: Asking | undefined } & ForFound) {
  const { t } = useTranslation();
  const { told, old, failed } = useSyncExternalStore(rounds.subscribe, () => rounds.state);
  const isUnsaved = useSyncExternalStore(text.subscribe, () => text.state.unsaved);
  const isTyped = useSyncExternalStore(
    rounds.drafts.subscribe,
    () => rounds.drafts.of(at) !== null,
  );
  const its = pointAt(told, at);
  const writing = asking && its && { asking, drafts: rounds.drafts, round: its.round };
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
      {its && writing && <ClaimFromText {...{ writing, text }} at={its.point} />}
      {its && (
        <OnePoint
          at={its.point}
          copy={its.round.sent.isKept ? its.round.sent.folder : null}
          focused={false}
          inText={(words) => <InText text={text} words={words} />}
          {...(writing && { writing })}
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
