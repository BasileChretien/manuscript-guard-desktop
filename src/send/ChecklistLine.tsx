// The line of the reporting checklists: each guideline the paper follows with how many of its items are
// answered, the button that leads to them, and the question before one is fetched from its publisher.

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { Box } from "../box.tsx";
import type { Entries } from "../commands/form.ts";
import { Doing } from "../commands/InUse.tsx";
import type { Capabilities, Command } from "../engine/capabilities.ts";
import { Not } from "../panel/NotRun.tsx";
import type { Followed } from "../project/of-paper.ts";
import { EngineText, OutsideText, PersonText } from "../quoted.tsx";
import { ChecksSay } from "./ChecksSay.tsx";
import { type ChecklistsOf, type Fetched, type Standing, standingOf } from "./checklist.ts";
import { besides, type Checklist, isDone, isHere, leftOf } from "./told-checklist.ts";

interface Given {
  lists: ChecklistsOf;
  project: Followed;
  capabilities: Capabilities;
  /** Leads to where the items of this one are answered. */
  toList: (name: string) => void;
  /** Opens a tool, with this filled in where something is. */
  open: (command: Command, filled?: Entries) => void;
}

export function ChecklistLine({ lists, project, capabilities, toList, open }: Given) {
  const { t } = useTranslation();
  const id = useId();
  const state = useSyncExternalStore(lists.subscribe, () => lists.state);
  const { told, failed, old, doing, waitsFor, fetched } = state;
  useEffect(() => lists.enter(project), [lists, project]);
  const stands = standingOf(state);
  const set = capabilities.commands.find(({ name }) => name === "set");
  const isNamed = told !== null && told.all.length > 0 && told.findings.length === 0;
  return (
    <section aria-labelledby={id}>
      <h2 id={id}>{t("send.checklists.title")}</h2>
      {old && told && !failed && <p className="note">{t("send.checklists.old")}</p>}
      <div role="status">
        <p>
          <span className="chip" data-stands={stands.kind}>
            {t(`send.checklists.is.${stands.kind}`)}
          </span>{" "}
          <Stands stands={stands} />
        </p>
      </div>
      {failed && <Not title={t("send.checklists.failed")} done={failed} />}
      {failed && told && <p className="note">{t("project.old")}</p>}
      <p>{t("send.checklists.says")}</p>
      <ChecksSay all={told?.findings ?? []} root={lists.root} capabilities={capabilities} />
      {told && told.all.length > 0 && (
        <ul className="built" aria-label={t("send.checklists.list")}>
          {told.all.map((one) => (
            <li key={one.name}>
              <OneGuideline {...{ lists, capabilities, toList }} list={one} />
            </li>
          ))}
        </ul>
      )}
      <div className="buttons">
        {told && !isNamed && set && (
          <Button
            className="quiet-button"
            onPress={() => open(set, { key: "reporting_guideline" })}
          >
            {t("send.checklists.name")}
          </Button>
        )}
        <Button
          className="quiet-button"
          aria-disabled={doing !== null}
          onPress={() => void lists.look()}
        >
          {t("send.checklists.look")}
        </Button>
      </div>
      <p role="status" className="status">
        {doing && (
          <Doing
            says={t(`send.checklists.doing.${doing}`)}
            waitsFor={waitsFor}
            isAnswered={doing === "answered"}
          />
        )}
      </p>
      {fetched && !doing && <Went fetched={fetched} />}
    </section>
  );
}

function Stands({ stands }: { stands: Standing }) {
  const { t } = useTranslation();
  if (stands.kind !== "left") return t(`send.checklists.stands.${stands.kind}`);
  const { items, away, unread } = stands;
  return (
    <>
      {items > 0 && t("send.checklists.stands.left", { count: items })}{" "}
      {away > 0 && t("send.checklists.stands.away", { count: away })}{" "}
      {unread > 0 && t("send.checklists.stands.unread", { count: unread })}{" "}
      {items + away + unread === 0 && t("send.checklists.stands.other")}
    </>
  );
}

