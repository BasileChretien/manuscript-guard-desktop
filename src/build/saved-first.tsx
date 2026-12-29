// What is made of a paper is made of its text as it is saved, so what was typed is saved first.

import { useState, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import type { Paper } from "../write/paper.ts";

/** The paper's text, as far as a page that makes something of it knows it. */
export type Typed = Pick<Paper, "subscribe" | "unsaved" | "save" | "toUnsaved">;

export interface SavedFirst {
  /** Whether there is text that is not saved. */
  isUnsaved: boolean;
  /** Whether nothing was made, since not all of it could be saved. */
  isHeld: boolean;
  /** Saves it, and gives whether all of it is. */
  save: () => Promise<boolean>;
}

export function useSavedFirst(text: Typed): SavedFirst {
  const isUnsaved = useSyncExternalStore(text.subscribe, () => text.unsaved.length > 0);
  const [failed, setFailed] = useState(false);
  const save = async () => {
    const isSaved = await text.save();
    setFailed(!isSaved);
    return isSaved;
  };
  return { isUnsaved, isHeld: failed && isUnsaved, save };
}

interface Given {
  text: Typed;
  /** That nothing was made, in the words of the page. */
  says: string;
  /** Leads to where the text is written. */
  write: () => void;
}

export function NotAllSaved({ text, says, write }: Given) {
  const { t } = useTranslation();
  return (
    <div role="alert">
      <p className="wrong">{says}</p>
      <Button
        className="quiet-button"
        onPress={() => {
          text.toUnsaved();
          write();
        }}
      >
        {t("build.to_text")}
      </Button>
    </div>
  );
}
