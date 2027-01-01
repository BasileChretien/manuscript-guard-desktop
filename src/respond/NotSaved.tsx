// What was typed for the points and is in no round yet, and what is still on this computer of what is over,
// said where the person sees all the rounds.

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { OutsideText } from "../quoted.tsx";
import { type Drafts, homeless, WORDS } from "./drafts.ts";
import { OnDisk } from "./OnDisk.tsx";
import { Sure } from "./Sure.tsx";
import type { Told } from "./told.ts";
import { Words } from "./Words.tsx";

export function NotSaved({ drafts, told }: { drafts: Drafts; told: Told }) {
  const { t } = useTranslation();
  const state = useSyncExternalStore(drafts.subscribe, () => drafts.state);
  const { all, unread } = state;
  const lost = homeless(all, told);
  /** Whether the person dropped what could not be read. The button for it is gone, and this leads them on. */
  const [isDropped, setDropped] = useState(false);
  const dropped = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (isDropped) dropped.current?.focus();
  }, [isDropped]);
  const count = all.length - lost.length;
  return (
    <>
      <OnDisk of="write" state={state} isThere={all.length > 0} />
      {unread && (
        <>
          <p className="wrong">
            {t("respond.write.not_read")}{" "}
            {unread.said !== null && <OutsideText>{unread.said}</OutsideText>}
          </p>
          <Sure
            label={t("respond.write.discard")}
            says={t("respond.write.discard_says")}
            yes={t("respond.write.undo_yes")}
            no={t("respond.write.undo_no")}
            isHeld={false}
            go={() => {
              drafts.discard();
              setDropped(true);
            }}
          />
        </>
      )}
      {isDropped && (
        <p ref={dropped} tabIndex={-1} className="note">
          {t("respond.write.discarded")}
        </p>
      )}
      {count > 0 && <p className="note">{t("respond.write.waiting", { count })}</p>}
      {lost.map((one) => (
        <div key={`${one.round} ${one.key}`} className="note">
          <p>
            {t("respond.write.homeless", {
              ...{ point: one.id, reviewer: one.reviewer, round: one.round },
            })}
          </p>
          {WORDS.map((name) => one.typed[name] && <Words key={name}>{one.typed[name]}</Words>)}
          <Button className="quiet-button" onPress={() => drafts.drop(one)}>
            {t("respond.write.homeless_drop")}
          </Button>
        </div>
      ))}
    </>
  );
}
