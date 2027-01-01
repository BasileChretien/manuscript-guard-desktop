// The page where the paper is written: the files of its text, and the one that is open. What is typed
// is in the file once the person saves it, and the page always says whether it is.

import { type ReactNode, useEffect, useEffectEvent, useState, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { Card } from "../card.tsx";
import type { Capabilities, Command } from "../engine/capabilities.ts";
import type { Failure } from "../engine/texts.ts";
import type { ProjectState } from "../project/project.ts";
import { EngineText, PersonText } from "../quoted.tsx";
import { FilesOfText } from "./FilesOfText.tsx";
import { KeptVersions } from "./KeptVersions.tsx";
import { CopyElsewhere } from "./NotSaved.tsx";
import type { OpenText } from "./open-text.ts";
import { TextOnScreen } from "./TextOnScreen.tsx";
import type { Writing } from "./writing.ts";

/** What the person came to the text for. */
export interface CameFor {
  /** The way back there: what its button says, and where it leads. */
  back: string;
  to: () => void;
  /** What is to be said of it before the text. */
  first?: ReactNode;
  /** Shows it beside this text. */
  show: (text: OpenText, open: Given["open"]) => ReactNode;
}

export interface Given {
  writing: Writing;
  /** The project, and its own folder. */
  project: ProjectState;
  root: string;
  capabilities: Capabilities;
  /** The code of the statement on AI, where the person comes to put it in the text. */
  statement: string | null;
  /** Leads to the project. */
  back: () => void;
  /** Opens a tool, to work in this project. */
  open: (command: Command) => void;
  cameFor?: CameFor | null;
}

export function WriteScreen({
  writing,
  project,
  root,
  capabilities,
  statement,
  back,
  open,
  cameFor = null,
}: Given) {
  const { t } = useTranslation();
  const paper = writing.of(root);
  useSyncExternalStore(writing.subscribe, writing.changes);
  const { files, failed, at, opening, unopened } = paper.state;
  // A file the person went to by its name takes the focus to its text, and the first one does not.
  const [chosen, setChosen] = useState<string | null>(null);
  /** Whether they come for words of a text, which then has the focus. */
  const [isLed] = useState(() => paper.state.at?.isLed ?? false);
  /** Still to be put, in whichever file they go to. */
  const [toPut, setToPut] = useState(statement);
  useEffect(() => {
    writing.enter(root);
    void paper.enter();
  }, [writing, paper, root]);
  const press = useEffectEvent((event: KeyboardEvent) => {
    // The text itself hears it first, and says so.
    if (!isSave(event) || event.defaultPrevented) return;
    event.preventDefault();
    if (!document.querySelector("[role=alertdialog]")) void at?.save();
  });
  useEffect(() => {
    const hear = (event: KeyboardEvent) => press(event);
    document.addEventListener("keydown", hear);
    return () => document.removeEventListener("keydown", hear);
  }, []);
  const leave = (to: () => void) => {
    writing.on = null;
    to();
  };
  const its = files?.files.find((one) => one.file === at?.of.file);
  const given = {
    live: writing.live,
    part: its?.part ?? null,
    ...{ project, root, capabilities },
    open: (command: Command) => leave(() => open(command)),
  };
  return (
    <Card title={t("write.title")} focused={!isLed}>
      <p>
        <PersonText>{root}</PersonText>
      </p>
      <div className="buttons">
        {cameFor && (
          <Button className="quiet-button" onPress={() => leave(cameFor.to)}>
            {cameFor.back}
          </Button>
        )}
        <Button className="quiet-button" onPress={() => leave(back)}>
          {t("write.back")}
        </Button>
      </div>
      {cameFor?.first}
      {failed && <Why says={t("write.failed.files")} why={failed} />}
      {files?.files.length === 0 && <p>{t("write.none")}</p>}
      <div className="write">
        {files && (
          <FilesOfText
            files={files}
            gone={paper.gone.map((one) => one.of.file)}
            at={opening ?? at?.of.file ?? null}
            unsaved={paper.unsaved}
            open={(file) => {
              setChosen(file);
              void paper.open(file);
            }}
          />
        )}
        <div className="write-text">
          {/* The button that had the focus goes, and the text takes it. */}
          {opening !== null && (
            <CopyElsewhere writing={writing} decided={() => setChosen(opening)} />
          )}
          <p role="status" className="status">
            {opening !== null && t("write.opening")}
            {files === null && failed === null && t("write.listing")}
          </p>
          {unopened && (
            <Why says={t("write.failed.open", { file: unopened.file })} why={unopened.why} />
          )}
          {at && (
            <TextOnScreen
              key={at.of.file}
              text={at}
              hasUnsaved={paper.unsaved.length > 0}
              namedBy={its?.namedBy ?? null}
              close={() => void paper.close(at)}
              look={() => paper.look()}
              focused={chosen === at.of.file}
              beside={cameFor?.show(at, given.open) ?? null}
              given={given}
              statement={
                toPut === null
                  ? null
                  : { code: toPut, held: () => paper.holding(toPut), done: () => setToPut(null) }
              }
            />
          )}
        </div>
      </div>
      <KeptVersions paper={paper} />
    </Card>
  );
}

/** Ctrl+S, also where the keyboard writes other letters than ours. */
function isSave({ key, code, ctrlKey, metaKey, altKey, shiftKey }: KeyboardEvent): boolean {
  if (altKey || shiftKey || !(ctrlKey || metaKey)) return false;
  return key.toLowerCase() === "s" || (key > "\u007f" && code === "KeyS");
}

/** What the engine did not do, and why. */
export function Why({
  says,
  why,
}: {
  says: string;
  why: Failure | { kind: "held"; said: string };
}) {
  const { t } = useTranslation();
  return (
    <div role="alert">
      <p className="wrong">{says}</p>
      {"said" in why ? (
        <p>
          <EngineText>{why.said}</EngineText>
        </p>
      ) : (
        <p>{t(`write.why.${why.kind}`)}</p>
      )}
    </div>
  );
}
