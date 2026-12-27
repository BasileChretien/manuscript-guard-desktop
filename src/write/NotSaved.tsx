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
  const { unread, busy, fault } = writing.before;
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
      {busy > 0 && <p className="note">{t("write.unsaved.busy", { count: busy })}</p>}
      {fault !== null && (
        <p className="note">
          {t("write.unsaved.fault")} <OutsideText>{fault}</OutsideText>
        </p>
      )}
    </>
  );
}

/** Asks what to do while another program has a copy of text from before the app ended. No text is opened
 * until then, since to type on it could take the copy away. */
export function CopyElsewhere({ writing, decided }: { writing: Writing; decided: () => void }) {
  const { t } = useTranslation();
  const { busy, looking } = writing.before;
  if (busy === 0) return null;
  return (
    <div role="alert" className="note">
      <p>{t("write.unsaved.busy", { count: busy })}</p>
      <p>{t("write.unsaved.busy_what")}</p>
      <div className="buttons">
        <Button
          className="main-button"
          aria-disabled={looking}
          onPress={() => {
            decided();
            writing.lookAgain();
          }}
        >
          {t("write.unsaved.look_again")}
        </Button>
        <Button
          className="quiet-button"
          onPress={() => {
            decided();
            writing.goOn();
          }}
        >
          {t("write.unsaved.go_on")}
        </Button>
      </div>
      <p role="status">{looking && t("write.unsaved.looking")}</p>
    </div>
  );
}
