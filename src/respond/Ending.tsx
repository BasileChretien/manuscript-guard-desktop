// The end of a round of review: the response letter as a Word document, and a copy of the paper that shows
// what changed since it was sent. Until every point is ready the page says which are not, and a draft of
// the letter can be made for the co-authors. Whether the letter can be sent is the engine's word.

import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { After, Copies, Files, IMPORT } from "../build/After.tsx";
import { useStep } from "../build/BuildScreen.tsx";
import {
  asShown,
  type Builds,
  isApart,
  KNOWN,
  type Marked,
  toldOf,
  type Wanted,
  wentHow as wentCopy,
} from "../build/build.ts";
import { NotAllSaved, type Typed, useSavedFirst } from "../build/saved-first.tsx";
import type { Run } from "../commands/desk.ts";
import { OnOff, PathInput } from "../commands/FieldInput.tsx";
import { folderOf, pathFrom } from "../commands/paths.ts";
import { RunView } from "../commands/RunView.tsx";
import type { Command } from "../engine/capabilities.ts";
import { EngineText, PersonText } from "../quoted.tsx";
import type { Paper } from "../write/paper.ts";
import { type Asking, useWork } from "./asking.tsx";
import { Found } from "./Found.tsx";
import { letterOf, wentHow } from "./letter.ts";
import { type At, listed, type Told } from "./told.ts";

export interface EndingGiven {
  builds: Builds;
  /** The paper's text, of which the letter and the copy are made as it is saved. */
  text: Typed & Pick<Paper, "state" | "look">;
  /** Leads to where the text is written. */
  write: () => void;
}

