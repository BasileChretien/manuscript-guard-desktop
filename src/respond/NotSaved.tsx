// What was typed for the points and is in no round yet, and what is still on this computer of what is over,
// said where the person sees all the rounds.

import { useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { type Drafts, homeless, WORDS } from "./drafts.ts";
import { NotRead } from "./NotRead.tsx";
import { OnDisk } from "./OnDisk.tsx";
import type { Told } from "./told.ts";
import { Words } from "./Words.tsx";

export function NotSaved({ drafts, told }: { drafts: Drafts; told: Told }) {
  const { t } = useTranslation();
  const state = useSyncExternalStore(drafts.subscribe, () => drafts.state);
  const { all, unread } = state;
  const lost = homeless(all, told);
  const count = all.length - lost.length;
  return (
    <>
      <OnDisk of="respond.write" state={state} isThere={all.length > 0} />
      <NotRead of="respond.write" unread={unread} discard={() => drafts.discard()} />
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
