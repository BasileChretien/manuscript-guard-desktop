// A letter from its beginning to its end, as the engine divided it and as the person puts it right. One
// piece is open at a time, with what can be done to it.

import { type FormEvent, useEffect, useRef, useState } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { TextInput } from "../commands/FieldInput.tsx";
import { EngineText, PersonText } from "../quoted.tsx";
import {
  type Division,
  join,
  leaveOut,
  makePoint,
  type Name,
  nextPoint,
  type Piece,
  rename,
  settle,
  split,
  startsIn,
  takeIn,
} from "./division.ts";
import { Words } from "./Words.tsx";

interface Given {
  division: Division;
  /** Whether nothing can be changed at this moment. */
  isHeld: boolean;
  change: (division: Division) => void;
  /** `null` where nothing was changed. */
  undo: (() => void) | null;
}

export function Pieces({ division, isHeld, change, undo }: Given) {
  const { t } = useTranslation();
  const { pieces } = division;
  const [open, setOpen] = useState<number | null>(null);
  /** The piece that the person is led to, anew each time. */
  const [led, setLed] = useState<{ to: number } | null>(null);
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    if (!led) return;
    const piece = list.current?.children[led.to];
    piece?.querySelector("button")?.focus();
    piece?.scrollIntoView({ block: "nearest" });
  }, [led]);
  const go = (to: number) => {
    setOpen(to);
    setLed({ to });
  };
  const unsure = pieces.flatMap(({ doubts }, at) => (doubts.length > 0 ? [at] : []));
  const next = unsure.find((at) => at > (open ?? -1)) ?? unsure[0];
  return (
    <>
      <div className="buttons">
        {next !== undefined && (
          <Button className="quiet-button" onPress={() => go(next)}>
            {t("respond.letter.next")}
          </Button>
        )}
        {undo && (
          <Button
            className="quiet-button"
            aria-disabled={isHeld}
            onPress={() => {
              if (isHeld) return;
              setOpen(null);
              undo();
            }}
          >
            {t("respond.letter.undo")}
          </Button>
        )}
      </div>
      <ol className="pieces" ref={list} aria-label={t("respond.letter.order")}>
        {pieces.map((piece, at) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a piece is where it stands in the letter
          <li key={at} className="piece" data-kind={piece.kind}>
            <Head
              piece={piece}
              isOpen={at === open}
              press={() => setOpen(at === open ? null : at)}
            />
            <Words>{piece.text.trim()}</Words>
            {piece.doubts.map(({ code, says }) => (
              <p key={code}>
                <EngineText>{says}</EngineText>
              </p>
            ))}
            {at === open && !isHeld && (
              <Changes
                {...{ division, at, piece }}
                take={(now, to = at) => {
                  change(now);
                  go(to);
                }}
              />
            )}
          </li>
        ))}
      </ol>
    </>
  );
}

function Head({ piece, isOpen, press }: { piece: Piece; isOpen: boolean; press: () => void }) {
  const { t } = useTranslation();
  const isPoint = piece.kind === "point";
  const named = !isPoint && t("respond.letter.no_point_of", { words: startOf(piece.text) });
  return (
    <>
      <h3>
        <Button
          className="piece-name"
          aria-expanded={isOpen}
          {...(named && { "aria-label": named })}
          onPress={press}
        >
          {isPoint
            ? t("respond.letter.name", { reviewer: piece.reviewer, point: piece.id })
            : t("respond.letter.no_point")}
        </Button>
      </h3>
      {!isPoint && piece.says !== null && (
        <p className="piece-why">
          <EngineText>{piece.says}</EngineText>
        </p>
      )}
      {piece.doubts.length > 0 && <span className="chip">{t("respond.letter.to_look")}</span>}
    </>
  );
}

/** How many letters of a part that is no point are in the name of its button. */
const NAMED = 80;

/** The first words of a text, by which it is known in a list where its other words are not. */
function startOf(text: string): string {
  const [line = ""] = text.trim().split("\n");
  const letters = [...line.trim()];
  return letters.length > NAMED ? `${letters.slice(0, NAMED).join("")}…` : letters.join("");
}

/** What can be done to the piece that is open. */
function Changes({
  division,
  at,
  piece,
  take: give,
}: {
  division: Division;
  at: number;
  piece: Piece;
  /** Takes the division as it is then, and leads to the piece at `to`. */
  take: (division: Division, to?: number) => void;
}) {
  const { t } = useTranslation();
  const [asked, setAsked] = useState<"split" | "rename" | null>(null);
  const take: typeof give = (now, to) => {
    setAsked(null);
    give(now, to);
  };
  const isPoint = piece.kind === "point";
  const starts = startsIn(piece);
  const next = nextPoint(division, at);
  const joins = ({ reviewer }: Name) => {
    if (isPoint && reviewer === piece.reviewer) return t("respond.letter.join");
    // The person can have taken its name away.
    if (reviewer === "") return t("respond.letter.join_unnamed");
    return t("respond.letter.join_other", { reviewer });
  };
  const taken = takeIn(division, at);
  const act = (says: string, press: () => void) => (
    <Button className="quiet-button" onPress={press}>
      {says}
    </Button>
  );
  const asks = (what: "split" | "rename", says: string) => (
    <Button
      className="quiet-button"
      aria-expanded={asked === what}
      onPress={() => setAsked(asked === what ? null : what)}
    >
      {says}
    </Button>
  );
  return (
    <>
      <div className="buttons">
        {piece.doubts.length > 0 &&
          act(t("respond.letter.right"), () => take(settle(division, at)))}
        {next && act(joins(next), () => take(join(division, at)))}
        {starts.length > 0 && asks("split", t("respond.letter.split"))}
        {isPoint && asks("rename", t("respond.letter.rename"))}
        {isPoint && act(t("respond.letter.leave_out"), () => take(leaveOut(division, at)))}
        {!isPoint && act(t("respond.letter.make_point"), () => take(makePoint(division, at)))}
        {taken !== division && act(t("respond.letter.take_in"), () => take(taken, at - 1))}
      </div>
      {asked === "split" && (
        <>
          <p>{t("respond.letter.split_where")}</p>
          <ul className="starts">
            {starts.map(({ offset, words }) => (
              <li key={offset}>
                <Button
                  className="quiet-button"
                  onPress={() => take(split(division, at, offset), at + 1)}
                >
                  <PersonText>{words}</PersonText>
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
      {asked === "rename" && isPoint && (
        <Rename name={piece} take={(name) => take(rename(division, at, name))} />
      )}
    </>
  );
}

/** Whether a round can take the name is the engine's to say. */
function Rename({ name, take }: { name: Name; take: (name: Name) => void }) {
  const { t } = useTranslation();
  const [reviewer, setReviewer] = useState(name.reviewer);
  const [id, setId] = useState(name.id);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    take({ reviewer, id });
  };
  return (
    <form className="rename" onSubmit={submit} noValidate>
      <TextInput
        label={t("respond.letter.reviewer")}
        help={t("respond.letter.reviewer_help")}
        value={reviewer}
        change={setReviewer}
        wrong={null}
      />
      <TextInput
        label={t("respond.letter.point")}
        help={t("respond.letter.point_help")}
        value={id}
        change={setId}
        wrong={null}
      />
      <Button className="main-button" type="submit">
        {t("respond.letter.take_name")}
      </Button>
    </form>
  );
}
