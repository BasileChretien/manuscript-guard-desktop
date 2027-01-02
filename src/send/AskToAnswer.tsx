import { useEffect, useRef } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { OutsideText, PersonText } from "../quoted.tsx";
import type { Asked, ChecklistsOf } from "./checklist.ts";
import { HasSaid } from "./HasSaid.tsx";
import { type Checklist, hasSaid, type Item, type Said } from "./told-checklist.ts";

interface Given {
  lists: ChecklistsOf;
  list: Checklist;
  item: Item;
  asked: Asked;
}

const NOTHING: Said = { where: null, quote: null, not_applicable: null };

function saidBy({ answer }: Asked): Said {
  if (answer.kind === "quote") return { ...NOTHING, quote: answer.quote, where: answer.where };
  return answer.kind === "reason" ? { ...NOTHING, not_applicable: answer.reason } : NOTHING;
}

/** What is written, in the place of what, and the question. It takes the focus as it comes. */
export function AskToAnswer({ lists, list, item, asked }: Given) {
  const { t } = useTranslation();
  const note = useRef<HTMLDivElement>(null);
  useEffect(() => note.current?.focus(), []);
  const isHeld = lists.state.doing !== null;
  const isBack = asked.answer.kind === "back";
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset would be a part of a form, and this is a question
    <div ref={note} className="note asks" role="group" aria-labelledby="answer-item" tabIndex={-1}>
      <h3 id="answer-item">
        {t(`send.item.ask.${isBack ? "back" : "title"}`)}{" "}
        <OutsideText>
          {item.id} {item.topic}
        </OutsideText>
      </h3>
      {isBack ? <p>{t("send.item.ask.back_says")}</p> : <HasSaid said={saidBy(asked)} />}
      {!isBack && hasSaid(item) && <p>{t("send.item.ask.instead")}</p>}
      {list.file !== null && (
        <p>
          {t("send.item.ask.file")} <PersonText>{list.file}</PersonText>
        </p>
      )}
      {asked.answer.kind === "quote" && <p>{t("send.item.ask.held")}</p>}
      <div className="buttons">
        <Button
          className="main-button"
          aria-disabled={isHeld}
          onPress={() => !isHeld && void lists.give()}
        >
          {t(`send.item.ask.${isBack ? "back_yes" : "yes"}`)}
        </Button>
        <Button
          className="quiet-button"
          aria-disabled={isHeld}
          onPress={() => !isHeld && lists.notYet()}
        >
          {t("send.item.ask.no")}
        </Button>
      </div>
    </div>
  );
}
