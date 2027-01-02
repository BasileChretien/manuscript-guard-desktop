// The project of a paper: opened from its folder, then what to do now and what the last check found,
// both of which follow its files.

import { type FormEvent, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { ProgressBar } from "react-aria-components/ProgressBar";
import { useTranslation } from "react-i18next";
import { AiUseScreen } from "../ai-use/AiUseScreen.tsx";
import type { AiUses } from "../ai-use/ai-use.ts";
import { AssistantScreen } from "../assistant/AssistantScreen.tsx";
import type { Assistant } from "../assistant/assistant.ts";
import { ToAnswer } from "../assistant/ToAnswer.tsx";
import { Box } from "../box.tsx";
import { IMPORT } from "../build/After.tsx";
import { BuildScreen } from "../build/BuildScreen.tsx";
import type { Builds } from "../build/build.ts";
import { Card } from "../card.tsx";
import { CoAuthorsScreen } from "../co-authors/CoAuthorsScreen.tsx";
import { type CoAuthors, checksIn } from "../co-authors/co-authors.ts";
import { PathInput } from "../commands/FieldInput.tsx";
import type { Entries } from "../commands/form.ts";
import { folderOf, pathFrom } from "../commands/paths.ts";
import { toolsOf } from "../engine/assistant.ts";
import type { Capabilities, Command } from "../engine/capabilities.ts";
import { Findings } from "../findings/Findings.tsx";
import { EngineText, OutsideText, PersonText } from "../quoted.tsx";
import { AnswerScreen } from "../respond/AnswerScreen.tsx";
import { COMMAND as ANSWERING, type Rounds } from "../respond/rounds.ts";
import type { At } from "../respond/told.ts";
import { WriteForPoint } from "../respond/WriteForPoint.tsx";
import { ChecklistLine } from "../send/ChecklistLine.tsx";
import { ChecklistScreen } from "../send/ChecklistScreen.tsx";
import { CoveringLine } from "../send/CoveringLine.tsx";
import { type ChecklistsOfPapers, canAnswer } from "../send/checklist.ts";
import { type CoveringLetters, canBegin } from "../send/covering.ts";
import { FigureScreen } from "../send/FigureScreen.tsx";
import { FiguresLine } from "../send/FiguresLine.tsx";
import { canLook, type FiguresOfPapers } from "../send/figures.ts";
import { SendScreen } from "../send/SendScreen.tsx";
import { WriteLetter } from "../send/WriteLetter.tsx";
import type { Providers } from "../settings/providers.ts";
import type { Choose } from "../shell/choose.ts";
import { NotSaved } from "../write/NotSaved.tsx";
import { WriteScreen } from "../write/WriteScreen.tsx";
import type { Writing } from "../write/writing.ts";
import { Failed } from "./Failed.tsx";
import type { Next } from "./next.ts";
import type { Project, ProjectState } from "./project.ts";
import { Recently } from "./Recently.tsx";
import type { Recent } from "./recent.ts";
import { ToDo } from "./ToDo.tsx";

interface Given {
  project: Project;
  /** Opens a project. */
  begin: (folder: string) => void;
  recent: Recent;
  capabilities: Capabilities;
  builds: Builds;
  aiUses: AiUses;
  coAuthors: CoAuthors;
  writing: Writing;
  assistant: Assistant;
  providers: Providers;
  rounds: Rounds;
  covering: CoveringLetters;
  figures: FiguresOfPapers;
  checklists: ChecklistsOfPapers;
  choose: Choose;
  /** Opens a tool, to work in this folder, with this filled in where something is. */
  open: (command: Command, folder: string, filled?: Entries) => void;
  /** Whether the person comes from a button that is no longer there. */
  focused: boolean;
  /** Whether the page comes back by itself, after the engine was lost. */
  back: boolean;
}

/** The pages of a project that is open, beside its first one. */
type Beside =
  | ("build" | "write" | "ai-use" | "assistant" | "answer" | "co-authors")
  | ("send" | "figure" | "checklist");

/** Where the person was as the engine stopped, to be led back to. */
function wasAt(writing: Writing, assistant: Assistant): Beside | null {
  if (assistant.here) return "assistant";
  return writing.on === null ? null : "write";
}

export function ProjectScreen({
  project,
  begin,
  recent,
  capabilities,
  builds,
  aiUses,
  coAuthors,
  writing,
  assistant,
  providers,
  rounds,
  covering,
  figures,
  checklists,
  choose,
  open,
  focused,
  back,
}: Given) {
  const state = useSyncExternalStore(project.subscribe, () => project.state);
  // The button that leaves a project goes with its page.
  const [came, setCame] = useState(focused);
  const [last, setLast] = useState("");
  // Who was writing or asking when the engine stopped is led back there.
  const [beside, setBeside] = useState<Beside | null>(back ? wasAt(writing, assistant) : null);
  /** The code of the statement on AI, which the person takes along to the text. */
  const [statement, setStatement] = useState<string | null>(null);
  /** The covering letter, where they went to the text to write it. */
  const [letter, setLetter] = useState<string | null>(null);
  /** The figure that they look at, by the engine's name of its file. */
  const [figure, setFigure] = useState<string | null>(null);
  /** The reporting guideline whose items they answer. */
  const [guideline, setGuideline] = useState<string | null>(null);
  const toText = (code: string | null = null) => {
    setStatement(code);
    setLetter(null);
    setBeside("write");
  };
  // The point of a reviewer that they went to the text for, until they are at the project again.
  const [point, setPoint] = useState<At | null>(null);
  useEffect(() => {
    // The engine stopped during a look, and the app is back because another one is ready.
    if (project.state.failed?.outcome.kind === "lost") project.look();
  }, [project]);
  if (state.folder === null) {
    return <Opening first={last} recent={recent} choose={choose} open={begin} focused={came} />;
  }
  const leave = () => {
    setCame(true);
    setLast(state.folder ?? "");
    project.leave();
  };
  const command = capabilities.commands.find((one) => one.name === "build");
  const declare = capabilities.commands.find((one) => one.name === "declare");
  const submit = capabilities.commands.find((one) => one.name === "submit");
  const root = state.next?.root ?? state.folder;
  const tools = toolsOf(capabilities);
  const toProject = () => {
    setCame(true);
    setBeside(null);
    setPoint(null);
  };
  if (beside === "write") {
    const page = {
      ...{ writing, project: state, root, capabilities, statement, back: toProject },
      open: (tool: Command) => open(tool, root),
    };
    if (letter !== null) {
      return (
        <WriteLetter
          {...page}
          letter={covering.of(root)}
          file={letter}
          follows={project}
          toSend={() => setBeside("send")}
        />
      );
    }
    if (point === null) return <WriteScreen {...page} />;
    return (
      <WriteForPoint
        {...{ ...page, rounds, choose }}
        use={aiUses.of(root)}
        named={state.folder}
        at={point}
        toPoint={() => setBeside("answer")}
      />
    );
  }
  if (beside === "assistant" && tools) {
    return (
      <AssistantScreen
        assistant={assistant}
        providers={providers}
        tools={tools}
        text={writing.of(root)}
        write={() => toText()}
        back={toProject}
      />
    );
  }
  if (beside === "build" && command) {
    return (
      <BuildScreen
        command={command}
        capabilities={capabilities}
        builds={builds}
        text={writing.of(root)}
        root={root}
        back={toProject}
        write={() => toText()}
        open={(tool, filled) => open(tool, root, filled)}
      />
    );
  }
  if (beside === "ai-use" && declare) {
    return (
      <AiUseScreen
        command={declare}
        use={aiUses.of(root)}
        project={project}
        back={toProject}
        write={toText}
      />
    );
  }
  if (beside === "answer") {
    return (
      <AnswerScreen
        rounds={rounds}
        capabilities={capabilities}
        builds={builds}
        text={writing.of(root)}
        write={() => toText()}
        choose={choose}
        use={aiUses.of(root)}
        root={root}
        named={state.folder}
        isUnwatched={state.unwatched !== null}
        from={point}
        toText={(at) => {
          setPoint(at);
          toText();
        }}
        back={toProject}
        open={(tool, filled) => open(tool, root, filled)}
      />
    );
  }
  if (beside === "co-authors") {
    return (
      <CoAuthorsScreen
        coAuthors={coAuthors}
        root={root}
        project={project}
        documents={builds.documents}
        choose={choose}
        importing={capabilities.commands.find((one) => one.name === IMPORT.name) ?? null}
        open={(tool, filled) => open(tool, root, filled)}
        back={toProject}
      />
    );
  }
  if (beside === "figure" && figure !== null) {
    return (
      <FigureScreen
        {...{ project, capabilities, figures: figures.of(root), text: writing.of(root) }}
        file={figure}
        documents={builds.documents}
        back={() => setBeside("send")}
      />
    );
  }
  if (beside === "checklist" && guideline !== null) {
    return (
      <ChecklistScreen
        {...{ project, capabilities, lists: checklists.of(root), text: writing.of(root) }}
        name={guideline}
        back={() => setBeside("send")}
      />
    );
  }
  if (beside === "send" && submit) {
    return (
      <SendScreen
        submit={submit}
        capabilities={capabilities}
        builds={builds}
        project={project}
        text={writing.of(root)}
        root={root}
        back={toProject}
        write={() => toText()}
        open={(tool, filled) => open(tool, root, filled)}
        figures={
          canLook(capabilities) && (
            <FiguresLine
              {...{ project, figures: figures.of(root) }}
              toFigure={(file) => {
                setFigure(file);
                setBeside("figure");
              }}
            />
          )
        }
        checklist={
          canAnswer(capabilities) && (
            <ChecklistLine
              {...{ project, capabilities, lists: checklists.of(root) }}
              toList={(name) => {
                setGuideline(name);
                setBeside("checklist");
              }}
              open={(tool, filled) => open(tool, root, filled)}
            />
          )
        }
        letter={
          canBegin(capabilities) && (
            <CoveringLine
              {...{ project, capabilities, letter: covering.of(root), text: writing.of(root) }}
              write={(file) => {
                toText();
                setLetter(file);
              }}
              open={(tool, filled) => open(tool, root, filled)}
            />
          )
        }
      />
    );
  }
  const answers = capabilities.commands.some((one) => one.name === ANSWERING);
  return (
    <Opened
      state={state}
      capabilities={capabilities}
      build={command ? () => setBeside("build") : null}
      aiUse={declare ? () => setBeside("ai-use") : null}
      write={() => toText()}
      ask={tools ? () => setBeside("assistant") : null}
      answer={answers ? () => setBeside("answer") : null}
      others={checksIn(capabilities) ? () => setBeside("co-authors") : null}
      send={submit ? () => setBeside("send") : null}
      assistant={assistant}
      writing={writing}
      look={() => project.look()}
      leave={leave}
      open={open}
      focused={came}
    />
  );
}

function Opening({
  first,
  recent,
  choose,
  open,
  focused,
}: {
  /** The folder that is proposed. */
  first: string;
  recent: Recent;
  choose: Choose;
  open: (folder: string) => void;
  focused: boolean;
}) {
  const { t } = useTranslation();
  const [typed, setTyped] = useState(first);
  const [tries, setTries] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  const folder = pathFrom(typed);
  const wrong = folder === "" ? "missing" : folderOf(folder) === null ? "not-whole" : null;
  useEffect(() => {
    if (tries > 0) form.current?.querySelector("input")?.focus();
  }, [tries]);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (wrong) setTries(tries + 1);
    else open(folder);
  };
  return (
    <Card title={t("project.open_title")} focused={focused}>
      <p>{t("project.says")}</p>
      <form ref={form} onSubmit={submit} noValidate>
        <PathInput
          label={t("project.folder")}
          name={t("project.folder")}
          help={t("project.folder_help")}
          value={typed}
          change={setTyped}
          choices={["folder"]}
          choose={choose}
          wrong={tries > 0 && wrong ? t(`wrong.${wrong}`) : null}
        />
        <Button className="main-button" type="submit">
          {t("project.open")}
        </Button>
      </form>
      <Recently recent={recent} open={open} />
    </Card>
  );
}

