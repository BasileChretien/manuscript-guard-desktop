import { useTranslation } from "react-i18next";
import { EngineText, PersonText } from "../quoted.tsx";
import { wordsOf } from "./Records.tsx";
import type { Purpose, Use } from "./told.ts";

/** The uses of tools that a declaration names, or that it names none. */
export function Uses({ uses, purposes }: { uses: readonly Use[]; purposes: readonly Purpose[] }) {
  const { t } = useTranslation();
  if (uses.length === 0) return <p>{t("ai_use.declared.none")}</p>;
  return (
    <ul>
      {uses.map((one, at) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: they are shown in their order, and not changed here
        <li key={at}>
          {one.tool ? (
            <PersonText>
              <strong>{one.tool}</strong>
              {one.provider && ` (${one.provider})`}
            </PersonText>
          ) : (
            t("ai_use.use.unnamed")
          )}
          {one.purpose && (
            <span className="said">
              {t("ai_use.records.for")} <EngineText>{wordsOf(one.purpose, purposes)}</EngineText>
            </span>
          )}
          {one.what && (
            <span className="said">
              <PersonText>{one.what}</PersonText>
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
