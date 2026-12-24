import { useEffect, useEffectEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Drag, Drops, Thing } from "./landing.ts";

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
  return { over: over && take !== null, unknown, goOn: () => setUnknown(false) };
}

/** What can be dropped, said over the window while files are held there. */
export function DropHere({ auditing }: { auditing: boolean }) {
  const { t } = useTranslation();
  return (
    <div className="drop-here">
      <p>{t(auditing ? "drop.audit_says" : "drop.says")}</p>
    </div>
  );
}
