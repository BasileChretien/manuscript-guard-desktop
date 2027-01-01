// What there is beside the findings once an audit or a comparison has ended: what can be done next, the
// files to save, and those that are missing.

import { useTranslation } from "react-i18next";
import type { Run } from "../commands/desk.ts";
import { nameOf } from "../commands/paths.ts";
import type { Command } from "../engine/capabilities.ts";
import { EngineText, OutsideText } from "../quoted.tsx";
import { type Asked, type Audit, filesOf, lookedUp, type Missing } from "./audit.ts";
import { Save } from "./Save.tsx";
import { WouldSend } from "./TheirPaper.tsx";

interface Given {
  command: Command;
  run: Run;
  audit: Audit;
  /** Asks for a yes to what sends something. */
  ask: (audit: Asked) => void;
}

export function After({ command, run, audit, ask }: Given) {
  const { t } = useTranslation();
  const last = audit.last(command);
  if (run.kind !== "ended" || !run.report || !last) return null;
  return (
    <>
      {last.tells && (
        <WouldSend audit={last} busy={audit.isReading} lookUp={() => ask(lookedUp(last))} />
      )}
      {audit.hasFilesOf(command) ? (
        <TheFiles run={run} audit={audit} last={last} />
      ) : (
        last.files.length > 0 && <p>{t("audit.files_went")}</p>
      )}
    </>
  );
}

function TheFiles({ run, audit, last }: { run: Run; audit: Audit; last: Asked }) {
  const { t } = useTranslation();
  const files = filesOf(run);
  if (!files) return <p>{t("audit.unread_files")}</p>;
  const { written, missing } = files;
  const { refused } = audit;
  return (
    <>
      {refused !== null && (
        <p>
          {t("audit.faults.no-folder")} <OutsideText>{refused}</OutsideText>
        </p>
      )}
      {missing.length > 0 && <NotWritten missing={missing} />}
      {written.includes("draft") && <p>{t("audit.draft_is")}</p>}
      {written.includes("cited") && <p>{t("audit.cited_is")}</p>}
      {written.length > 0 && last.whose === "theirs" && <p>{t("audit.quote_it")}</p>}
      {written.length > 0 && (
        <Save
          files={written}
          paper={nameOf(last.paper)}
          save={(which, name) => audit.save(last, which, name)}
        />
      )}
    </>
  );
}

function NotWritten({ missing }: { missing: readonly Missing[] }) {
  const { t } = useTranslation();
  return (
    <>
      <h2>{t("audit.not_written")}</h2>
      <ul aria-label={t("audit.not_written")}>
        {missing.map(({ file, why }) => (
          <li key={why}>
            {file && <>{t(`audit.missing_${file}`)} </>}
            <EngineText>{why}</EngineText>
          </li>
        ))}
      </ul>
    </>
  );
}
