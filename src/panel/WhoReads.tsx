// Who reads the round that comes next: its reviewers, in words the person can change, and beside each who
// reads as them. What a person reads themselves begins here too.

import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { Doing } from "../commands/InUse.tsx";
import { samePath } from "../commands/paths.ts";
import { EngineText, PersonText } from "../quoted.tsx";
import { Sure } from "../respond/Sure.tsx";
import type { Models } from "./models.ts";
import { NameReader } from "./NameReader.tsx";
import { Not } from "./NotRun.tsx";
import { ReadingNotKept } from "./ReadingNotKept.tsx";
import { Refused, ReviewerWords } from "./ReviewerWords.tsx";
import type { Reading, Readings } from "./readings.ts";
import { roleOf } from "./told.ts";
import {
  type Change,
  isModel,
  type Last,
  type PanelOfRound,
  type Reviewer,
  type WhoReads as Store,
} from "./who.ts";

interface Given {
  who: Store;
  readings: Readings;
  models: Models;
  /** The paper's folder, as the person has typed it. */
  folder: string;
  /** Whether the engine does something else for the panel. */
  held: boolean;
  show: () => void;
}

export function WhoReads(given: Given) {
  const { who, folder, held, show } = given;
  const { t } = useTranslation();
  const state = useSyncExternalStore(who.subscribe, () => who.state);
  // What was read of another paper is not shown for this one.
  const isHere = state.folder !== null && samePath(state.folder, folder);
  const { doing, waitsFor, told, failed, last } = isHere ? state : NOTHING;
  const [came] = useState({ again: told !== null && !held });
  useEffect(() => {
    // Somebody can have changed it while the person was elsewhere.
    if (came.again) void who.look(folder, told?.from === "starter" ? "starter" : "before");
    came.again = false;
  }, [came, who, folder, told]);
  return (
    <section aria-labelledby="who-reads" className="who">
      <h2 id="who-reads">{t("who.title")}</h2>
      <p>{t("who.says")}</p>
      <div className="buttons">
        <Button className="quiet-button" aria-disabled={held} onPress={() => !held && show()}>
          {t(told ? "who.again" : "who.show")}
        </Button>
      </div>
      <p role="status" className="status">
        {doing && <Doing says={t(`who.${doing}`)} waitsFor={waitsFor} />}
        {last?.how.kind === "written" && t(`who.written.${last.kind}`)}
      </p>
      {failed && <Not title={t("who.failed")} done={failed} />}
      {failed && told && <p className="note">{t("wrote.old")}</p>}
      {told && <OfRound {...given} told={told} last={last} />}
    </section>
  );
}

const NOTHING = { doing: null, waitsFor: null, told: null, failed: null, last: null };

function OfRound(given: Given & { told: PanelOfRound; last: Last | null }) {
  const { who, readings, folder, held, told, last } = given;
  const { t } = useTranslation();
  const change = (one: Change) => who.change(one);
  const { round, reviewers } = told;
  return (
    <>
      <h3>{t("who.round", { round })}</h3>
      {told.from === "file" ? (
        <p className="where">
          {t("who.file")} <PersonText>{told.file}</PersonText>
        </p>
      ) : (
        <NotWritten {...{ told, held }} look={(from) => void who.look(folder, from)}>
          <Button
            className="main-button"
            aria-disabled={held}
            onPress={() => !held && void change({ kind: "start" })}
          >
            {t("who.start")}
          </Button>
        </NotWritten>
      )}
      {/* Why nobody was added is said in the form for that. */}
      {last?.kind === "start" && <Refused last={last} about={null} />}
      <ReadingNotKept readings={readings} folder={folder} />
      <ul className="findings">
        {reviewers.map((reviewer) => (
          <li key={reviewer.id}>
            <OneReviewer {...given} {...{ reviewer, change }} />
          </li>
        ))}
      </ul>
      <ReviewerWords {...{ who, folder, held }} reviewer={null} named={t("who.add")} />
      <Others {...{ readings, folder, held, told }} />
    </>
  );
}

