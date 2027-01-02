import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { TextFile } from "../engine/texts.ts";
import type { About, PaperText } from "./paper-to-read.ts";

/** Where the person is led: these words of the text, once more each time they ask. */
export interface Led {
  about: About;
}

interface Given {
  paper: PaperText;
  at: TextFile;
  led: Led | null;
}

/** One file of the paper, which cannot be changed here. */
export function ReadSheet({ paper, at, led }: Given) {
  const { t } = useTranslation();
  const host = useRef<HTMLDivElement>(null);
  const label = t("write.text_of", { file: at.file });
  useEffect(() => {
    const sheet = paper.sheet(at.file, label);
    if (host.current) sheet?.place(host.current);
    return () => sheet?.leave();
  }, [paper, at, label]);
  useEffect(() => {
    if (led?.about.file !== at.file) return;
    const place = paper.placeOf(led.about);
    if (place) paper.sheet(at.file, label)?.select(place);
  }, [paper, at, label, led]);
  return <div className="sheet" ref={host} />;
}
