// The files of an audit, which the person saves where they want.

import { useState } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { Box } from "../box.tsx";
import { OutsideText } from "../quoted.tsx";
import { type AuditFile, isOnlyNotOpened, saidOf } from "../shell/audit-files.ts";

interface Given {
  files: readonly AuditFile[];
  /** What the paper's file is called, for the name proposed. */
  paper: string;
  /** Gives whether the person chose a place. */
  save: (which: AuditFile, name: string) => Promise<boolean>;
}
/** Why the person does not have the file before them, and what Windows said of it. */
interface Fault {
  why: "not-saved" | "not-opened";
  said: string;
}

export function Save({ files, paper, save }: Given) {
  const { t } = useTranslation();
  const [went, setWent] = useState<"saved" | Fault | null>(null);
  const press = async (which: AuditFile) => {
    setWent(null);
    try {
      if (await save(which, t(`audit.name_${which}`, { paper }))) setWent("saved");
    } catch (error) {
      setWent({ why: isOnlyNotOpened(error) ? "not-opened" : "not-saved", said: saidOf(error) });
    }
  };
  const fault = went === "saved" ? null : went;
  return (
    <>
      <div className="buttons">
        {files.map((which) => (
          <Button key={which} className="quiet-button" onPress={() => void press(which)}>
            {t(`audit.save_${which}`)}
          </Button>
        ))}
      </div>
      <p role="status" className="status">
        {went === "saved" ? t("audit.saved") : fault && t(`audit.faults.${fault.why}`)}
      </p>
      {fault && (
        <Box label={t(`audit.faults.${fault.why}`)}>
          <OutsideText>{fault.said}</OutsideText>
        </Box>
      )}
    </>
  );
}
