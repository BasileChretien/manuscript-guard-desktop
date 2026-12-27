import { useId } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import type { TextFiles } from "../engine/texts.ts";
import { PersonText } from "../quoted.tsx";

const PARTS = ["main", "supplement"] as const;

/** The files of the paper's text, in the order they are printed, those that are open and no longer
 * there, and those that are not edited here. */
export function FilesOfText({
  files: { files, leftOut },
  gone,
  at,
  unsaved,
  open,
}: {
  files: TextFiles;
  /** Those that are open, and that the engine lists no more. */
  gone: readonly string[];
  /** The one on the screen, or about to be. */
  at: string | null;
  unsaved: readonly string[];
  open: (file: string) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const parts = [
    ...PARTS.map((part) => {
      const its = files.filter((one) => one.part === part);
      return { part, its: its.map((one) => one.file) };
    }),
    { part: "gone", its: gone } as const,
  ];
  return (
    <nav className="write-files" aria-label={t("write.files")}>
      {parts.map(({ part, its }) => {
        if (its.length === 0) return null;
        return (
          <div key={part}>
            <h2 id={`${id}${part}`}>{t(`write.parts.${part}`)}</h2>
            <ul aria-labelledby={`${id}${part}`}>
              {its.map((file) => (
                <li key={file}>
                  <Button aria-current={file === at ? "page" : "false"} onPress={() => open(file)}>
                    <PersonText>{file}</PersonText>
                    {unsaved.includes(file) && (
                      <>
                        {" "}
                        <span className="chip">{t("write.not_saved")}</span>
                      </>
                    )}
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      {leftOut.length > 0 && (
        <details>
          <summary>{t("write.left_out", { count: leftOut.length })}</summary>
          <ul>
            {leftOut.map(({ file, why, script }) => (
              <li key={file}>
                <PersonText>{file}</PersonText>
                <span className="said">{t(`write.why_left_out.${why}`, { script })}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </nav>
  );
}