export function Ending({
  told,
  asking,
  builds,
  text,
  write,
  toPoint,
}: EndingGiven & {
  told: Told;
  asking: Asking;
  /** Leads to a point of a round, on this page. */
  toPoint: (at: At) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const { command, sent, root, capabilities, open } = asking;
  const build = capabilities.commands.find((one) => one.name === "build");
  useSyncExternalStore(builds.desk.subscribe, () => builds.desk.state);
  const isLatex = useIsLatex(text);
  const { isUnsaved, isHeld, save } = useSavedFirst(text);
  const { isAtWork: isWriting, run: asked } = useWork(asking, ({ kind }) => kind === "letter");
  const act = asked && sent.act?.kind === "letter" ? sent.act : null;
  const building = build ? builds.desk.of(build).run : null;
  const isAtWork = isWriting || building?.kind === "running";
  /** Whether the text was saved last for a draft of the paper, and not for the letter. */
  const [isForPaper, setForPaper] = useState(false);
  const start = async (draft: boolean, copy: Marked | null) => {
    if (isAtWork) return;
    setForPaper(false);
    if (!(await save())) return;
    // What was made before is not of this letter.
    if (build && !draft) builds.desk.forget(build);
    const isDone = await sent.start(command, root, { kind: "letter", draft, copy });
    const { run } = sent.desk.of(command);
    if (!isDone || !copy || !build || !run || wentHow(run) !== "made") return;
    // Of the text that the letter was made from: what was typed meanwhile is saved the next time.
    await builds.start(build, root, { live: false, unchecked: false, marked: copy });
  };
  const rebuild = async (command: Command, wanted: Wanted) => {
    if (isAtWork) return;
    setForPaper(true);
    if (await save()) await builds.start(command, root, wanted);
  };
  if (told.rounds.every((one) => one.readable && listed(one).length === 0)) return null;
  const hasCopy = build !== undefined && !isLatex;
  const how = asked && wentHow(asked);
  // Where nothing was to follow it, nothing is said of a copy.
  const went = how === "not" && act?.copy ? "neither" : how;
  const isCopy = building !== null && KNOWN.marked in building.more;
  const copying = act?.copy && isCopy ? building : null;
  return (
    <section aria-labelledby={id}>
      <h2 id={id}>{t(hasCopy ? "respond.end.title" : "respond.end.title_alone")}</h2>
      {told.isComplete ? (
        <Whole
          hasCopy={hasCopy}
          isLatex={isLatex}
          isKnown={told.rounds.at(-1)?.sent.document !== null}
          choose={asking.choose}
          isUnsaved={isUnsaved}
          isAtWork={isAtWork}
          start={(copy) => void start(false, copy)}
        />
      ) : (
        <NotReady told={told} toPoint={toPoint}>
          {isUnsaved && <p className="note">{t("respond.end.unsaved")}</p>}
          <Button
            className="quiet-button"
            aria-disabled={isAtWork}
            onPress={() => void start(true, null)}
          >
            {t(isUnsaved ? "respond.end.save_and_draft" : "respond.end.draft")}
          </Button>
        </NotReady>
      )}
      {building?.kind === "running" && !isCopy && (
        <p className="note">{t("respond.end.building")}</p>
      )}
      {isHeld && !isForPaper && (
        <NotAllSaved text={text} says={t("respond.end.not_saved")} write={write} />
      )}
      {act && asked && (
        <RunView
          command={command}
          run={asked}
          stop={() => sent.desk.stop(command)}
          capabilities={capabilities}
          open={open}
          own={{
            label: t("respond.end.how"),
            step: () => null,
            ended: went && t(`respond.end.went.${went}`),
            after: <OfLetter run={asked} asking={asking} documents={builds.documents} />,
          }}
        />
      )}
      {act?.copy === null && !act.draft && hasCopy && how === "made" && (
        <p className="note">{t("respond.end.no_file")}</p>
      )}
      {build && copying && (
        <>
          <h2>{t("respond.end.copy")}</h2>
          {isHeld && isForPaper && (
            <NotAllSaved text={text} says={t("respond.end.paper_not_saved")} write={write} />
          )}
          <OfCopy
            run={copying}
            asking={asking}
            builds={builds}
            command={build}
            start={(wanted) => void rebuild(build, wanted)}
          />
        </>
      )}
    </section>
  );
}

/** Whether the paper is written in LaTeX, once the engine has listed its files. */
function useIsLatex(text: EndingGiven["text"]): boolean {
  const { files } = useSyncExternalStore(text.subscribe, () => text.state);
  const isKnown = files !== null;
  useEffect(() => {
    if (!isKnown) void text.look();
  }, [text, isKnown]);
  return files?.files.some(({ format }) => format === "latex") ?? false;
}

/** Where every point is ready: what is made, and how the copy is to be. */
function Whole({
  hasCopy,
  isLatex,
  isKnown,
  choose,
  isUnsaved,
  isAtWork,
  start,
}: Pick<Asking, "choose"> & {
  hasCopy: boolean;
  isLatex: boolean;
  /** Whether the last round has the Word file that was sent. */
  isKnown: boolean;
  isUnsaved: boolean;
  isAtWork: boolean;
  start: (copy: Marked | null) => void;
}) {
  const { t } = useTranslation();
  const [inColour, setInColour] = useState(false);
  const [typed, setTyped] = useState("");
  const [tries, setTries] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (tries > 0) form.current?.querySelector<HTMLElement>("input[type=text]")?.focus();
  }, [tries]);
  const since = pathFrom(typed);
  const isAsked = hasCopy && !isKnown;
  const isWrong = isAsked && since !== "" && folderOf(since) === null;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (isWrong) return setTries(tries + 1);
    if (!hasCopy || (isAsked && since === "")) return start(null);
    start({ since: isAsked ? since : null, inColour });
  };
  const run = hasCopy ? "run" : "run_alone";
  const name = t("respond.end.file");
  return (
    <form ref={form} onSubmit={submit} noValidate>
      <p>{t(hasCopy ? "respond.end.says" : "respond.end.says_alone")}</p>
      {isLatex && <p>{t("respond.end.latex")}</p>}
      <p>{t("respond.end.replaces")}</p>
      {isAsked && (
        <PathInput
          label={name}
          name={name}
          help={t("respond.end.file_help")}
          value={typed}
          change={setTyped}
          choices={["file"]}
          choose={choose}
          wrong={tries > 0 && isWrong ? t("wrong.not-whole") : null}
        />
      )}
      {hasCopy && (
        <OnOff
          label={t("respond.end.colour")}
          help={t("respond.end.colour_help")}
          on={inColour}
          turn={setInColour}
          wrong={null}
        />
      )}
      {isUnsaved && <p className="note">{t("respond.end.unsaved")}</p>}
      <Button className="main-button" type="submit" aria-disabled={isAtWork}>
        {t(isUnsaved ? `respond.end.save_and_${run}` : `respond.end.${run}`)}
      </Button>
    </form>
  );
}

