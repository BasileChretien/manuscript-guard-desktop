// The line of the figures: each with whether somebody has looked at it as it is now, who and when, and the
// button that leads to where a person looks at it themself.

import { useEffect, useId, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { Doing } from "../commands/InUse.tsx";
import { Not } from "../panel/NotRun.tsx";
import type { Followed } from "../project/of-paper.ts";
import { PersonText } from "../quoted.tsx";
import { Sure } from "../respond/Sure.tsx";
import { FigureNotKept } from "./FigureNotKept.tsx";
import {
  type FiguresOf,
  figureAt,
  hasWords,
  hiddenBy,
  type Looking,
  standingOf,
} from "./figures.ts";
import { type Figure, type Figures, isDone } from "./told-figures.ts";

interface Given {
  figures: FiguresOf;
  project: Followed;
  /** Leads to where a person looks at this one. */
  toFigure: (file: string) => void;
}

export function FiguresLine({ figures, project, toFigure }: Given) {
  const { t } = useTranslation();
  const id = useId();
  const state = useSyncExternalStore(figures.subscribe, () => figures.state);
  const { told, failed, old, doing, waitsFor, begun } = state;
  useEffect(() => figures.enter(project), [figures, project]);
  const stands = standingOf(state);
  const isBegun = (file: string) => begun.some((one) => one.file === file && hasWords(one));
  const gone = told ? begun.filter((one) => hasWords(one) && !figureAt(told, one.file)) : [];
  return (
    <section aria-labelledby={id}>
      <h2 id={id}>{t("send.figures.title")}</h2>
      {old && told && !failed && <p className="note">{t("send.figures.old")}</p>}
      <div role="status">
        <p>
          <span className="chip" data-stands={stands.kind}>
            {t(`send.figures.is.${stands.kind}`)}
          </span>{" "}
          {stands.kind === "left"
            ? t("send.figures.stands.left", { count: stands.left, all: stands.count })
            : t(`send.figures.stands.${stands.kind}`)}
        </p>
      </div>
      {failed && <Not title={t("send.figures.failed")} done={failed} />}
      {failed && told && <p className="note">{t("project.old")}</p>}
      <p>{t("send.figures.says")}</p>
      <FigureNotKept figures={figures} />
      {told && told.figures.length > 0 && (
        <ul className="built" aria-label={t("send.figures.list")}>
          {told.figures.map((one, at) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: two outside the paper's folder can share a name
            <li key={`${one.file} ${at}`}>
              <OneFigure {...{ told, toFigure }} figure={one} isBegun={isBegun(one.file)} />
            </li>
          ))}
        </ul>
      )}
      {gone.map((one) => (
        <Gone key={one.file} looking={one} drop={() => figures.drop(one.file)} />
      ))}
      <div className="buttons">
        <Button
          className="quiet-button"
          aria-disabled={doing !== null}
          onPress={() => void figures.look()}
        >
          {t("send.figures.look")}
        </Button>
      </div>
      <p role="status" className="status">
        {doing === "reading" && (
          <Doing says={t("send.figures.stands.reading")} waitsFor={waitsFor} />
        )}
      </p>
    </section>
  );
}

function OneFigure({
  told,
  figure,
  isBegun,
  toFigure,
}: {
  told: Figures;
  figure: Figure;
  isBegun: boolean;
  toFigure: Given["toFigure"];
}) {
  const { t } = useTranslation();
  const { file, name, state, reading, supplementary } = figure;
  const isLeft = !isDone(figure);
  const hidden = hiddenBy(told, figure);
  // A reading that passes the figure can have one thing against it all the same.
  const says = state === "passed" && isLeft ? "concerns" : state;
  return (
    <>
      <p className="built-what">
        <PersonText>{file}</PersonText>{" "}
        <span className="chip" data-stands={isLeft ? "left" : "done"}>
          {t(`send.figures.states.${says}`)}
        </span>
        {supplementary && (
          <>
            {" "}
            <span className="chip">{t("send.figures.supplement")}</span>
          </>
        )}
      </p>
      {reading && (
        <p>
          {t("send.figures.by", { on: reading.on })} <PersonText>{reading.by}</PersonText>
        </p>
      )}
      {isBegun && <p className="note">{t("send.figures.begun")}</p>}
      {hidden === null ? (
        <Button
          className={isLeft ? "main-button" : "quiet-button"}
          aria-label={t("send.figures.to_look_for", { name })}
          onPress={() => toFigure(file)}
        >
          {t("send.figures.to_look")}
        </Button>
      ) : (
        <p>{t(`send.figure.${hidden}`)}</p>
      )}
    </>
  );
}

/** What was written for a figure that is no longer in the paper, for who has given it another name. */
function Gone({ looking, drop }: { looking: Looking; drop: () => void }) {
  const { t } = useTranslation();
  const { file, answers, found } = looking;
  const words = [
    ...Object.values(answers).map(({ note }) => note),
    ...found.map((one) => one.words),
  ];
  return (
    <div className="note">
      <p>
        {t("send.figures.gone")} <PersonText>{file}</PersonText>
      </p>
      <ul>
        {words
          .filter((one) => one.trim() !== "")
          .map((one, at) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: two can be word for word the same
            <li key={`${one} ${at}`}>
              <PersonText>{one}</PersonText>
            </li>
          ))}
      </ul>
      <div className="buttons">
        <Sure
          label={t("send.figure.drop")}
          named={t("send.figures.drop_for", { file })}
          says={t("send.figure.drop_says")}
          yes={t("send.figure.drop_yes")}
          no={t("send.figure.drop_no")}
          isHeld={false}
          go={drop}
        />
      </div>
    </div>
  );
}
