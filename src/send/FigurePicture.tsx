// The picture of a figure, and its files, each of which the person can open in its own program.

import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { NotOpened, usePressed } from "../build/After.tsx";
import type { Documents } from "../build/build.ts";
import { calledIn, inFolder } from "../commands/paths.ts";
import { OutsideText, PersonText } from "../quoted.tsx";
import { drawnOf, isOpened, typeOf } from "./pictures.ts";
import type { Figure } from "./told-figures.ts";
import type { Seen } from "./use-picture.ts";

interface Given {
  figure: Figure;
  root: string;
  seen: Seen;
  documents: Documents;
}

export function FigurePicture({ figure, root, seen, documents }: Given) {
  const { t } = useTranslation();
  const { refused, press } = usePressed();
  const { url, fault, isBroken, drawn, opened } = seen;
  const file = drawnOf(figure);
  const isDrawn = file !== null;
  // The engine names one outside the paper's folder so, and does not say that it is there.
  const isBare = !figure.file.includes("/");
  // It is as sharp at any size.
  const scales = file !== null && typeOf(file) === "image/svg+xml";
  const opens = (how: "open" | "show", file: string) =>
    press(
      async (path) => {
        await documents[how](path);
        // One that the app opens in no program is opened by the person, from its folder.
        if (how === "open" || !isOpened(file)) opened();
      },
      inFolder(root, file),
    );
  return (
    <div className="picture">
      {url !== null && !isBroken && (
        <img
          key={url}
          src={url}
          className={scales ? "scales" : undefined}
          alt={t("send.figure.picture_of", { name: figure.name })}
          onLoad={() => drawn(url, true)}
          onError={() => drawn(url, false)}
        />
      )}
      {isBare && fault === null && <p className="note">{t("send.figure.bare")}</p>}
      {!isDrawn && <p className="note">{t("send.figure.not_drawn")}</p>}
      {isDrawn && url === null && fault === null && <p>{t("send.figure.reading_picture")}</p>}
      {isBroken && <p className="wrong">{t("send.figure.broken")}</p>}
      {fault !== null && (
        <>
          <p className="wrong">
            {t("send.figure.not_read")} <OutsideText>{fault}</OutsideText>
          </p>
          <p>{t("send.figure.outside")}</p>
        </>
      )}
      <ul className="built" aria-label={t("send.figure.files")}>
        {figure.files.map((file) => {
          const name = calledIn(file);
          return (
            <li key={file}>
              <p className="built-what">
                <PersonText>{file}</PersonText>
              </p>
              <div className="buttons">
                {isOpened(file) && (
                  <Button className="quiet-button" onPress={() => void opens("open", file)}>
                    {t("build.open", { name })}
                  </Button>
                )}
                <Button className="quiet-button" onPress={() => void opens("show", file)}>
                  {t("build.show", { name })}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      <NotOpened refused={refused} />
    </div>
  );
}
