// The command of a form as it is typed at a terminal. The engine writes it, and runs nothing for it.

import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Box } from "../box.tsx";
import type { Call, EngineClient, Written } from "../engine/client.ts";
import { EngineText, PersonText } from "../quoted.tsx";
import { losesQuotes, typed } from "./typed.ts";

export type Write = EngineClient["line"];

/** How long, in milliseconds, a form is left as it is before the engine is asked for its line. */
const SETTLED = 200;

interface Given {
  /** The same at a terminal as what the form would run, or `null` while something is missing or wrong
   * in it. */
  call: Call | null;
  folder: string;
  write: Write;
}

export function Line({ call, folder, write }: Given) {
  const { t } = useTranslation();
  const written = useWritten(call, write);
  const line = written && "line" in written ? written.line : null;
  return (
    <>
      <h2>{t("line.title")}</h2>
      {!call && <p>{t("line.none")}</p>}
      {written && "said" in written && (
        <p>
          {t("line.refused")} <EngineText>{written.said}</EngineText>
        </p>
      )}
      {call && !(written && "said" in written) && (
        <>
          <p>
            {t(line && losesQuotes(line) ? "line.newer" : "line.in")}{" "}
            <PersonText>{folder}</PersonText>
          </p>
          <Box label={t("line.title")}>
            <EngineText>{line && typed(line)}</EngineText>
          </Box>
        </>
      )}
    </>
  );
}

/** What the engine wrote for this call, and never for the one before: that is no longer the form's. */
function useWritten(call: Call | null, write: Write): Written | null {
  const [last, setLast] = useState<{ asked: string; written: Written | null } | null>(null);
  const asked = call && JSON.stringify(call);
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
