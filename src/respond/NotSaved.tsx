// What was typed for the points and is in no round yet, said where the person sees all the rounds.

import { useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { OutsideText } from "../quoted.tsx";
import { type Drafts, homeless, WORDS } from "./drafts.ts";
import type { Told } from "./told.ts";
import { Words } from "./Words.tsx";

export function NotSaved({ drafts, told }: { drafts: Drafts; told: Told }) {
  const { t } = useTranslation();
  const { all, fault } = useSyncExternalStore(drafts.subscribe, () => drafts.state);
  const lost = homeless(all, told);
  const count = all.length - lost.length;
  return (
    <>
      {fault && (
        <p className="wrong">
          {t(fault.what === "keep" ? "respond.write.not_kept" : "respond.write.not_read")}{" "}
          {fault.said !== null && <OutsideText>{fault.said}</OutsideText>}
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
