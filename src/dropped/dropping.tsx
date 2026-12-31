import { useCallback, useEffect, useEffectEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Drag, Drops, Form, Thing } from "./landing.ts";

/** Hears what is dragged over the window. `take` says whether the app knows what to do with what was
 * dropped, and is `null` while it can take nothing. */
export function useDrops(drops: Drops, take: ((things: readonly Thing[]) => boolean) | null) {
  const [over, setOver] = useState(false);
  const [unknown, setUnknown] = useState(false);
  const hear = useEffectEvent((drag: Drag) => {
    // A question is answered first.
    const takes = document.querySelector("[role=alertdialog]") ? null : take;
    setOver(takes !== null && drag.kind === "over");
    if (takes === null || drag.kind === "left") return;
    setUnknown(drag.kind === "dropped" && !takes(drag.things));
  });
  useEffect(() => drops((drag) => hear(drag)), [drops]);
  const goOn = useCallback(() => setUnknown(false), []);
  // Said until the person goes on. A click is heard on its way to the button, which lets none go
  // further. A button that goes with its page gives none, so whoever changes the page says it.
  useEffect(() => {
    if (!unknown) return;
    document.addEventListener("click", goOn, { capture: true });
    return () => document.removeEventListener("click", goOn, { capture: true });
  }, [unknown, goOn]);
  return { over: over && take !== null, unknown, goOn };
}

/** What the audit's page is about, by the names of the catalogue. */
function pageOf({ held, compares }: Form) {
  if (compares) return "again";
  return held ? "held" : "audit";
}

/** What can be dropped, said over the window while files are held there. */
export function DropHere({ form }: { form: Form | null }) {
  const { t } = useTranslation();
  return (
    <div className="drop-here">
      <p>{t(form ? `drop.${pageOf(form)}_says` : "drop.says")}</p>
    </div>
  );
}

/** Said where the app cannot tell what to do with what was dropped. */
export function Unknown({ form }: { form: Form | null }) {
  const { t } = useTranslation();
  return (
    <p role="alert" className="note unknown">
      {t(form ? `drop.${pageOf(form)}_nothing` : "drop.nothing")}
    </p>
  );
}
