// Under the text: what the cursor is at, where that is a result or a work, and where it comes from.

import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import type { LiveChecks } from "../engine/live.ts";
import { PersonText } from "../quoted.tsx";
import type { CodesInText } from "./codes-in-text.ts";
import type { Result, Usable, Work } from "./usable.ts";
import { Why } from "./WriteScreen.tsx";

export function CodeHere({ codes, live }: { codes: CodesInText; live: LiveChecks }) {
  const { t } = useTranslation();
  const at = useSyncExternalStore(codes.subscribe, () => codes.at);
  const { usable, why } = useSyncExternalStore(codes.now.subscribe, () => codes.now.state);
  const { kind } = useSyncExternalStore(live.subscribe, () => live.state);
  return (
    <div className="code-here">
      <div role="status">{at && usable && <Card at={at} usable={usable} />}</div>
      {why && <Why says={t("write.code.unread")} why={why} />}
      {!usable && !why && kind === "stopped" && <p>{t("write.code.stopped")}</p>}
    </div>
  );
}

/** What it is, and which file gave it. */
function Card({ at, usable }: { at: Result | Work; usable: Usable }) {
  const { t } = useTranslation();
  const { name, kind, shown, file, title } = at;
  const script = at.kind === "work" ? null : at.script;
  return (
    <>
      <p>
        <PersonText>
          {shown && <b>{shown}</b>} <code>{name}</code> {title}
        </PersonText>
      </p>
      <p>
        {t(`write.code.kind.${kind}`)} {at.kind !== "work" && <More of={at} usable={usable} />}
        {file !== null &&
          t(script ? "write.code.from_script" : "write.code.from", { file, script })}
      </p>
    </>
  );
}

/** What the analysis, or the record of a work's numbers, says of a value. */
function More({ of: { unit, bounds, work }, usable }: { of: Result; usable: Usable }) {
  const { t } = useTranslation();
  const says = [
    unit !== null && t("write.code.unit", { unit }),
    bounds?.end && t(`write.code.bound.${bounds.end}`, { of: bounds.of }),
    work !== null && t("write.code.work", { work: usable.works.get(work)?.shown ?? work }),
  ].filter((one) => one);
  return says.length > 0 && <>{says.join(" ")} </>;
}