/** That nothing is written yet, and what else the round could begin with. */
function NotWritten({
  told,
  held,
  look,
  children,
}: {
  told: PanelOfRound;
  held: boolean;
  look: (from: "starter" | "before") => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const from = told.from === "before" ? "before" : "starter";
  const other = from === "before" ? "starter" : "before";
  return (
    <div className="note">
      <p>{t(`who.not_written.${from}`, { before: told.before })}</p>
      <div className="buttons">
        {children}
        {told.starts.includes(other) && (
          <Button
            className="quiet-button"
            aria-disabled={held}
            onPress={() => !held && look(other)}
          >
            {t(`who.instead.${other}`)}
          </Button>
        )}
      </div>
      <p className="after">{t("who.start_says")}</p>
    </div>
  );
}

interface OneGiven extends Given {
  told: PanelOfRound;
  last: Last | null;
  reviewer: Reviewer;
  change: (one: Change) => Promise<boolean>;
}

function OneReviewer(given: OneGiven) {
  const { who, readings, models, folder, held, told, last, reviewer, change } = given;
  const { t } = useTranslation();
  const { id, remit, why, asked, read } = reviewer;
  const name = roleOf(reviewer);
  const named = { reviewer: name };
  // The engine's own reviewers are in its own words until the round is begun.
  const Words = told.from === "starter" ? EngineText : PersonText;
  const readers = asked.flatMap(({ reader }) => (reader === null ? [] : [reader]));
  return (
    <>
      <h4>
        <Words>{name}</Words>
      </h4>
      <p className="description">
        {t("who.looks_at")} <Words>{remit}</Words>
      </p>
      {why !== null && (
        <p className="description">
          {t("who.why")} <Words>{why}</Words>
        </p>
      )}
      <p>{t("who.read_by")}</p>
      <ul>
        {asked.map(({ reader, read: hasRead }) => (
          <li key={reader}>
            {reader === null ? t("who.everybody") : <PersonText>{reader}</PersonText>}{" "}
            {(reader !== null || hasRead) && (
              <span className="chip">{t(hasRead ? "who.has_read" : "who.not_yet")}</span>
            )}{" "}
            {reader !== null && !hasRead && (
              <Button
                className="quiet-button"
                aria-label={t("who.reader.off_for", { reader, ...named })}
                aria-disabled={held}
                onPress={() => {
                  const left = readers.filter((one) => one !== reader);
                  if (!held) void change({ kind: "readers", reviewer, readers: left });
                }}
              >
                {t("who.reader.off")}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {read && <p>{t("who.is_read")}</p>}
      <div className="buttons">
        {told.from === "file" && <Read {...{ readings, folder, held, told, reviewer, name }} />}
        <NameReader
          {...{ models, folder, held, name }}
          taken={readers}
          add={(reader) => change({ kind: "readers", reviewer, readers: [...readers, reader] })}
        />
        {!read && (
          <ReviewerWords {...{ who, folder, held, reviewer }} named={t("who.change_for", named)} />
        )}
        {!read && (
          <Sure
            label={t("who.out")}
            named={t("who.out_for", named)}
            says={t("who.out_says")}
            yes={t("who.out_yes")}
            no={t("who.out_no")}
            isHeld={held}
            go={() => void change({ kind: "out", reviewer })}
          />
        )}
      </div>
      <Refused last={last} about={id} />
    </>
  );
}

interface ReadGiven {
  readings: Readings;
  folder: string;
  held: boolean;
  told: PanelOfRound;
  reviewer: Reviewer;
  name: string;
}

/** The person reads as this reviewer, or goes on. */
function Read({ readings, folder, held, told, reviewer, name }: ReadGiven) {
  const { t } = useTranslation();
  useSyncExternalStore(readings.subscribe, () => readings.state);
  const begun = readings.of({ folder, round: told.round, reviewer: reviewer.id });
  // The first person who is asked and has not read is likely to be who is here.
  const likely = reviewer.asked.find(
    ({ reader, read }) => reader !== null && !read && !isModel(reader),
  );
  return (
    <>
      <Button
        className="quiet-button"
        aria-label={t(begun ? "who.go_on_for" : "who.read_as_for", { reviewer: name })}
        aria-disabled={held}
        onPress={() => {
          if (!held) void readings.open(folder, told.round, reviewer, likely?.reader ?? "");
        }}
      >
        {t(begun ? "who.go_on" : "who.read_as")}
      </Button>
      {begun && <Begun {...{ readings, held, name }} reading={begun} />}
    </>
  );
}

function Begun({
  readings,
  reading,
  held,
  name,
}: {
  readings: Readings;
  reading: Reading;
  held: boolean;
  name: string;
}) {
  const { t } = useTranslation();
  return (
    <>
      <Sure
        label={t("who.throw")}
        named={t("who.throw_for", { reviewer: name })}
        says={t("who.throw_says")}
        yes={t("who.drop")}
        no={t("who.throw_no")}
        isHeld={held}
        go={() => readings.drop(reading)}
      />
      <p className="note">{t("who.begun", { count: reading.found.length })}</p>
    </>
  );
}

/** What was begun as a reviewer that is not shown: of a round before, or one that was taken out. */
function Others({
  readings,
  folder,
  held,
  told,
}: Pick<Given, "readings" | "folder" | "held"> & { told: PanelOfRound }) {
  const { t } = useTranslation();
  useSyncExternalStore(readings.subscribe, () => readings.state);
  const isShown = (one: Reading) =>
    told.from === "file" &&
    one.round === told.round &&
    told.reviewers.some(({ id }) => id === one.reviewer);
  const others = readings.begunIn(folder).filter((one) => !isShown(one));
  if (others.length === 0) return null;
  return (
    <div className="note">
      <p>{t("who.others")}</p>
      <ul>
        {others.map((one) => {
          const name = one.role ?? one.reviewer;
          return (
            <li key={`${one.round} ${one.reviewer}`}>
              <PersonText>{name}</PersonText>{" "}
              <span className="from">{t("who.round", { round: one.round })}</span>
              <div className="buttons">
                <Button
                  className="quiet-button"
                  aria-label={t("who.go_on_for", { reviewer: name })}
                  aria-disabled={held}
                  onPress={() => !held && void readings.goOn(one)}
                >
                  {t("who.go_on")}
                </Button>
                <Begun {...{ readings, held, name }} reading={one} />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** That what the person read is filed. It takes the focus: what they pressed has gone. */
export function Filed({ file }: { file: string }) {
  const { t } = useTranslation();
  const note = useRef<HTMLDivElement>(null);
  useEffect(() => note.current?.focus(), []);
  return (
    <div ref={note} className="note filed" tabIndex={-1}>
      <p>
        {t("who.filed")} <PersonText>{file}</PersonText>
      </p>
      <p>{t("who.filed_says")}</p>
    </div>
  );
}
