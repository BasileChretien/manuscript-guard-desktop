// The page where the reviewers are answered: each round of review, its points by reviewer, and what the
// checks found beside the point it is about. It shows what the round's note says. The engine writes in one
// where the person opens it, or gives it what was sent.

import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { ProgressBar } from "react-aria-components/ProgressBar";
import { ToggleButton } from "react-aria-components/ToggleButton";
import { ToggleButtonGroup } from "react-aria-components/ToggleButtonGroup";
import { useTranslation } from "react-i18next";
import type { UseOfAi } from "../ai-use/ai-use.ts";
import { Card } from "../card.tsx";
import type { Entries } from "../commands/form.ts";
import type { Capabilities, Command } from "../engine/capabilities.ts";
import { Failed } from "../project/Failed.tsx";
import { PersonText } from "../quoted.tsx";
import type { Choose } from "../shell/choose.ts";
import { type Asking, commandsOf, useForgetting } from "./asking.tsx";
import { Ending, type EndingGiven } from "./Ending.tsx";
import { LetterFromJournal } from "./LetterFromJournal.tsx";
import { NewRound } from "./NewRound.tsx";
import { NotSaved } from "./NotSaved.tsx";
import { OneRound } from "./OneRound.tsx";
import type { Rounds, RoundsState } from "./rounds.ts";
import { type At, pointAt, type Told } from "./told.ts";

interface Given extends EndingGiven {
  rounds: Rounds;
  capabilities: Capabilities;
  choose: Choose;
  use: UseOfAi;
  /** The project's own folder. */
  root: string;
  /** The same as the person named it when they opened it. */
  named: string;
  /** Whether nothing tells the app that a file in it has changed. */
  isUnwatched: boolean;
  /** The point the person comes back to, from the text. */
  from: At | null;
  /** Leads to the text, to change it for this point. */
  toText: (at: At) => void;
  /** Leads to the project. */
  back: () => void;
  /** Opens a tool, with this filled in where something is. */
  open: (command: Command, filled?: Entries) => void;
}

export function AnswerScreen({
  rounds,
  capabilities,
  builds,
  text,
  write,
  choose,
  use,
  root,
  named,
  isUnwatched,
  from,
  toText,
  back,
  open,
}: Given) {
  const { t } = useTranslation();
  const { sent } = rounds;
  const [command, sign] = commandsOf(capabilities);
  const isUnsaved = useSyncExternalStore(text.subscribe, () => text.unsaved.length > 0);
  /** Whether the person asks for one more round. */
  const [isAsked, setAsked] = useState(false);
  /** The round they chose, where it is not the last. */
  const [chosen, setChosen] = useState<number | null>(from?.round ?? null);
  // The point they come back to, where it is still there. It is where the round opens, until they go to
  // another round.
  const [came] = useState(() => (from && pointAt(rounds.state.told, from) ? from : null));
  const [start, setStart] = useState(came);
  /** Counts the times they go to a point from below, so that each leads there. */
  const [visit, setVisit] = useState(0);
  const state = useSyncExternalStore(rounds.subscribe, () => rounds.state);
  useEffect(() => {
    rounds.enter(root);
    return () => rounds.leave();
  }, [rounds, root]);
  useForgetting(sent, command);
  useForgetting(sent, sign);
  const { told, doing, old, failed } = state;
  const asking = command && { command, sign, use, sent, choose, root, named, capabilities, open };
  const isFirst = told?.rounds.length === 0;
  const goTo = (round: number | null) => {
    setChosen(round);
    setStart(null);
  };
  const toPoint = (at: At) => {
    goTo(at.round);
    setStart(at);
    setVisit(visit + 1);
  };
  const opened = () => {
    setAsked(false);
    goTo(null);
  };
  return (
    <Card title={t("respond.title")} focused={came === null}>
      <p>{t("respond.says")}</p>
      <p>
        <PersonText>{root}</PersonText>
      </p>
      <Now state={state} isUnwatched={isUnwatched} />
      <div className="buttons">
        <Button className="quiet-button" onPress={() => rounds.look()} aria-disabled={doing}>
          {t("respond.look")}
        </Button>
        <Button className="quiet-button" onPress={back}>
          {t("respond.back")}
        </Button>
        {told && !isFirst && (
          <Button
            className="quiet-button"
            aria-expanded={isAsked}
            onPress={() => {
              // How the last one went is not said of the next.
              if (command) sent.forget(command);
              setAsked(!isAsked);
            }}
          >
            {t("respond.new.title")}
          </Button>
        )}
      </div>
      {failed && <Failed says={t("respond.failed")} {...failed} />}
      {told && old && <p className="note">{t("project.old")}</p>}
      {told?.isComplete && <p>{t("respond.complete")}</p>}
      {isFirst && <p>{t("respond.none")}</p>}
      {told && asking && (
        <>
          <NewRound
            asking={asking}
            isAsked={isFirst || isAsked}
            isFirst={isFirst}
            held={old ? t(failed ? "respond.new.unread" : "respond.new.waits") : null}
            isUnsaved={isUnsaved}
            opened={opened}
          />
          <LetterFromJournal
            letter={rounds.letter}
            round={told.rounds.at(-1) ?? null}
            waits={old || doing ? (failed ? "put_again" : "put_waits") : null}
            choose={choose}
          />
          <Shown
            told={told}
            chosen={chosen}
            choose={goTo}
            asking={asking}
            drafts={rounds.drafts}
            from={start?.key ?? null}
            visit={visit}
            toText={toText}
          />
          <NotSaved drafts={rounds.drafts} told={told} />
          <Ending told={told} toPoint={toPoint} {...{ asking, builds, text, write }} />
        </>
      )}
    </Card>
  );
}

/** What the app does with the rounds at this moment. */
function Now({ state, isUnwatched }: { state: RoundsState; isUnwatched: boolean }) {
  const { t } = useTranslation();
  const { doing, waiting, told, old, failed } = state;
  const does = doing && t(waiting ? "respond.waiting" : "respond.reading");
  const now = old ? "respond.changed" : "respond.still";
  const follows = isUnwatched ? "respond.unwatched" : now;
  return (
    <>
      {does && (
        <ProgressBar className="progress" isIndeterminate aria-label={does}>
          <div className="progress-fill" />
        </ProgressBar>
      )}
      <p role="status" className="status">
        {does || (told && !failed && t(follows))}
      </p>
    </>
  );
}

/** The last round, or the one that the person chose. */
function Shown({
  told: { rounds },
  chosen,
  choose,
  asking,
  drafts,
  from,
  visit,
  toText,
}: {
  told: Told;
  chosen: number | null;
  choose: (round: number) => void;
  asking: Asking;
  drafts: Rounds["drafts"];
  from: string | null;
  visit: number;
  toText: Given["toText"];
}) {
  const { t } = useTranslation();
  const at = rounds.find((one) => one.round === chosen) ?? rounds.at(-1);
  if (!at) return null;
  return (
    <>
      {rounds.length > 1 && (
        <ToggleButtonGroup
          className="choices"
          aria-label={t("respond.which")}
          disallowEmptySelection
          selectedKeys={[at.round]}
          onSelectionChange={(keys) => choose(Number([...keys][0]))}
        >
          {rounds.map(({ round }) => (
            <ToggleButton key={round} id={round} className="quiet-button">
              {t("respond.round", { round })}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      )}
      <OneRound
        key={`${at.round} ${visit}`}
        round={at}
        asking={asking}
        drafts={drafts}
        from={from}
        toText={toText}
      />
    </>
  );
}
