// One round of review: when it came and from whom, its points by reviewer, and the point the person is
// at.

import { type RefObject, useEffect, useId, useRef, useState } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { PersonText } from "../quoted.tsx";
import { reveal } from "../reveal.ts";
import type { Asking } from "./asking.tsx";
import { Found } from "./Found.tsx";
import { GiveSent } from "./GiveSent.tsx";
import { OnePoint, StateOf } from "./OnePoint.tsx";
import { type At, firstOpen, type Listed, listed, type Round, STATES, type State } from "./told.ts";

export function OneRound({
  round,
  asking,
  from,
  toText,
}: {
  round: Round;
  asking: Asking;
  /** The point the person comes back to, by its key. */
  from: string | null;
  /** Leads to the text, to change it for this point. */
  toText: (at: At) => void;
}) {
  const { t } = useTranslation();
  const { root, capabilities, open } = asking;
  const given = { root, capabilities, open };
  const { readable, file, findings, sent } = round;
  const points = listed(round);
  // The point stays when the round is read again, whatever has become of it.
  const [chosen, setChosen] = useState(() => from ?? firstOpen(points)?.key);
  // The one the person went to, which takes the focus. No other does.
  const [pressed, setPressed] = useState(from);
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    // Its title has the focus by now, for which the page may have moved. The list is as high as the
    // window, and begins further down.
    if (pressed !== null) panel.current?.scrollIntoView({ block: "nearest" });
  }, [pressed]);
  const at = points.find(({ key }) => key === chosen) ?? firstOpen(points);
  if (at && at.key !== chosen) setChosen(at.key);
  const next = at && points[points.indexOf(at) + 1];
  const go = ({ key }: Listed) => {
    setChosen(key);
    setPressed(key);
  };
  const count = (state: State) => points.filter(({ point }) => point.state === state).length;
  return (
    <>
      <h2>{t("respond.round", { round: round.round })}</h2>
      <Head round={round} />
      <p>
        {t("respond.written")} <PersonText>{file}</PersonText>
      </p>
      {!readable && <p className="wrong">{t("respond.unreadable")}</p>}
      {readable && <GiveSent asking={asking} round={round} />}
      {sent.document !== null && (
        <p>
          {t("respond.document")} <PersonText>{sent.document}</PersonText>
        </p>
      )}
      <Found findings={findings} label={t("respond.found_round")} {...given} />
      {at && (
        <>
          <p>
            {t("respond.count", {
              count: points.length,
              ...Object.fromEntries(STATES.map((state) => [state, count(state)])),
            })}
          </p>
          <div className="answers">
            <Points points={points} at={at} go={go} panel={panel} />
            <OnePoint
              key={at.key}
              at={at}
              copy={sent.isKept ? sent.folder : null}
              focused={at.key === pressed}
              {...given}
            >
              <div className="buttons">
                <Button
                  className="quiet-button"
                  onPress={() => toText({ round: round.round, key: at.key, id: at.point.id })}
                >
                  {t("respond.to_text")}
                </Button>
                {next && (
                  <Button className="quiet-button" onPress={() => go(next)}>
                    {t("respond.next")}
                  </Button>
                )}
              </div>
            </OnePoint>
          </div>
        </>
      )}
    </>
  );
}

/** What the journal decided, as a round's note can say it. */
const DECISIONS = [
  "major-revision",
  "minor-revision",
  "reject-and-resubmit",
  "accept-with-changes",
] as const;

/** The day that a file writes in full, or `null`. The engine takes any words there, and many are read as
 * another day than they mean: "2026-1-5" by the clock of this computer, "2026-02-30" as one in March. */
function dayOf(words: string): Date | null {
  const day = new Date(words);
  const isWhole = !Number.isNaN(day.valueOf()) && day.toISOString().startsWith(`${words}T`);
  return isWhole ? day : null;
}

function Head({ round: { journal, editor, decision, received } }: { round: Round }) {
  const { t } = useTranslation();
  const known = DECISIONS.find((one) => one === decision);
  const date = received ? dayOf(received) : null;
  return (
    <div className="round">
      {journal !== null && (
        <p>
          {t("respond.journal")} <PersonText>{journal}</PersonText>
        </p>
      )}
      {editor !== null && (
        <p>
          {t("respond.editor")} <PersonText>{editor}</PersonText>
        </p>
      )}
      {date && <p>{t("respond.received", { date })}</p>}
      {received && !date && (
        <p>
          {t("respond.received_as")} <PersonText>{received}</PersonText>
        </p>
      )}
      {known && <p>{t(`respond.decisions.${known}`)}</p>}
      {decision !== null && !known && (
        <p>
          {t("respond.decision")} <PersonText>{decision}</PersonText>
        </p>
      )}
    </div>
  );
}

function Points({
  points,
  at,
  go,
  panel,
}: {
  points: readonly Listed[];
  at: Listed;
  go: (one: Listed) => void;
  panel: RefObject<HTMLElement | null>;
}) {
  const { t } = useTranslation();
  const id = useId();
  const by = Map.groupBy(points, ({ reviewer }) => reviewer);
  const current = useRef<HTMLLIElement>(null);
  // The list is long, and the next point can be out of its sight.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the reference is to another line then
  useEffect(() => {
    if (panel.current && current.current) reveal(panel.current, current.current);
  }, [at.key, panel]);
  return (
    <nav className="points" aria-label={t("respond.points")} ref={panel}>
      {[...by].map(([reviewer, its], place) => (
        <div key={reviewer}>
          <h3 id={`${id}${place}`}>
            <PersonText>{reviewer}</PersonText>
          </h3>
          <ul aria-labelledby={`${id}${place}`}>
            {its.map((one) => (
              <li key={one.key} ref={one.key === at.key ? current : null}>
                <Button
                  aria-current={one.key === at.key ? "true" : "false"}
                  onPress={() => go(one)}
                >
                  <PersonText>{one.point.id}</PersonText> <StateOf state={one.point.state} />
                  <span className="comment">
                    {" "}
                    <PersonText>{one.point.comment}</PersonText>
                  </span>
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}
