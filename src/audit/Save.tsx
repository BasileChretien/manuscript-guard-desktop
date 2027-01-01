// The files of an audit, which the person saves where they want.

import { useState } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { Box } from "../box.tsx";
import { OutsideText } from "../quoted.tsx";
import { type AuditFile, saidOf } from "../shell/audit-files.ts";

interface Given {
  files: readonly AuditFile[];
  /** What the paper's file is called, for the name proposed. */
  paper: string;
  /** Gives whether the person chose a place. */
  save: (which: AuditFile, name: string) => Promise<boolean>;
}

export function Save({ files, paper, save }: Given) {
  const { t } = useTranslation();
  const [went, setWent] = useState<{ saved: boolean; said?: string } | null>(null);
  const press = async (which: AuditFile) => {
    setWent(null);
    try {
      if (await save(which, t(`audit.name_${which}`, { paper }))) setWent({ saved: true });
    } catch (error) {
      setWent({ saved: false, said: saidOf(error) });
    }
  };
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
        {went && t(went.saved ? "audit.saved" : "audit.faults.not-saved")}
      </p>
      {went?.said && (
        <Box label={t("audit.faults.not-saved")}>
          <OutsideText>{went.said}</OutsideText>
        </Box>
      )}
    </>
  );
}