function OneGuideline({
  lists,
  list,
  capabilities,
  toList,
}: Pick<Given, "lists" | "capabilities" | "toList"> & { list: Checklist }) {
  const { t } = useTranslation();
  const { name, long_name: inFull, items, state } = list;
  const all = items.length;
  const count = all - leftOf(list).length;
  return (
    <>
      <p className="built-what">
        <PersonText>{name}</PersonText>{" "}
        <span className="chip" data-stands={isDone(list) ? "done" : "left"}>
          {t(`send.checklists.states.${state}`)}
        </span>
      </p>
      {inFull !== null && (
        <p>
          <OutsideText>{inFull}</OutsideText>
        </p>
      )}
      {isHere(list) && <p>{t("send.checklists.answered", { count, all })}</p>}
      <ChecksSay all={besides(list)} root={lists.root} capabilities={capabilities} />
      {isHere(list) && (
        <Button
          className={isDone(list) ? "quiet-button" : "main-button"}
          aria-label={t("send.checklists.to_list_for", { name })}
          onPress={() => toList(name)}
        >
          {t("send.checklists.to_list")}
        </Button>
      )}
      {list.can_fetch && <ToFetch lists={lists} list={list} />}
    </>
  );
}

/** The button that fetches it, and the question before. */
function ToFetch({ lists, list }: { lists: ChecklistsOf; list: Checklist }) {
  const { t } = useTranslation();
  const id = useId();
  const [isAsked, setAsked] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const note = useRef<HTMLDivElement>(null);
  const isHeld = useSyncExternalStore(lists.subscribe, () => lists.state.doing !== null);
  useEffect(() => {
    if (isAsked) note.current?.focus();
  }, [isAsked]);
  const { name, source_url: source, licence } = list;
  const leave = () => {
    setAsked(false);
    button.current?.focus();
  };
  return (
    <>
      <p>{t("send.checklists.away")}</p>
      <Button
        ref={button}
        className="main-button"
        aria-label={t("send.checklists.fetch_for", { name })}
        aria-expanded={isAsked}
        aria-disabled={isHeld}
        onPress={() => !isHeld && setAsked(!isAsked)}
      >
        {t("send.checklists.fetch")}
      </Button>
      {isAsked && (
        // biome-ignore lint/a11y/useSemanticElements: a fieldset would be a part of a form, and this is a question
        <div ref={note} className="note asks" role="group" aria-labelledby={id} tabIndex={-1}>
          <h3 id={id}>{t("send.checklists.ask.title", { name })}</h3>
          <p>{t("send.checklists.ask.says")}</p>
          {source !== null && (
            <p>
              {t("send.checklist.source")} <OutsideText>{source}</OutsideText>
            </p>
          )}
          {licence !== null ? (
            <p>
              {t("send.checklist.licence")} <OutsideText>{licence}</OutsideText>
            </p>
          ) : (
            <p>{t("send.checklists.ask.no_licence")}</p>
          )}
          <div className="buttons">
            <Button
              className="main-button"
              aria-disabled={isHeld}
              onPress={() => {
                if (isHeld) return;
                leave();
                void lists.fetch(name);
              }}
            >
              {t("send.checklists.ask.yes")}
            </Button>
            <Button className="quiet-button" onPress={leave}>
              {t("send.checklists.ask.no")}
            </Button>
          </div>
        </div>
      )}
    </>
  );
}

/** How the last fetching went. */
function Went({ fetched }: { fetched: Fetched }) {
  const { t } = useTranslation();
  const { list: name } = fetched;
  if (fetched.how !== "here") {
    const title = t(
      `send.checklists.${fetched.how === "not-built" ? "not_built" : "not_fetched"}`,
      {
        name,
      },
    );
    return (
      <>
        <Not title={title} done={fetched} />
        <p>{t("send.checklists.by_hand")}</p>
      </>
    );
  }
  const title = t("send.checklists.here", { name });
  return (
    <>
      <p role="status">{title}</p>
      {fetched.doubt !== null && (
        <>
          <p className="wrong">{t("send.checklists.doubt")}</p>
          <Box label={title}>
            <EngineText>{fetched.doubt.trim()}</EngineText>
          </Box>
        </>
      )}
    </>
  );
}
