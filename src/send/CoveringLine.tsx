// The line of the covering letter: whether there is one and what it still lacks, the button that has the
// engine begin it, and the one that leads to where it is written.

import { useEffect, useId, useRef, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import type { Typed } from "../build/saved-first.tsx";
import type { Entries } from "../commands/form.ts";
import { Doing } from "../commands/InUse.tsx";
import type { Capabilities, Command } from "../engine/capabilities.ts";
import type { Finding } from "../findings/findings.ts";
import { GateName, OneFinding } from "../findings/OneFinding.tsx";
import { Not } from "../panel/NotRun.tsx";
import type { Followed } from "../project/of-paper.ts";
import { EngineText, PersonText } from "../quoted.tsx";
import {
  type Ask,
  type CoveringOf,
  type CoveringState,
  type Letter,
  standingOf,
} from "./covering.ts";

export interface CoveringGiven {
  letter: CoveringOf;
  project: Followed;
  /** The paper's text, of which the letter is a file. What is said of it is of what is saved. */
  text: Pick<Typed, "subscribe" | "unsaved">;
  capabilities: Capabilities;
  /** Leads to where it is written. */
  write: (file: string) => void;
  /** Opens a tool, with this filled in where something is. */
  open: (command: Command, filled?: Entries) => void;
}

export function CoveringLine({ letter, project, text, capabilities, write, open }: CoveringGiven) {
  const { t } = useTranslation();
  const id = useId();
  const state = useSyncExternalStore(letter.subscribe, () => letter.state);
  const title = useRef<HTMLHeadingElement>(null);
  const { told, failed, last, doing } = state;
  const its = told?.letter ?? null;
  const isUnsaved = useUnsaved(text, its);
  useEffect(() => letter.enter(project), [letter, project]);
  useEffect(() => {
    // The button that was pressed goes once there is a letter.
    if (last && document.activeElement === document.body) title.current?.focus();
  }, [last]);
  const stands = standingOf(state);
  const set = capabilities.commands.find(({ name }) => name === "set");
  return (
    <section aria-labelledby={id}>
      <h2 id={id} ref={title} tabIndex={-1}>
        {t("send.letter.title")}
      </h2>
      <Stands state={state} />
      {failed && <Not title={t("send.letter.failed")} done={failed} />}
      {failed && told && <p className="note">{t("project.old")}</p>}
      {told && !its && told.none !== null && (
        <p>
          <EngineText>{told.none}</EngineText>
        </p>
      )}
      {its && <GoesTo letter={its} />}
      <p>{t("send.letter.says")}</p>
      {isUnsaved && <p className="note">{t("send.letter.unsaved")}</p>}
      <div className="buttons">
        {its?.isThere && (
          <Button className="main-button" onPress={() => write(its.file)}>
            {t("send.letter.write")}
          </Button>
        )}
        {its && !its.isThere && (
          <Button
            className="main-button"
            aria-disabled={doing !== null}
            onPress={() => void letter.begin()}
          >
            {t("send.letter.begin")}
          </Button>
        )}
        {stands.kind === "nowhere" && set && (
          <Button className="quiet-button" onPress={() => open(set, { key: "target_journal" })}>
            {t("send.letter.name_journal")}
          </Button>
        )}
        <Button
          className="quiet-button"
          aria-disabled={doing !== null}
          onPress={() => void letter.look()}
        >
          {t("send.letter.look")}
        </Button>
      </div>
      <p role="status" className="status">
        <Now state={state} isLeft={stands.kind === "left"} />
      </p>
      {(last?.kind === "not" || last?.kind === "not-known") && (
        <Not title={t(`send.letter.${last.kind === "not" ? "not" : "not_known"}`)} done={last} />
      )}
      <Found title={t("send.letter.stops")} all={told?.stops ?? []} {...{ letter, capabilities }} />
      <Found
        title={t("send.letter.look_at")}
        all={told?.others ?? []}
        {...{ letter, capabilities }}
      />
      {its && <Asks asks={told?.asks ?? []} level="h3" />}
    </section>
  );
}

/** Whether something that was typed in the letter is not saved. */
export function useUnsaved(text: CoveringGiven["text"], letter: Letter | null): boolean {
  return useSyncExternalStore(
    text.subscribe,
    () => letter !== null && text.unsaved.includes(letter.file),
  );
}

/** That what the engine said can be from before a change. */
export function IsOld({ state: { old, told, failed } }: { state: CoveringState }) {
  const { t } = useTranslation();
  return old && told && !failed && <p className="note">{t("send.letter.old")}</p>;
}

/** Whether the line is done, in a word or two, how much there is still to do, and whether that can be from
 * before a change. */
export function Stands({ state }: { state: CoveringState }) {
  const { t } = useTranslation();
  const stands = standingOf(state);
  return (
    <>
      <IsOld state={state} />
      <div role="status">
        <p>
          <span className="chip" data-stands={stands.kind}>
            {t(`send.letter.is.${stands.kind}`)}
          </span>{" "}
          {stands.kind === "left"
            ? t("send.letter.stands.left", { count: stands.count })
            : t(`send.letter.stands.${stands.kind}`)}
        </p>
      </div>
    </>
  );
}

function GoesTo({ letter: { journal, round } }: { letter: Letter }) {
  const { t } = useTranslation();
  return (
    <p>
      {t("send.letter.to")} <PersonText>{journal}</PersonText>
      {round !== null && <> {t("send.letter.round", { round })}</>}
    </p>
  );
}

/** What runs that the person asked for, or that the letter was begun, and whether there is more to do. */
function Now({
  state: { doing, waitsFor, last },
  isLeft,
}: {
  state: CoveringState;
  isLeft: boolean;
}) {
  const { t } = useTranslation();
  if (doing) {
    const says = t(doing === "reading" ? "send.letter.stands.reading" : "send.letter.beginning");
    return <Doing says={says} waitsFor={waitsFor} isAnswered={doing === "answered"} />;
  }
  if (last?.kind !== "begun") return null;
  return isLeft ? `${t("send.letter.begun")} ${t("send.letter.to_do")}` : t("send.letter.begun");
}

function Found({
  title,
  all,
  letter,
  capabilities,
}: { title: string; all: readonly Finding[] } & Pick<CoveringGiven, "letter" | "capabilities">) {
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
              folder={letter.root}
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

/** What the journal asks of the letter. */
export function Asks({ asks, level: Level }: { asks: readonly Ask[]; level: "h3" | "h4" }) {
  const { t } = useTranslation();
  const id = useId();
  if (asks.length === 0) return null;
  return (
    <>
      <Level id={id}>{t("send.letter.asks")}</Level>
      <ul aria-labelledby={id}>
        {asks.map(({ rule, quote }) => (
          <li key={`${rule} ${quote}`}>
            <PersonText>{rule}</PersonText>
            <blockquote>
              <PersonText>{quote}</PersonText>
            </blockquote>
          </li>
        ))}
      </ul>
    </>
  );
}
