import { useState } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { Box } from "../box.tsx";
import { OutsideText, PersonText } from "../quoted.tsx";
import type { Copy } from "./aside.ts";
import type { Paper } from "./paper.ts";

/** The versions the person did not take, and what was typed in a file that is gone since. */
export function KeptVersions({ paper }: { paper: Paper }) {
  const { t } = useTranslation();
  const { files, versions, unread, fault } = paper.state;
  // One whose file is there is shown when that file is opened.
  const homeless =
    files === null
      ? []
      : paper.before.filter((copy) => !files.files.some((one) => one.file === copy.file));
  const count = versions.length + homeless.length;
  return (
    <>
      {fault !== null && (
        <p className="note">
          {t("write.kept.fault")} <OutsideText>{fault}</OutsideText>
        </p>
      )}
      {unread > 0 && <p className="note">{t("write.kept.unread", { count: unread })}</p>}
      {count > 0 && (
        <details open={homeless.length > 0}>
          <summary>{t("write.kept.title", { count })}</summary>
          <p>{t("write.kept.says")}</p>
          <ul className="kept">
            {homeless.map((copy) => (
              <Kept
                key={copy.file}
                copy={copy}
                whose="lost"
                drop={() => void paper.dropBefore(copy)}
              />
            ))}
            {versions.map((one) => (
              <Kept
                key={`${one.kept} ${one.file}`}
                copy={one}
                whose={one.whose}
                drop={() => void paper.drop(one)}
              />
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

function Kept({
  copy: { file, text, kept },
  whose,
  drop,
}: {
  copy: Copy;
  whose: "mine" | "file" | "lost";
  drop: () => void;
}) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState<"copied" | "not_copied" | null>(null);
  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied("copied");
    } catch {
      setCopied("not_copied");
    }
  };
  return (
    <li>
      <p>
        <PersonText>{file}</PersonText>{" "}
        <span className="said">{t(`write.kept.${whose}`, { kept: new Date(kept) })}</span>
      </p>
      <Box label={t("write.kept.text", { file })}>
        <PersonText>{text}</PersonText>
      </Box>
      <div className="buttons">
        <Button className="quiet-button" onPress={() => void copyText()}>
          {t("write.kept.copy")}
        </Button>
        <Button className="quiet-button" onPress={drop}>
          {t("write.kept.drop")}
        </Button>
        <p role="status">{copied && t(`write.kept.${copied}`)}</p>
      </div>
    </li>
  );
}
