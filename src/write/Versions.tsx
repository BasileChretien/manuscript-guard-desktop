// Two versions of a text on the screen: what changed, to be read, or to be chosen from.

import { useMemo, useRef, useState } from "react";
import { Button } from "react-aria-components/Button";
import { Radio, RadioGroup } from "react-aria-components/RadioGroup";
import { useTranslation } from "react-i18next";
import { Card } from "../card.tsx";
import { PersonText } from "../quoted.tsx";
import type { Found, TextState, Two } from "./open-text.ts";
import { type Apart, apartIn, chosen, compared, type Piece, type Side } from "./versions.ts";

const SIDES = ["mine", "theirs"] as const;

interface Choosing {
  two: Two;
  /** Where mine is from before the app ended. */
  found: Found | null;
  choose: (text: string) => void;
  /** Leads back to the text with nothing chosen, where there is one to go back to. */
  back: (() => void) | null;
}

/** The person has the last word on each place where the versions differ, or on all of them at once. */
export function ChooseVersion({ two: { mine, theirs, same }, found, choose, back }: Choosing) {
  const { t } = useTranslation();
  const stretches = useMemo(() => compared(mine, theirs), [mine, theirs]);
  const places = apartIn(stretches);
  // What was chosen of other versions says nothing of these.
  const none = { mine, theirs, sides: places.map((): Side | null => null) };
  const [held, setHeld] = useState(none);
  const [tried, setTried] = useState(false);
  const now = held.mine === mine && held.theirs === theirs ? held : none;
  const list = useRef<HTMLOListElement>(null);
  const missing = now.sides.indexOf(null);
  const use = () => {
    if (missing < 0) return choose(chosen(stretches, now.sides as Side[]));
    setTried(true);
    list.current?.children[missing]?.querySelector("input")?.focus();
  };
  const says = found ? (same ? "found" : "found_changed") : "outside";
  return (
    <Card title={t(`write.two.${says}.title`)} focused>
      <p>{t(`write.two.${says}.says`, { kept: new Date(found?.kept ?? 0) })}</p>
      <p>{t(`write.two.${same ? "keeps_mine" : "keeps"}`)}</p>
      <div className="buttons">
        <Button className="quiet-button" onPress={() => choose(mine)}>
          {t(`write.two.${says}.mine`)}
        </Button>
        <Button className="quiet-button" onPress={() => choose(theirs)}>
          {t(`write.two.${says}.theirs`)}
        </Button>
        {back && (
          <Button className="quiet-button" onPress={back}>
            {t("write.two.back")}
          </Button>
        )}
      </div>
      <h2>{t("write.two.one_by_one", { count: places.length })}</h2>
      <ol className="places" ref={list}>
        {places.map((place, at) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: they are the places of one text, in order
          <li key={at}>
            <RadioGroup
              aria-label={t("write.two.place", { line: place.line })}
              value={now.sides[at] ?? null}
              onChange={(side) =>
                setHeld({ ...now, sides: now.sides.with(at, side === "mine" ? "mine" : "theirs") })
              }
              isInvalid={tried && now.sides[at] === null}
            >
              <p className="where">{t("write.two.place", { line: place.line })}</p>
              {SIDES.map((side) => (
                <Radio key={side} value={side} className="side">
                  <span className="side-name">{t(`write.two.${side}`)}</span>
                  <Pieces pieces={place[side]} />
                </Radio>
              ))}
            </RadioGroup>
          </li>
        ))}
      </ol>
      {tried && missing >= 0 && (
        <p role="alert" className="wrong">
          {t("write.two.missing")}
        </p>
      )}
      <Button className="main-button" onPress={use}>
        {t("write.two.use")}
      </Button>
    </Card>
  );
}

/** Says that somebody else changed the text that is shown, and what. */
export function WhatChanged({
  told: { before, now },
  seen,
}: {
  told: NonNullable<TextState["told"]>;
  seen: () => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const places = useMemo(() => (open ? apartIn(compared(before, now)) : []), [open, before, now]);
  return (
    <div className="note">
      <p role="status">{t("write.told")}</p>
      <div className="buttons">
        <Button className="quiet-button" aria-expanded={open} onPress={() => setOpen(!open)}>
          {t(open ? "write.hide_changes" : "write.show_changes")}
        </Button>
        <Button className="quiet-button" onPress={seen}>
          {t("write.seen")}
        </Button>
      </div>
      {open && (
        <ol className="places">
          {places.map((place, at) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: they are the places of one text, in order
            <li key={at}>
              <WasAndIs place={place} />
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function WasAndIs({ place: { line, mine, theirs } }: { place: Apart }) {
  const { t } = useTranslation();
  return (
    <>
      <p className="where">{t("write.two.place", { line })}</p>
      <dl>
        <dt>{t("write.was")}</dt>
        <dd>
          <Pieces pieces={mine} />
        </dd>
        <dt>{t("write.is")}</dt>
        <dd>
          <Pieces pieces={theirs} />
        </dd>
      </dl>
    </>
  );
}

/** One side of a place, with what the other side does not have marked. */
function Pieces({ pieces }: { pieces: readonly Piece[] }) {
  const { t } = useTranslation();
  const isBlank = pieces.every(({ text }) => text.trim() === "");
  if (isBlank) return <em>{t(pieces.length === 0 ? "write.two.nothing" : "write.two.blank")}</em>;
  return (
    <span className="version">
      <PersonText>
        {pieces.map(({ text, own }, at) =>
          own ? (
            // biome-ignore lint/suspicious/noArrayIndexKey: they are the pieces of one text, in order
            <mark key={at}>{text}</mark>
          ) : (
            text
          ),
        )}
      </PersonText>
    </span>
  );
}
