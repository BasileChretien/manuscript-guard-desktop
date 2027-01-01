// What a pack that was asked for leaves: why there is none, or what is not in it, and what is still to do
// before the person sends it.

import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { BringIn, Copies, Said } from "../build/After.tsx";
import { type Documents, isUnfinished } from "../build/build.ts";
import type { Run } from "../commands/desk.ts";
import type { Entries } from "../commands/form.ts";
import type { Command } from "../engine/capabilities.ts";
import { EngineText } from "../quoted.tsx";
import { insteadOf, toldOf } from "./pack.ts";

interface Given {
  run: Run;
  documents: Documents;
  /** Has it made with the citations as plain text. */
  plain: () => void;
  /** The engine's `import`, where it has one. */
  importing: Command | null;
  /** Opens a tool with this filled in. */
  open: (command: Command, filled: Entries) => void;
}

export function AfterPack({ run, documents, plain, importing, open }: Given) {
  const { t } = useTranslation();
  // The documents it had made by then are the build's.
  if (isUnfinished(run)) return <p>{t("build.unfinished")}</p>;
  const told = toldOf(run);
  if (!told) return null;
  const { pack, error, absent, before, copied } = told;
  return (
    <>
      <Said
        title={t(pack ? "build.why_held" : "build.why_not")}
        all={error === null ? [] : [error]}
      />
      {insteadOf(run).map((says) => (
        <div key={says}>
          <p>
            <EngineText>{says}</EngineText>
          </p>
          <p>{t("build.instead.plain_help")}</p>
          <Button className="quiet-button" onPress={plain}>
            {t("send.pack.plain")}
          </Button>
        </div>
      ))}
      {pack && <Said title={t("build.before")} all={before} />}
      {pack && <Said title={t("send.pack.absent")} all={absent} />}
      {pack && told.plain !== null && (
        <p>
          {t("build.plain")} <EngineText>{told.plain}</EngineText>
        </p>
      )}
      <Copies
        copied={copied}
        documents={documents}
        more={(one) => <BringIn copied={one} importing={importing} open={open} />}
      />
    </>
  );
}