interface OpenedGiven {
  state: ProjectState;
  capabilities: Capabilities;
  /** Leads to where the paper is built. */
  build: (() => void) | null;
  /** Leads to how AI was used for it. */
  aiUse: (() => void) | null;
  /** Leads to where it is written. */
  write: () => void;
  /** Leads to the assistant, where the engine has one. */
  ask: (() => void) | null;
  /** Leads to where the reviewers are answered. */
  answer: (() => void) | null;
  /** Leads to the co-authors, where the engine can show what came back before it is recorded. */
  others: (() => void) | null;
  /** Leads to what a journal receives. */
  send: (() => void) | null;
  assistant: Assistant;
  writing: Writing;
  look: () => void;
  leave: () => void;
  open: Given["open"];
  focused: boolean;
}

function Opened({
  state,
  capabilities,
  build,
  aiUse,
  write,
  ask,
  answer,
  others,
  send,
  assistant,
  writing,
  look,
  leave,
  open,
  focused,
}: OpenedGiven) {
  const { t } = useTranslation();
  const { next, isProject, report, before, old, failed } = state;
  const root = next?.root ?? state.folder ?? "";
  const openHere = (command: Command) => open(command, root);
  const whole = next?.kind === "project";
  // What was said of a folder that was no project then is not said of the project it is now.
  const said = whole || !isProject ? next : null;
  return (
    <Card title={t("project.title")} focused={focused}>
      <p>
        <PersonText>{root}</PersonText>
      </p>
      <Now state={state} />
      {whole && <NotSaved writing={writing} root={root} write={write} />}
      {ask && <ToAnswer proposals={assistant.proposals} go={ask} />}
      <div className="buttons">
        {whole && (
          <Button className="main-button" onPress={write}>
            {t("write.title")}
          </Button>
        )}
        {whole && build && (
          <Button className="main-button" onPress={build}>
            {t("build.title")}
          </Button>
        )}
        {whole && aiUse && (
          <Button className="main-button" onPress={aiUse}>
            {t("ai_use.title")}
          </Button>
        )}
        {whole && ask && (
          <Button className="main-button" onPress={ask}>
            {t("assistant.title")}
          </Button>
        )}
        {whole && answer && (
          <Button className="main-button" onPress={answer}>
            {t("respond.title")}
          </Button>
        )}
        {whole && others && (
          <Button className="main-button" onPress={others}>
            {t("co_authors.title")}
          </Button>
        )}
        {whole && send && (
          <Button className="main-button" onPress={send}>
            {t("send.title")}
          </Button>
        )}
        <Button className="quiet-button" onPress={look} aria-disabled={state.doing !== null}>
          {t("project.look")}
        </Button>
        <Button className="quiet-button" onPress={leave}>
          {t("project.leave")}
        </Button>
      </div>
      {failed && <Failed says={t(`project.failed.${failed.command}`)} {...failed} />}
      {said && <What next={said} />}
      {said && (
        <ToDo
          next={said}
          commands={capabilities.commands}
          open={openHere}
          old={old.next ? <Old /> : null}
        />
      )}
      {isProject && report && (
        <Findings
          report={report}
          before={before}
          folder={root}
          capabilities={capabilities}
          tool="check"
          open={openHere}
          old={old.check ? <Old /> : null}
        />
      )}
    </Card>
  );
}

