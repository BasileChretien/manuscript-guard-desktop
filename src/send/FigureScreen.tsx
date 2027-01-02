// One figure of the paper, for a person to look at: the picture beside its caption and its text for blind
// readers, who looked at it before, and what they see in it themselves.

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import type { Documents } from "../build/build.ts";
import type { Typed } from "../build/saved-first.tsx";
import { Card } from "../card.tsx";
import type { Capabilities } from "../engine/capabilities.ts";
import { GateName, OneFinding } from "../findings/OneFinding.tsx";
import { Not } from "../panel/NotRun.tsx";
import type { Followed } from "../project/of-paper.ts";
import { PersonText } from "../quoted.tsx";
import { FigureNotKept } from "./FigureNotKept.tsx";
import { FigurePicture } from "./FigurePicture.tsx";
import { type FiguresOf, figureAt, hasWords, hiddenBy } from "./figures.ts";
import { LookedAt } from "./LookedAt.tsx";
import { LookForm } from "./LookForm.tsx";
import { drawnOf } from "./pictures.ts";
import { type Figure, isLookedAt, type Question } from "./told-figures.ts";
import { usePicture } from "./use-picture.ts";

interface Given {
  figures: FiguresOf;
  /** The figure's file, by the engine's name. */
  file: string;
  project: Followed;
  /** The paper's text. What is said of a caption is of what is saved. */
  text: Pick<Typed, "subscribe" | "unsaved">;
  documents: Documents;
  capabilities: Capabilities;
  back: () => void;
}

export function FigureScreen(given: Given) {
  const { figures, file, project, back } = given;
  const { t } = useTranslation();
  const { told, failed, old } = useSyncExternalStore(figures.subscribe, () => figures.state);
  useEffect(() => figures.enter(project), [figures, project]);
  const figure = figureAt(told, file);
  // It can have come to that while the page is open.
  const hidden = told && figure && hiddenBy(told, figure);
  return (
    <Card title={t("send.figure.title")} focused>
      <p>
        <PersonText>{file}</PersonText>
      </p>
      <div className="buttons">
        <Button className="quiet-button" onPress={back}>
          {t("send.figure.back")}
        </Button>
      </div>
      {failed && <Not title={t("send.figures.failed")} done={failed} />}
      {failed && told && <p className="note">{t("project.old")}</p>}
      {old && told && !failed && <p className="note">{t("send.figures.old")}</p>}
      <FigureNotKept figures={figures} />
      {told && !figure && <p className="wrong">{t("send.figure.gone")}</p>}
      {hidden !== null && <p className="wrong">{t(`send.figure.${hidden}`)}</p>}
      {told && figure && hidden === null && (
        <Shown {...given} figure={figure} questions={told.questions} />
      )}
    </Card>
  );
}

function Shown({
  figures,
  figure,
  questions,
  text,
  documents,
  capabilities,
}: Given & { figure: Figure; questions: readonly Question[] }) {
  const seen = usePicture(figures, figure, drawnOf(figure));
  const { doing, filed } = useSyncExternalStore(figures.subscribe, () => figures.state);
  const isBefore = doing === "filing" && filed?.figure === figure.file;
  return (
    <div className="figure">
      <FigurePicture {...{ figure, seen, documents }} root={figures.root} />
      <div className="figure-words">
        <Words figure={figure} text={text} />
        <LookedAt {...{ figure, questions, isBefore }} />
        <Checked {...{ figure, capabilities }} root={figures.root} />
        <Yours {...{ figures, figure, questions, isBefore }} seen={seen.digest} />
      </div>
    </div>
  );
}

/** What is said beside the picture, or to who cannot see it. */
function Words({ figure, text }: { figure: Figure; text: Given["text"] }) {
  const { t } = useTranslation();
  const { legend, alt, alt_file: file } = figure;
  const isUnsaved = useSyncExternalStore(text.subscribe, () => text.unsaved.length > 0);
  return (
    <>
      <h2>{t("send.figure.caption")}</h2>
      {legend ? (
        <blockquote>
          <PersonText>{legend.text}</PersonText>
        </blockquote>
      ) : (
        <p>{t("send.figure.no_caption")}</p>
      )}
      {isUnsaved && <p className="note">{t("send.figure.unsaved")}</p>}
      <h2>{t("send.figure.alt")}</h2>
      {alt !== null ? (
        <blockquote>
          <PersonText>{alt}</PersonText>
        </blockquote>
      ) : (
        <p>{t("send.figure.no_alt")}</p>
      )}
      <p>
        {t("send.figure.alt_file")} <PersonText>{file}</PersonText>
      </p>
    </>
  );
}

/** What the page says itself, of the same reading. */
const SAID: readonly string[] = [
  "figure-unreviewed",
  "figure-review-stale",
  "figure-review-incomplete",
  "figure-review-check-failed",
  "figure-review-concerns",
  "figure-review-finding",
];

/** What the checks say of its reading, beside that. */
function Checked({
  figure,
  capabilities,
  root,
}: {
  figure: Figure;
  capabilities: Capabilities;
  root: string;
}) {
  const { t } = useTranslation();
  const all = figure.findings.filter(({ code }) => !SAID.includes(code));
  if (all.length === 0) return null;
  return (
    <section aria-labelledby="checked-figure">
      <h2 id="checked-figure">{t("send.figure.checks")}</h2>
      <ul className="findings">
        {all.map((one, at) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: two findings can share a key
          <li key={`${one.key} ${at}`} data-severity={one.severity}>
            <OneFinding
              finding={one}
              folder={root}
              from={<GateName id={one.gate} capabilities={capabilities} />}
            >
              {null}
            </OneFinding>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What the person sees in it. The questions come with the picture: nobody answers one without it. */
function Yours({
  figures,
  figure,
  questions,
  seen,
  isBefore,
}: {
  figures: FiguresOf;
  figure: Figure;
  questions: readonly Question[];
  /** The digest of the picture that they were shown last. */
  seen: string | null;
  /** Whether theirs was filed, and the engine has not said so yet. */
  isBefore: boolean;
}) {
  const { t } = useTranslation();
  const { filed, begun } = useSyncExternalStore(figures.subscribe, () => figures.state);
  const [isAsked, setAsked] = useState(false);
  const note = useRef<HTMLDivElement>(null);
  const its = filed?.figure === figure.file ? filed : null;
  useEffect(() => {
    if (!its) return;
    setAsked(false);
    note.current?.focus();
  }, [its]);
  const isBegun = begun.some((one) => one.file === figure.file && hasWords(one));
  // Where somebody has looked at it as it is now, another look is theirs to ask for.
  const isOpen = isBegun || isAsked || (!isLookedAt(figure) && !its);
  return (
    <section aria-labelledby="your-look">
      <h2 id="your-look">{t("send.figure.yours")}</h2>
      {its && (
        <div ref={note} className="note" role="status" tabIndex={-1}>
          <p>
            {t("send.figure.filed")} <PersonText>{its.file}</PersonText>
          </p>
          {its.earlier !== null && (
            <p>
              {t("send.figure.filed_earlier")} <PersonText>{its.earlier}</PersonText>
            </p>
          )}
        </div>
      )}
      {!isOpen && !isBefore && (
        <div className="buttons apart">
          <Button className="quiet-button" onPress={() => setAsked(true)}>
            {t("send.figure.look_too")}
          </Button>
        </div>
      )}
      {isOpen && seen === null && <p>{t("send.figure.first")}</p>}
      {isOpen && seen !== null && (
        <LookForm {...{ figures, figure, questions }} isSeen={seen === figure.content_sha256} />
      )}
    </section>
  );
}
