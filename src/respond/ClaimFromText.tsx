// What the person selected in the text, as a change that the answer to a point claims. The engine takes the
// whole sentences it stands in, and says later whether they are new.

import { useState, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import type { OpenText } from "../write/open-text.ts";
import { How } from "./asking.tsx";
import { type OfPoint, usePoint } from "./WritePoint.tsx";

export function ClaimFromText({ writing, at, text }: OfPoint & { text: OpenText }) {
  const { t } = useTranslation();
  const { asking, round } = writing;
  const { run, isHeld, start } = usePoint({ writing, at });
  const isUnsaved = useSyncExternalStore(text.subscribe, () => text.state.unsaved);
  const [isAtWork, setAtWork] = useState(false);
  const { sent } = asking;
  const { act } = sent;
  const [warned, setWarned] = useState<{ why: "nothing" | "not_saved"; after: typeof act } | null>(
    null,
  );
  // What was asked for since says itself how it went.
  const wrong = warned?.after === act ? warned?.why : null;
  const warn = (why: "nothing" | "not_saved") => setWarned({ why, after: sent.act });
  const claim = async () => {
    if (isHeld || isAtWork) return;
    const selected = selectedIn(text);
    if (!selected) return warn("nothing");
    setWarned(null);
    setAtWork(true);
    // The engine reads the file, and what is selected can be newer.
    const isSaved = !text.state.unsaved || (await text.save());
    if (isSaved) await start({ kind: "reads", ...selected });
    else warn("not_saved");
    setAtWork(false);
  };
  const isPoint = act?.kind === "point";
  const isClaim = isPoint && act.change.kind === "reads";
  // The words of the point are saved on its page, which says how that went.
  const isHere = isClaim || (isPoint && act.change.kind === "without");
  const isChanged = isPoint && act.digest !== round.digest;
  return (
    <div className="give">
      <Button
        className="main-button"
        onPress={() => void claim()}
        aria-disabled={isHeld || isAtWork}
      >
        {t(isUnsaved ? "respond.beside.save_and_claim" : "respond.beside.claim", {
          point: at.point.id,
        })}
      </Button>
      <p>{t("respond.beside.claim_says")}</p>
      <p role="alert">{wrong && <span className="wrong">{t(`respond.beside.${wrong}`)}</span>}</p>
      <How
        asking={asking}
        label={t("respond.beside.how")}
        isAsking
        left={at.point.claims.length}
        run={wrong || !isHere ? null : run}
        done={t(isClaim ? "respond.beside.claimed" : "respond.beside.taken_out")}
        not={t(isChanged ? "respond.beside.changed" : "respond.beside.not")}
        unsure={t("respond.write.unsure")}
        isBrief
      />
    </div>
  );
}

/** What is selected, less what is empty around it, and where it begins. */
function selectedIn(text: OpenText): { words: string; file: string; line: number } | null {
  const { text: all, from, to } = text.here;
  const words = all.slice(from, to);
  if (words.trim() === "") return null;
  const before = all.slice(0, from + words.length - words.trimStart().length);
  return { words: words.trim(), file: text.of.file, line: before.split("\n").length };
}
