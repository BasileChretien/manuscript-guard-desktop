import { useTranslation } from "react-i18next";
import { PersonText } from "../quoted.tsx";
import { hasSaid, type Said } from "./told-checklist.ts";

/** What the paper answers. */
export function HasSaid({ said }: { said: Said }) {
  const { t } = useTranslation();
  const { quote, where, not_applicable: reason } = said;
  if (!hasSaid(said)) return <p>{t("send.item.none")}</p>;
  return (
    <>
      {quote !== null && (
        <>
          <p>{t("send.item.words_are")}</p>
          <blockquote>
            <PersonText>{quote}</PersonText>
          </blockquote>
        </>
      )}
      {where !== null && (
        <p>
          {t(`send.item.${quote === null ? "names" : "under"}`)} <PersonText>{where}</PersonText>
        </p>
      )}
      {reason !== null && (
        <>
          <p>{t("send.item.excluded")}</p>
          <blockquote>
            <PersonText>{reason}</PersonText>
          </blockquote>
        </>
      )}
    </>
  );
}
