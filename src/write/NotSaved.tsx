import { useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { OutsideText, PersonText } from "../quoted.tsx";
import type { Writing } from "./writing.ts";

/** Says on the project's page which of its files have text that is not saved, from now or from before
 * the app ended. */
export function NotSaved({
  writing,
  root,
  write,
}: {
  writing: Writing;
  root: string;
  /** Leads to the text. */
  write: () => void;
}) {
  const { t } = useTranslation();
  useSyncExternalStore(writing.subscribe, writing.changes);
  const { unread, fault } = writing.before;
  const { unsaved } = writing.of(root);
  return (
    <>
      {unsaved.length > 0 && (
        <div className="note">
          <p>{t("write.unsaved.title")}</p>
          <ul>
            {unsaved.map((file) => (
              <li key={file}>
                <PersonText>{file}</PersonText>
              </li>
            ))}
          </ul>
          <Button className="quiet-button" onPress={write}>
            {t("write.unsaved.go")}
          </Button>
        </div>
      )}
      {unread > 0 && <p className="note">{t("write.unsaved.unread", { count: unread })}</p>}
      {fault !== null && (
        <p className="note">
          {t("write.unsaved.fault")} <OutsideText>{fault}</OutsideText>
        </p>
      )}
    </>
  );
}
