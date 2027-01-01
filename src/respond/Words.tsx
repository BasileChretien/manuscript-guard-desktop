import { useTranslation } from "react-i18next";
import { PersonText } from "../quoted.tsx";

/** What a person wrote, in the paragraphs they wrote it in. */
export function Words({ children }: { children: string }) {
  return (
    <blockquote className="words">
      <PersonText>{children}</PersonText>
    </blockquote>
  );
}

/** The words of a change, beside those that come nearest in what the journal received. */
export function Beside({
  label,
  words,
  nearest,
}: {
  /** What is said of the words of the change. */
  label: string;
  words: string;
  nearest: string;
}) {
  const { t } = useTranslation();
  return (
    <div className="beside">
      <div>
        <p>{label}</p>
        <Words>{words}</Words>
      </div>
      <div>
        <p>{t("respond.nearest")}</p>
        <Words>{nearest}</Words>
      </div>
    </div>
  );
}
