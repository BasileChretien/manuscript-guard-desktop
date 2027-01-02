// The item of a guideline that the person is at: what it asks, in the guideline's own words, what the paper
// answers, and the two ways to answer it. What they give is put before them first, and written on their yes.

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { TextInput } from "../commands/FieldInput.tsx";
import { Doing } from "../commands/InUse.tsx";
import type { Capabilities } from "../engine/capabilities.ts";
import { Not } from "../panel/NotRun.tsx";
import { PaperText } from "../panel/paper-to-read.ts";
import { OutsideText, PersonText } from "../quoted.tsx";
import { AskToAnswer } from "./AskToAnswer.tsx";
import { ChecksSay } from "./ChecksSay.tsx";
import type { ChecklistsOf, Last } from "./checklist.ts";
import { HasSaid } from "./HasSaid.tsx";
import { besides, type Checklist, hasSaid, type Item } from "./told-checklist.ts";

interface Given {
  lists: ChecklistsOf;
  list: Checklist;
  item: Item;
  capabilities: Capabilities;
  /** What is selected in the paper, as it is printed. */
  selected: () => string | null;
  /** Leads to the next one that is not answered, where there is one. */
  next: (() => void) | null;
}

export function ItemAnswer({ lists, list, item, capabilities, selected, next }: Given) {
  const { t } = useTranslation();
  const { doing, waitsFor, asked, last } = useSyncExternalStore(lists.subscribe, () => lists.state);
  const which = { list: list.name, item: item.id };
  const isIts = (one: typeof asked | Last) => one?.list === list.name && one.item === item.id;
  const title = useRef<HTMLHeadingElement>(null);
  const isHeld = doing !== null;
  useEffect(() => {
    // What was pressed is gone once it is written, or asked about no more.
    if (last && document.activeElement === document.body) title.current?.focus();
  }, [last]);
  return (
    <section className="asked" aria-labelledby="item">
      <h2 id="item" ref={title} tabIndex={-1}>
        <OutsideText>
          {item.id} {item.topic}
        </OutsideText>
      </h2>
      <div role="status">
        {last && isIts(last) && last.how === "written" && !doing && (
          <p>{t(`send.item.done.${last.kind}`)}</p>
        )}
      </div>
      {last && isIts(last) && <NotWritten last={last} />}
      {next && !asked && last?.how === "written" && isIts(last) && (
        <Button className="main-button" onPress={next}>
          {t("send.item.next")}
        </Button>
      )}
      <Asks item={item} />
      <h3>{t("send.item.answer")}</h3>
      <HasSaid said={item} />
      {item.note !== null && item.note !== item.topic && (
        <p>
          {t("send.item.note")} <PersonText>{item.note}</PersonText>
        </p>
      )}
      <ChecksSay all={besides(item)} root={lists.root} capabilities={capabilities} />
      <p role="status" className="status">
        {(doing === "writing" || doing === "answered") && (
          <Doing
            says={t(`send.checklists.doing.${doing}`)}
            waitsFor={waitsFor}
            isAnswered={doing === "answered"}
          />
        )}
      </p>
      {asked && isIts(asked) ? (
        <AskToAnswer {...{ lists, list, item, asked }} />
      ) : (
        <>
          <ByWords {...{ lists, which, isHeld, selected }} />
          <ByReason {...{ lists, which, isHeld }} />
          {hasSaid(item) && (
            <Button
              className="quiet-button"
              aria-disabled={isHeld}
              onPress={() => lists.ask(which, { kind: "back" })}
            >
              {t("send.item.back")}
            </Button>
          )}
        </>
      )}
    </section>
  );
}

