// What the journal is given in the authors' names, as a person reads it: the engine writes it in Markdown,
// and a heading, a word in bold and a raised number are shown as such. Any other mark stays as it is
// written, so that nothing of what is approved is hidden.

import { Fragment, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { EngineText } from "../quoted.tsx";
import type { Approving } from "./assented.ts";

export function Front({ front }: Pick<Approving, "front">) {
  const { t } = useTranslation();
  return front.map(({ part, text }) => (
    <figure key={part} className="front-part">
      <figcaption>{t(`send.assent.approvals.front_of.${part}`)}</figcaption>
      {text.trim() === "" ? (
        <p>{t("send.assent.approvals.front_empty")}</p>
      ) : (
        <blockquote className="version">
          <EngineText>{linesOf(text)}</EngineText>
        </blockquote>
      )}
    </figure>
  ));
}

const linesOf = (text: string): ReactNode =>
  text
    .trim()
    .split("\n")
    .map((line, at) => {
      const heading = /^#{1,6} +(.+)$/.exec(line)?.[1];
      return (
        // biome-ignore lint/suspicious/noArrayIndexKey: they are the lines of one text, in order
        <Fragment key={at}>
          {at > 0 && "\n"}
          {heading === undefined ? marked(line) : <strong>{marked(heading)}</strong>}
        </Fragment>
      );
    });

const MARKED = /(\\[!-/:-@[-`{-~]|\*\*[^*]+\*\*|\^[^\s^]+\^)/;
/** A sign that is no mark, since a `\` stands before it. No letter is one. */
const ESCAPED = /^\\[!-/:-@[-`{-~]$/;

/** A line with its words in bold and its raised numbers. */
const marked = (line: string): ReactNode =>
  line.split(MARKED).map((piece, at) => {
    if (ESCAPED.test(piece)) return piece.slice(1);
    const isMarked = MARKED.test(piece);
    const Mark = !isMarked ? Fragment : piece.startsWith("**") ? "strong" : "sup";
    const width = piece.startsWith("**") ? 2 : 1;
    // biome-ignore lint/suspicious/noArrayIndexKey: they are the pieces of one line, in order
    return <Mark key={at}>{isMarked ? piece.slice(width, -width) : piece}</Mark>;
  });
