// What is in the pack that is there, what became of it since it was made, and the way to its folder.

import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { NotOpened, Said, usePressed } from "../build/After.tsx";
import type { Documents } from "../build/build.ts";
import { placed } from "../findings/findings.ts";
import { EngineText, OutsideText } from "../quoted.tsx";
import { paperOf, those } from "./pack.ts";
import { foundOf, KINDS, type Pack, type There } from "./there.ts";

const SINCE = ["changed", "missing", "unreadable"] as const;

interface Given {
  pack: Pack;
  there: There;
  root: string;
  documents: Pick<Documents, "show">;
}

export function InPack({ pack, there, root, documents }: Given) {
  const { t } = useTranslation();
  const { refused, press } = usePressed();
  const paper = paperOf(pack);
  const title = t("send.pack.files");
  const { folder, unlisted } = there;
  return (
    <>
      <Said title={t("send.pack.found")} all={foundOf(there).map(({ message }) => message)} />
      <h3>{title}</h3>
      <ul aria-label={title}>
        {[...KINDS, null].map((kind) => {
          // One the app has no word for is named without one.
          const names = pack.files.filter((one) => wordOf(one.kind) === kind);
          if (names.length === 0) return null;
          return (
            <li key={kind}>
              {kind && t(`send.pack.kinds.${kind}`)}{" "}
              <EngineText>{names.map((one) => one.name).join(", ")}</EngineText>
            </li>
          );
        })}
      </ul>
      {SINCE.map((since) => {
        const names = those(pack, since);
        if (names.length === 0) return null;
        return (
          <p key={since}>
            {t(`send.pack.since.${since}`)} <EngineText>{names.join(", ")}</EngineText>
          </p>
        );
      })}
      {unlisted.length > 0 && (
        <p>
          {t("send.pack.unlisted")} <OutsideText>{unlisted.join(", ")}</OutsideText>
        </p>
      )}
      <p>
        {t("send.pack.where")} <EngineText>{placed(folder, root)}</EngineText>
      </p>
      {paper !== null && (
        <Button className="main-button" onPress={() => void press(documents.show, paper)}>
          {t("send.pack.show")}
        </Button>
      )}
      <NotOpened refused={refused} />
    </>
  );
}

const wordOf = (kind: string | null) => KINDS.find((one) => one === kind) ?? null;
