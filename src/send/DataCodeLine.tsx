// The line of the data and the code: what the one file to deposit would hold and what keeps it from being
// made, what the authors say of it, the button that has it made, and where it is then. The app deposits
// nothing and cannot tell whether the person did.

import { type FormEvent, useEffect, useId, useRef, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { NotOpened, usePressed } from "../build/After.tsx";
import type { Documents } from "../build/build.ts";
import { NotAllSaved, useSavedFirst } from "../build/saved-first.tsx";
import type { Run } from "../commands/desk.ts";
import { askedOf } from "../commands/effects.ts";
import { Doing } from "../commands/InUse.tsx";
import { calledIn, samePath } from "../commands/paths.ts";
import { RunView } from "../commands/RunView.tsx";
import type { Capabilities, Command } from "../engine/capabilities.ts";
import type { Finding } from "../findings/findings.ts";
import { GateName, OneFinding } from "../findings/OneFinding.tsx";
import { Not } from "../panel/NotRun.tsx";
import { kilobytes } from "../panel/Statement.tsx";
import { EngineText } from "../quoted.tsx";
import { Doi, Licence, Request, Share } from "./DataCodeSettings.tsx";
import {
  type DataCodeOf,
  type DataCodeState,
  isUnwritten,
  keyOf,
  type Standing,
  standingOf,
  wentWith,
} from "./data-code.ts";
import type { Packaged } from "./packaged.ts";
import type { SendGiven } from "./SendScreen.tsx";

export interface DataCodeGiven extends Omit<SendGiven, "submit" | "dataCode"> {
  files: DataCodeOf;
  /** The engine's two commands for it. */
  make: Command;
  set: Command;
}

export function DataCodeLine({
  files,
  make,
  set,
  capabilities,
  builds: { desk, documents },
  project,
  text,
  root,
  write,
  open,
}: DataCodeGiven) {
  const { t } = useTranslation();
  const id = useId();
  const state = useSyncExternalStore(files.subscribe, () => files.state);
  useSyncExternalStore(desk.subscribe, () => desk.state);
  const last = desk.of(make).run;
  const run = last && samePath(last.folder, root) ? last : null;
  const { isUnsaved, isHeld, save } = useSavedFirst(text);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => files.enter(project), [files, project]);
  const { told, failed, doing, isWaiting } = state;
  const isMaking = isWaiting || last?.kind === "running";
  const isHeldUp = doing !== null || isMaking;
  const isBefore = told !== null && isUnwritten(told, state.drafts);
  const begin = async (event: FormEvent) => {
    event.preventDefault();
    if (isHeldUp || isBefore) return;
    const before = isUnsaved ? project.state.changes : null;
    if (await save()) await files.make(desk, make, before);
  };
  const went = run && wentWith(run);
  const stands = standingOf(state, run);
  const given = told && { files, state, told, isMaking };
  const whose = askedOf(set, { key: keyOf("share") })?.effects.map(({ says }) => says) ?? [];
  return (
    <section aria-labelledby={id}>
      <h2 id={id} ref={title} tabIndex={-1}>
        {t("send.data.title")}
      </h2>
      <Stands stands={stands} />
      <p>{t("send.data.says")}</p>
      {failed && <Not title={t("send.data.failed")} done={failed} />}
      {failed && told && <p className="note">{t("project.old")}</p>}
      <div className="buttons">
        <Button
          className="quiet-button"
          aria-disabled={isHeldUp}
          onPress={() => {
            if (!isHeldUp) void files.look();
          }}
        >
          {t("send.data.look")}
        </Button>
      </div>
      <p role="status" className="status">
        <Now state={state} />
      </p>
      {told && <Found title={t("send.data.stops")} all={told.stops} {...{ root, capabilities }} />}
      {told?.error && (
        <p>
          <EngineText>{told.error}</EngineText>
        </p>
      )}
      {told && (
        <Found title={t("send.data.look_at")} all={told.others} {...{ root, capabilities }} />
      )}
      {told && <Holds told={told} />}
      {given && (
        <>
          {whose.map((says) => (
            <p key={says}>
              <EngineText>{says}</EngineText>
            </p>
          ))}
          <Share {...given} />
          <Request {...given} />
          <Licence {...given} />
        </>
      )}
      <section aria-labelledby={`${id}-file`} className="saying">
        <h3 id={`${id}-file`}>{t("send.data.file.title")}</h3>
        <p>{t("send.data.file.says")}</p>
        <form onSubmit={(event) => void begin(event)}>
          {isUnsaved && <p className="note">{t("send.data.file.unsaved")}</p>}
          {isBefore && <p className="note">{t("send.data.file.unwritten")}</p>}
          <Button className="main-button" type="submit" aria-disabled={isHeldUp || isBefore}>
            {t(isUnsaved ? "send.data.file.save_and_run" : "send.data.file.run")}
          </Button>
        </form>
        {isHeld && <NotAllSaved text={text} says={t("send.data.file.not_saved")} write={write} />}
        <RunView
          command={make}
          run={run && asShown(run)}
          stop={() => desk.stop(make)}
          capabilities={capabilities}
          open={open}
          own={{
            label: t("send.data.file.goes"),
            step: () => null,
            ended: went && t(`send.data.went.${stands.kind === "old" ? "old" : went.went}`),
            after: went?.told && <AfterFile told={went.told} documents={documents} />,
            // What was found in a project that has not changed since is in the lists above.
            found: went?.went === "made" && <p>{t("send.data.file.found")}</p>,
          }}
        />
      </section>
      {given && <Doi {...given} />}
    </section>
  );
}