/** What the app does with the project at this moment. */
function Now({ state }: { state: ProjectState }) {
  const { doing, waiting, changing, next, failed, unwatched } = state;
  const { t } = useTranslation();
  const does = doing && t(waiting ? "project.waiting" : `project.doing.${doing}`);
  const follows = next?.kind === "none" ? "project.empty" : "project.still";
  return (
    <>
      {does && (
        <ProgressBar className="progress" isIndeterminate aria-label={does}>
          <div className="progress-fill" />
        </ProgressBar>
      )}
      <p role="status" className="status">
        {does}
        {!does && changing && t("project.changing")}
        {!does && !changing && !failed && unwatched === null && t(follows)}
      </p>
      {unwatched !== null && (
        <p className="note">
          {t("project.faults.not-watched")} <OutsideText>{unwatched}</OutsideText>
        </p>
      )}
    </>
  );
}

function Old() {
  const { t } = useTranslation();
  return <p className="note">{t("project.old")}</p>;
}

/** What the folder is, where it is no project that can be checked, and the stage of one that is. */
function What({ next: { kind, error, stage, notes } }: { next: Next }) {
  const { t } = useTranslation();
  return (
    <>
      {kind !== "project" && <p>{t(`project.kinds.${kind}`)}</p>}
      {error !== null && (
        <Box label={t("project.why")}>
          <EngineText>{error}</EngineText>
        </Box>
      )}
      {stage && (
        <p>
          {t("project.stage")} <EngineText>{stage.name}</EngineText>
          {stage.says !== null && (
            <span className="said">
              <EngineText>{stage.says}</EngineText>
            </span>
          )}
        </p>
      )}
      {notes.map((one) => (
        <p key={one}>
          <EngineText>{one}</EngineText>
        </p>
      ))}
    </>
  );
}