/** What it asks. */
function Asks({ item: { text, clarification, applies_to: designs, options } }: { item: Item }) {
  const { t } = useTranslation();
  return (
    <>
      <blockquote>
        <OutsideText>{text}</OutsideText>
      </blockquote>
      {clarification !== null && (
        <p>
          <OutsideText>{clarification}</OutsideText>
        </p>
      )}
      {designs.length > 0 && (
        <p>
          {t("send.item.designs")} <OutsideText>{designs.join(", ")}</OutsideText>
        </p>
      )}
      {options.length > 0 && (
        <>
          <p>{t("send.item.options")}</p>
          <ul>
            {options.map(({ score, statement }) => (
              <li key={score}>
                <OutsideText>{`${score}: ${statement}`}</OutsideText>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

interface FormGiven {
  lists: ChecklistsOf;
  which: { list: string; item: string };
  isHeld: boolean;
}

/** The words of the paper that do what the item asks. */
function ByWords({ lists, which, isHeld, selected }: FormGiven & Pick<Given, "selected">) {
  const { t } = useTranslation();
  const [lacks, setLacks] = useState<"selection" | "words" | null>(null);
  const isShown = useSyncExternalStore(
    lists.subscribe,
    () => lists.state.paper instanceof PaperText,
  );
  const { words, where, isPlaced } = lists.typedFor(which);
  const take = () => {
    const quote = selected();
    setLacks(quote === null ? "selection" : null);
    if (quote !== null) lists.type(which, { words: quote, where: "", isPlaced: false });
  };
  const finish = () => {
    if (isHeld || !isShown) return;
    const quote = plain(words);
    setLacks(quote === "" ? "words" : null);
    if (quote === "") return;
    lists.ask(which, { kind: "quote", quote, where: plain(where) || null });
  };
  return (
    <>
      <h3>{t("send.item.by_words")}</h3>
      <Button className="main-button" aria-disabled={!isShown} onPress={() => isShown && take()}>
        {t("send.item.take")}
      </Button>
      <p role="alert">
        {lacks === "selection" && <span className="wrong">{t("reading.nothing")}</span>}
      </p>
      <TextInput
        label={t("send.item.words")}
        help={t("send.item.words_help")}
        value={words}
        change={(now) => lists.type(which, { words: now })}
        wrong={lacks === "words" && words.trim() === "" ? t("wrong.missing") : null}
        long
      />
      {isPlaced && (
        <TextInput
          label={t("send.item.where")}
          help={t("send.item.where_help")}
          value={where}
          change={(now) => lists.type(which, { where: now })}
          wrong={null}
        />
      )}
      <Button className="quiet-button" aria-disabled={isHeld || !isShown} onPress={finish}>
        {t("send.item.words_done")}
      </Button>
    </>
  );
}

/** Why it does not apply. */
function ByReason({ lists, which, isHeld }: FormGiven) {
  const { t } = useTranslation();
  const [isLacking, setLacking] = useState(false);
  const { reason } = lists.typedFor(which);
  const finish = () => {
    if (isHeld) return;
    const why = plain(reason);
    setLacking(why === "");
    if (why !== "") lists.ask(which, { kind: "reason", reason: why });
  };
  return (
    <>
      <h3>{t("send.item.by_reason")}</h3>
      <TextInput
        label={t("send.item.reason")}
        help={t("send.item.reason_help")}
        value={reason}
        change={(now) => lists.type(which, { reason: now })}
        wrong={isLacking && reason.trim() === "" ? t("wrong.missing") : null}
        long
        rows={2}
      />
      <Button className="quiet-button" aria-disabled={isHeld} onPress={finish}>
        {t("send.item.reason_done")}
      </Button>
    </>
  );
}

const plain = (words: string): string => words.trim().toWellFormed();

/** Why nothing was written, or that it is not known. */
function NotWritten({ last }: { last: Last }) {
  const { t } = useTranslation();
  if (last.how === "written") return null;
  if (last.how === "not" || last.how === "not-known") {
    return <Not title={t(`send.item.${last.how === "not" ? "not" : "not_known"}`)} done={last} />;
  }
  const says = last.how === "changed" ? (`changed_${last.of}` as const) : "paper_unread";
  return (
    <div role="alert" className="note">
      <p>{t(`send.item.${says}`)}</p>
    </div>
  );
}
