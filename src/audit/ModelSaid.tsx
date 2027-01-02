// What a model on this computer said of somebody else's paper, under its name. The engine has held it to
// the paper's own words. What it says of them is the model's all the same, and the page says so before
// the first point. What is not for use is apart, and closed.

import { useId } from "react";
import { useTranslation } from "react-i18next";
import { shownIn } from "../commands/paths.ts";
import { EngineText, ModelText, OutsideText, PersonText } from "../quoted.tsx";
import type { Held } from "./held.ts";
import {
  type Apart,
  numbered,
  type Place,
  type Point,
  placesOf,
  type Reading,
  WHYS,
} from "./model-said.ts";
import { Files, inWords } from "./TheFolder.tsx";

interface Given {
  reading: Reading;
  /** Why it is not kept in the folder, or `null` where it is. */
  notKept: string | null;
  held: Held;
}

export function ModelSaid({ reading, notKept, held }: Given) {
  const { t, i18n } = useTranslation();
  const { model, day, version, files, summary, points, apart, to_a_model: count } = reading;
  const { folder, versions } = held;
  const isOld = version !== null && (versions?.length ?? 0) > version;
  const on = { day: inWords(day, i18n.language) };
  const says =
    version === null
      ? t("audit.model.read_files", on)
      : t("audit.model.read_version", { ...on, version });
  return (
    <div className="model-said">
      <h3>{t("audit.model.said", { model: model.name })}</h3>
      {isOld && <p className="wrong">{t("audit.model.old")}</p>}
      <p className="note">
        {t(apart.length > 0 ? "audit.model.often_wrong_apart" : "audit.model.often_wrong")}
      </p>
      {count > 0 && <p className="wrong">{t("audit.model.doubt", { count })}</p>}
      <Files says={says} files={files.map(({ path }) => shownIn(folder, path))} />
      <NotRead {...reading} says={t("audit.model.did_not_read")} folder={folder} />
      <h4>{t("audit.model.claims")}</h4>
      {reading.summary_apart === null ? (
        <p className="description">
          <ModelText>{summary}</ModelText>
        </p>
      ) : (
        <p>{t("audit.model.verdict")}</p>
      )}
      {placesOf(points).map((place) => (
        <InOnePlace
          key={place.points[0]?.at}
          place={place}
          file={files.length > 1 ? shownIn(folder, place.file) : null}
        />
      ))}
      {points.length === 0 && <p>{t("audit.model.no_points")}</p>}
      {apart.length > 0 && <SetApart apart={apart} />}
      {notKept === null ? (
        <p>{t("audit.model.kept")}</p>
      ) : (
        <p className="wrong">
          {t("audit.model.not_kept")} <EngineText>{notKept}</EngineText>
        </p>
      )}
    </div>
  );
}

/** What is not read: files that came with the paper, and what the engine says of those that are. */
export function NotRead({
  says,
  folder,
  not_read: files,
  notes,
}: { says: string; folder: string } & Pick<Reading, "not_read" | "notes">) {
  if (files.length + notes.length === 0) return null;
  return (
    <>
      <p>{says}</p>
      <ul aria-label={says}>
        {files.map((one) => (
          <li key={one}>
            <PersonText>{shownIn(folder, one)}</PersonText>
          </li>
        ))}
        {notes.map((one) => (
          <li key={one}>
            <EngineText>{one}</EngineText>
          </li>
        ))}
      </ul>
    </>
  );
}

/** The points of a section, and its file where the model read several. */
function InOnePlace({ place, file }: { place: Place; file: string | null }) {
  const { t } = useTranslation();
  const title = useId();
  const { section, points } = place;
  return (
    <>
      <h4 id={title}>
        {section === null ? t("audit.model.nowhere") : <OutsideText>{section}</OutsideText>}
      </h4>
      {file !== null && (
        <p className="where">
          <PersonText>{file}</PersonText>
        </p>
      )}
      <ul className="findings" aria-labelledby={title}>
        {points.map((one) => (
          <li key={one.at}>
            <OnePoint {...one} />
          </li>
        ))}
      </ul>
    </>
  );
}

/** Its severity is the model's word, and has no colour of a check's. */
function OnePoint({ severity, point, quote }: Pick<Point, "severity" | "point" | "quote">) {
  const { t } = useTranslation();
  return (
    <>
      <p className="chips">
        <span className="chip">{t(`wrote.severity.${severity}`)}</span>
      </p>
      <p className="description">
        <ModelText>{point}</ModelText>
      </p>
      {quote !== "" && (
        <blockquote>
          <ModelText>{quote}</ModelText>
        </blockquote>
      )}
    </>
  );
}

function SetApart({ apart }: { apart: readonly Apart[] }) {
  const { t } = useTranslation();
  return (
    <details>
      <summary>{t("audit.model.set_apart", { count: apart.length })}</summary>
      <ul className="findings">
        {numbered(apart).map(({ at, why, ...one }) => (
          <li key={at}>
            <p>{t(`audit.model.apart.${WHYS.find((each) => each === why) ?? "other"}`)}</p>
            <OnePoint {...one} />
          </li>
        ))}
      </ul>
    </details>
  );
}
