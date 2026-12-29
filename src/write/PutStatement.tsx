// The statement on the use of AI, put in the text where the person says: they are shown the place first.

import { useEffect, useReducer, useRef, useState } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { Question } from "../question.tsx";
import { PersonText } from "../quoted.tsx";
import { beside, suits } from "./alone.ts";
import type { OpenText } from "./open-text.ts";
import type { Here } from "./place.ts";
import { around, type Change } from "./putting.ts";

export interface Statement {
  /** What is written in the text for it. */
  code: string;
  /** The file that has it already, saved or not. */
  held: () => string | null;
  /** It is in the text, or the person wants it no more. */
  done: () => void;
}

export function PutStatement({ text, statement }: { text: OpenText; statement: Statement }) {
  const { t } = useTranslation();
  const { code, held, done } = statement;
  const [, lookAgain] = useReducer((looks: number) => looks + 1, 0);
  const [asks, setAsks] = useState<Change | null>(null);
  const [isNowhere, setIsNowhere] = useState(false);
  const isPut = useRef(false);
  // The person goes on in the text, once the question that was over it is gone.
  useEffect(() => {
    if (asks !== null || !isPut.current) return;
    isPut.current = false;
    text.focus();
    done();
  }, [asks, text, done]);
  const why = whyNot(statement, text);
  if (why) {
    return (
      <div className="note">
        <p>{t(`write.statement.${why}`, { file: held() })}</p>
        <Button className="quiet-button" onPress={done}>
          {t("write.statement.close")}
        </Button>
      </div>
    );
  }
  const ask = () => {
    // It may have been typed since this was drawn.
    if (whyNot(statement, text)) return lookAgain();
    const place = text.aloneAt(code);
    setIsNowhere(place === null);
    setAsks(place);
  };
  return (
    <div className="note">
      <p>{t("write.statement.says")}</p>
      {isNowhere && (
        <p role="alert" className="wrong">
          {t("write.statement.nowhere")}
        </p>
      )}
      <div className="buttons">
        <Button className="main-button" onPress={ask}>
          {t("write.statement.put")}
        </Button>
        <Button className="quiet-button" onPress={done}>
          {t("write.statement.not_now")}
        </Button>
      </div>
      <Question
        title={t("write.statement.title")}
        open={asks !== null}
        answer={(yes) => {
          if (yes) text.putAlone(code);
          isPut.current = yes;
          setAsks(null);
        }}
        yes={t("write.statement.yes")}
        no={t("write.statement.no")}
      >
        {asks && <Where text={text} place={asks} />}
        <p>
          {t("write.statement.code")} <code data-from="engine">{code}</code>
        </p>
      </Question>
    </div>
  );
}

function whyNot({ code, held }: Statement, text: OpenText): "has" | "other_format" | null {
  if (held() !== null) return "has";
  return suits(code, text.format) ? null : "other_format";
}

/** The words it comes between. */
function Where({ text, place }: { text: OpenText; place: Change }) {
  const { t } = useTranslation();
  const { before, after } = beside(text.here.text, place);
  // As they stand on the screen. In LaTeX a code stays as it is written.
  const usable = text.format === "markdown" ? text.codes.now.state.usable : null;
  const words = (at: Here, side: "before" | "after") => (
    <blockquote>
      <PersonText>{around(at, usable)[side]}</PersonText>
    </blockquote>
  );
  return (
    <>
      <p>{t(before ? "write.statement.behind" : "write.statement.first")}</p>
      {before && words(before, "before")}
      <p>{t(after ? "write.statement.before" : "write.statement.last")}</p>
      {after && words(after, "after")}
    </>
  );
}