/** Which points are not ready, and a draft of the letter meanwhile. */
function NotReady({
  told: { rounds },
  toPoint,
  children,
}: {
  told: Told;
  toPoint: (at: At) => void;
  /** What makes a draft. */
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const spoiled = rounds.filter((one) => !one.readable);
  const open = rounds.flatMap(({ round, ...one }) =>
    listed({ round, ...one })
      .filter(({ point }) => point.state !== "answered")
      .map((at) => ({ round, ...at })),
  );
  return (
    <>
      {open.length > 0 && (
        <>
          <p>{t("respond.end.open")}</p>
          <ul className="open-points">
            {open.map(({ round, key, reviewer, point: { id, state } }) => (
              <li key={`${round} ${key}`}>
                <Button className="quiet-button" onPress={() => toPoint({ round, key, id })}>
                  {t("respond.end.one", { point: id, reviewer, round })}{" "}
                  {t(`respond.states.${state}`)}
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
      {open.length === 0 && spoiled.length === 0 && <p>{t("respond.end.of_round")}</p>}
      {spoiled.length > 0 ? (
        <p>
          {t("respond.end.spoiled")}{" "}
          {spoiled.map(({ file }) => (
            <PersonText key={file}>{file} </PersonText>
          ))}
        </p>
      ) : (
        <>
          <p>{t("respond.end.draft_says")}</p>
          {children}
        </>
      )}
    </>
  );
}

/** The letter that there is, or why there is none, and what was found in it. */
function OfLetter({
  run,
  asking: { root, capabilities, open },
  documents,
}: {
  run: Run;
  asking: Asking;
  documents: Builds["documents"];
}) {
  const { t } = useTranslation();
  const letter = letterOf(run);
  if (!letter)
    return wentHow(run) === "unsure" && <p className="note">{t("respond.end.unsure")}</p>;
  const { path, isWritten, why, draft, unknown, kept, findings } = letter;
  const against = isWritten ? draft : why;
  const found = t("respond.end.found");
  const cited = t("respond.end.unknown");
  return (
    <>
      {against !== null && (
        <p>
          <EngineText>{against}</EngineText>
        </p>
      )}
      {findings.length > 0 && (
        <>
          <h2>{found}</h2>
          <Found findings={findings} label={found} {...{ root, capabilities, open }} />
        </>
      )}
      {unknown.length > 0 && (
        <>
          <p>{cited}</p>
          <ul aria-label={cited}>
            {unknown.map((one) => (
              <li key={one}>
                <PersonText>{one}</PersonText>
              </li>
            ))}
          </ul>
        </>
      )}
      {isWritten && (
        <Files
          title={t("respond.end.title_alone")}
          files={[{ path, format: "docx" }]}
          documents={documents}
        >
          {() => t(wentHow(run) === "made" ? "respond.end.whole" : "respond.end.drafted")}
        </Files>
      )}
      <Copies copied={kept} documents={documents} />
    </>
  );
}

/** How the paper and its copy were built, as the page that builds the paper says it. */
function OfCopy({
  run,
  asking: { capabilities, open },
  builds,
  command,
  start,
}: {
  run: Run;
  asking: Asking;
  builds: Builds;
  command: Command;
  start: (wanted: Wanted) => void;
}) {
  const { t } = useTranslation();
  const step = useStep();
  const went = wentCopy(run);
  const { built, against } = toldOf(run) ?? { built: [], against: [] };
  const hasNone = built.length > 0 && !built.some(({ kind }) => kind === "marked-up");
  // The engine gives why there is no copy last. A reason beside it is one not to send the paper.
  const isWithout = hasNone && against.length === 1;
  return (
    <RunView
      command={command}
      run={asShown(run)}
      stop={() => builds.desk.stop(command)}
      capabilities={capabilities}
      open={open}
      own={{
        label: t("respond.end.how_copy"),
        step,
        ended: isWithout ? t("respond.end.no_copy") : went && t(`build.went.${went}`),
        verdict: isApart(run) ? t("build.apart") : null,
        after: (
          <After
            run={run}
            documents={builds.documents}
            build={start}
            importing={capabilities.commands.find((one) => one.name === IMPORT.name) ?? null}
            open={open}
            {...(isWithout && { why: t("respond.end.why_no_copy") })}
          />
        ),
      }}
    />
  );
}
