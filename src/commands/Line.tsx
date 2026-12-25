// The command of a form as it is typed at a terminal. The engine writes it, and runs nothing for it.

import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Box } from "../box.tsx";
import type { EngineClient, Job, Written } from "../engine/client.ts";
import { EngineText, PersonText } from "../quoted.tsx";
import { losesQuotes, typed } from "./typed.ts";

export type Write = EngineClient["line"];

/** How long, in milliseconds, a form is left as it is before the engine is asked for its line. */
const SETTLED = 200;

interface Given {
  /** What the form would run, or `null` while something is missing or wrong in it. */
  job: Job | null;
  write: Write;
}

export function Line({ job, write }: Given) {
  const { t } = useTranslation();
  const written = useWritten(job, write);
  const line = written && "line" in written ? written.line : null;
  return (
    <>
      <h2>{t("line.title")}</h2>
      {!job && <p>{t("line.none")}</p>}
      {written && "said" in written && (
        <p>
          {t("line.refused")} <EngineText>{written.said}</EngineText>
        </p>
      )}
      {job && !(written && "said" in written) && (
        <>
          <p>
            {t(line && losesQuotes(line) ? "line.newer" : "line.in")}{" "}
            <PersonText>{job.folder}</PersonText>
          </p>
          <Box label={t("line.title")}>
            <EngineText>{line && typed(line)}</EngineText>
          </Box>
        </>
      )}
    </>
  );
}

/** What the engine wrote for this job, and never for the one before: that is no longer the form's. */
function useWritten(job: Job | null, write: Write): Written | null {
  const [last, setLast] = useState<{ asked: string; written: Written | null } | null>(null);
  const asked = job && JSON.stringify(job);
  useEffect(() => {
    if (asked === null) return;
    let wanted = true;
    const later = setTimeout(async () => {
      const written = await write(JSON.parse(asked));
      if (wanted) setLast({ asked, written });
    }, SETTLED);
    return () => {
      wanted = false;
      clearTimeout(later);
    };
  }, [asked, write]);
  return last !== null && last.asked === asked ? last.written : null;
}
