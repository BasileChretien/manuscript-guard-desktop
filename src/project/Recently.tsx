import { useId, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { focusTitle } from "../card.tsx";
import { calledIn } from "../commands/paths.ts";
import { OutsideText, PersonText } from "../quoted.tsx";
import type { Recent } from "./recent.ts";

const SAYS = {
  mine: { title: "recent.title", fault: "recent.faults.not-kept" },
  theirs: { title: "recent.theirs.title", fault: "recent.theirs.not_kept" },
} as const;

/** The projects opened last, or the papers somebody else wrote, to go on with one. It is nothing at all
 * until there is one. */
export function Recently({
  recent,
  open,
  whose = "mine",
}: {
  recent: Recent;
  open: (folder: string) => void;
  whose?: keyof typeof SAYS;
}) {
  const { t } = useTranslation();
  const title = useId();
  const { projects, fault } = useSyncExternalStore(recent.subscribe, () => recent.state);
  return (
    <>
      {projects.length > 0 && (
        <>
          <h2 id={title}>{t(SAYS[whose].title)}</h2>
          <ul className="recent" aria-labelledby={title}>
            {projects.map((folder) => (
              <li key={folder}>
                <Button className="recent-open" onPress={() => open(folder)}>
                  <span className="recent-name">
                    <PersonText>{calledIn(folder)}</PersonText>
                  </span>{" "}
                  <PersonText>{folder}</PersonText>
                </Button>
                <Button
                  className="quiet-button"
                  aria-label={t("recent.forget_one", { folder })}
                  onPress={({ target }) => {
                    // This button goes with its project.
                    focusTitle(target);
                    recent.forget(folder);
                  }}
                >
                  {t("recent.forget")}
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
      {fault !== null && (
        <p className="note">
          {t(SAYS[whose].fault)} <OutsideText>{fault}</OutsideText>
        </p>
      )}
    </>
  );
}