/** Of what the engine says and the app cannot read whole it shows no part: what was printed says how it
 * went. */
const asShown = (run: Run): Run =>
  wentWith(run)?.went === "unread" && run.kind === "ended" && run.outcome.kind === "done"
    ? { ...run, report: null, outcome: { ...run.outcome, json: null } }
    : run;

/** Whether there is a file, in a word or two, and what is known of it. */
function Stands({ stands }: { stands: Standing }) {
  const { t } = useTranslation();
  return (
    <div role="status">
      <p>
        <span className="chip" data-stands={stands.kind}>
          {t(`send.data.is.${stands.kind}`)}
        </span>{" "}
        {stands.kind === "left"
          ? t("send.data.stands.left", { count: stands.count })
          : t(`send.data.stands.${stands.kind}`)}
      </p>
    </div>
  );
}

/** What goes on that the person asked for. */
function Now({ state: { doing, waitsFor, isWaiting } }: { state: DataCodeState }) {
  const { t } = useTranslation();
  if (isWaiting) return t("send.data.waiting");
  if (!doing) return null;
  const says = t(doing === "writing" ? "send.data.writing" : "send.data.stands.reading");
  return <Doing says={says} waitsFor={waitsFor} isAnswered={doing === "answered"} />;
}

function Found({
  title,
  all,
  root,
  capabilities,
}: {
  title: string;
  all: readonly Finding[];
  root: string;
  capabilities: Capabilities;
}) {
  const id = useId();
  if (all.length === 0) return null;
  return (
    <>
      <h3 id={id}>{title}</h3>
      <ul className="findings" aria-labelledby={id}>
        {all.map((one, at) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: two findings can share a key
          <li key={`${one.key} ${at}`} data-severity={one.severity}>
            <OneFinding
              finding={one}
              folder={root}
              from={<GateName id={one.gate} capabilities={capabilities} />}
            >
              {null}
            </OneFinding>
          </li>
        ))}
      </ul>
    </>
  );
}

/** What goes in the file and what stays out, each with why. */
function Holds({ told: { files, withheld } }: { told: Packaged }) {
  const { t } = useTranslation();
  const size = kilobytes(files.reduce((sum, { bytes }) => sum + bytes, 0));
  return (
    <>
      {files.length > 0 && (
        <details>
          <summary>{t("send.data.holds", { count: files.length, size })}</summary>
          <ul aria-label={t("send.data.goes_in")}>
            {files.map(({ path, why }) => (
              <Because key={path} path={path} why={why} />
            ))}
          </ul>
        </details>
      )}
      {withheld.length > 0 && (
        <details>
          <summary>{t("send.data.withheld", { count: withheld.length })}</summary>
          <ul aria-label={t("send.data.stays_out")}>
            {withheld.map(({ path, why }) => (
              <Because key={path} path={path} why={why} />
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

function Because({ path, why }: { path: string; why: string }) {
  return (
    <li>
      <EngineText>{path}</EngineText> <EngineText>{`(${why})`}</EngineText>
    </li>
  );
}

/** What the run left: the file and where it is, or why there is none. */
function AfterFile({
  told: { isWritten, archive, error, files },
  documents,
}: {
  told: Packaged;
  documents: Pick<Documents, "show">;
}) {
  const { t } = useTranslation();
  const { refused, press } = usePressed();
  return (
    <>
      {error !== null && (
        <p>
          <EngineText>{error}</EngineText>
        </p>
      )}
      {isWritten && (
        <>
          <p>
            {t("send.data.file.where", { count: files.length })} <EngineText>{archive}</EngineText>
          </p>
          <div className="buttons">
            <Button className="quiet-button" onPress={() => void press(documents.show, archive)}>
              {t("build.show", { name: calledIn(archive) })}
            </Button>
          </div>
          <NotOpened refused={refused} />
          <p>{t("send.data.file.next")}</p>
        </>
      )}
    </>
  );
}
