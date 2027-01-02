// How it went with the folder of a paper that a journal sent: whether it could be opened, and whether the
// paper is gone once the person said that it goes, or what of it is there still.

import { useEffect, useRef } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { focusTitle } from "../card.tsx";
import { Doing } from "../commands/InUse.tsx";
import { shown, shownIn } from "../commands/paths.ts";
import { Not } from "../panel/NotRun.tsx";
import { OutsideText, PersonText } from "../quoted.tsx";
import type { Audit } from "./audit.ts";
import { type Deletion, isGone } from "./held.ts";

/** What is said at the top of the page, wherever the person was when they pressed. */
export function WhatWent({ audit }: { audit: Audit }) {
  const { t } = useTranslation();
  const { doing, waitsFor, went, failed, putOff } = audit.theirs.state;
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // What was pressed went with the paper.
    if (went && document.activeElement === document.body && box.current) focusTitle(box.current);
  }, [went]);
  return (
    <div ref={box} role="status" className="what-went">
      {doing === "opening" && <Doing says={t("audit.keep.opening")} waitsFor={waitsFor} />}
      {failed?.what === "opening" && <Not title={t("audit.keep.not_opened")} done={failed} />}
      {putOff !== null && <PutOff paths={putOff} isOver={doing === null} />}
      {went && isGone(went) && (
        <div className="note">
          <p>
            {t(went.deleted ? "audit.delete.gone" : "audit.delete.emptied", {
              count: went.files.length,
            })}
          </p>
          <p>{t("audit.delete.beyond")}</p>
          <p>{t("audit.delete.ollama")}</p>
          {!went.deleted && (
            <p>
              {t("audit.delete.empty")} <PersonText>{shown(went.folder)}</PersonText>
            </p>
          )}
        </div>
      )}
      {went && !isGone(went) && <SomeLeft audit={audit} went={went} />}
      {(failed?.what === "listing" || failed?.what === "deleting") && (
        <Not title={t(failed.isHalf ? "audit.delete.half" : "audit.delete.failed")} done={failed} />
      )}
    </div>
  );
}

/** What was not taken while the app was at work on this paper, so that nothing is lost without a word. */
function PutOff({ paths, isOver }: { paths: readonly string[]; isOver: boolean }) {
  const { t } = useTranslation();
  const on = { count: paths.length };
  const says = isOver ? t("audit.keep.put_off_then", on) : t("audit.keep.put_off", on);
  return (
    <div className="wrong">
      <p>{says}</p>
      <ul aria-label={says}>
        {paths.map((one) => (
          <li key={one}>
            <PersonText>{shown(one)}</PersonText>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SomeLeft({ audit, went: { folder, left } }: { audit: Audit; went: Deletion }) {
  const { t } = useTranslation();
  const says = t("audit.delete.left");
  const isBusy = audit.isReading || audit.theirs.state.doing !== null;
  return (
    <div className="wrong">
      <p>{says}</p>
      <ul aria-label={says}>
        {left.map((one) => (
          <li key={one.path}>
            <PersonText>{shownIn(folder, one.path)}</PersonText>{" "}
            <OutsideText>{one.why}</OutsideText>
          </li>
        ))}
      </ul>
      <Button
        className="quiet-button"
        aria-disabled={isBusy}
        onPress={() => void (isBusy || audit.askToDelete())}
      >
        {t("audit.delete.again")}
      </Button>
    </div>
  );
}
