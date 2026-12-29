// The page where the reviewers are answered: each round of review, its points by reviewer, and what the
// checks found beside the point it is about. It shows what the round's note says, and writes nothing.

import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { ProgressBar } from "react-aria-components/ProgressBar";
import { ToggleButton } from "react-aria-components/ToggleButton";
import { ToggleButtonGroup } from "react-aria-components/ToggleButtonGroup";
import { useTranslation } from "react-i18next";
import { Card } from "../card.tsx";
import type { Entries } from "../commands/form.ts";
import type { Capabilities, Command } from "../engine/capabilities.ts";
import { Failed } from "../project/Failed.tsx";
import { PersonText } from "../quoted.tsx";
import { OneRound } from "./OneRound.tsx";
import { COMMAND, type Rounds, type RoundsState } from "./rounds.ts";
import type { Told } from "./told.ts";

interface Given {
  rounds: Rounds;
  capabilities: Capabilities;
  /** The project's own folder. */
  root: string;
  /** Whether nothing tells the app that a file in it has changed. */
  isUnwatched: boolean;
  /** Leads to the project. */
  back: () => void;
  /** Opens a tool, with this filled in where something is. */
  open: (command: Command, filled?: Entries) => void;
}

export function AnswerScreen({ rounds, capabilities, root, isUnwatched, back, open }: Given) {
  const { t } = useTranslation();
  const state = useSyncExternalStore(rounds.subscribe, () => rounds.state);
  useEffect(() => {
    rounds.enter(root);
    return () => rounds.leave();
  }, [rounds, root]);
  const { told, doing, old, failed } = state;
  return (
    <Card title={t("respond.title")} focused>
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
      </div>
      {failed && <Failed says={t("respond.failed")} {...failed} />}
      {told && old && <p className="note">{t("project.old")}</p>}
      {told?.isComplete && <p>{t("respond.complete")}</p>}
      {told?.rounds.length === 0 && <NoRound capabilities={capabilities} open={open} />}
      {told && told.rounds.length > 0 && (
        <Shown told={told} root={root} capabilities={capabilities} open={open} />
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

function NoRound({ capabilities, open }: Pick<Given, "capabilities" | "open">) {
  const { t } = useTranslation();
  const command = capabilities.commands.find((one) => one.name === COMMAND);
  return (
    <>
      <p>{t("respond.none")}</p>
      {command && (
        <Button className="main-button" onPress={() => open(command, { open: true })}>
          {t("respond.open", { command: command.name })}
        </Button>
      )}
    </>
  );
}

/** The last round, or the one that the person chose. */
function Shown({ told: { rounds }, ...given }: { told: Told } & Pick<Given, Passed>) {
  const { t } = useTranslation();
  const [chosen, setChosen] = useState<number | null>(null);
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
          onSelectionChange={(keys) => setChosen(Number([...keys][0]))}
        >
          {rounds.map(({ round }) => (
            <ToggleButton key={round} id={round} className="quiet-button">
              {t("respond.round", { round })}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      )}
      <OneRound key={at.round} round={at} {...given} />
    </>
  );
}
type Passed = "root" | "capabilities" | "open";
