// What a Word file brings: whose names are in it, each change of the text, what is left for the person to do
// by hand, and the comments. Nothing of it is written before their yes. The words in it are the co-author's.

import { type ReactNode, useEffect, useId, useRef } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { Legend, Pieces } from "../assistant/Proposed.tsx";
import { NotAllSaved, type Typed, useSavedFirst } from "../build/saved-first.tsx";
import { calledIn } from "../commands/paths.ts";
import { Not } from "../panel/NotRun.tsx";
import { EngineText, PersonText } from "../quoted.tsx";
import { Words } from "../respond/Words.tsx";
import { wordsBeside } from "../write/differences.ts";
import type { CoAuthorsOf } from "./co-authors.ts";
import { Lines, When } from "./shared.tsx";
import {
  bringsNew,
  type CameInWord,
  type Change,
  type Item,
  LEFT,
  type Left,
  type Noted,
  namesIn,
  THINGS,
  type WordLook,
} from "./word-file.ts";

/** The paper's text, which is saved before a change is written in it. */
export interface InText {
  text: Typed;
  /** Leads to where it is written. */
  write: () => void;
}

interface Given extends InText {
  came: CameInWord;
  people: CoAuthorsOf;
  isAtWork: boolean;
  /** The way to the engine's own tool, for what this page does not do. */
  tool: ReactNode;
}

export function FromWord({ came, people, isAtWork, tool, ...inText }: Given) {
  const { t } = useTranslation();
  const { file, isForced, look, failed, went } = came;
  const heading = useRef<HTMLHeadingElement>(null);
  // It takes the place of the button that asked for it, or of nothing where the file was dropped.
  useEffect(() => {
    const at = document.activeElement;
    const own = heading.current?.closest("section");
    const isHere = at?.matches("body, h1") || (own?.contains(at) ?? false);
    if ((look || failed) && isHere) heading.current?.focus();
  }, [look, failed]);
  if (!look && !failed) return null;
  const isIn = went === "recorded";
  const isInText = isIn && (look?.changes.length ?? 0) > 0;
  return (
    <div className="came-back">
      <h3 ref={heading} tabIndex={-1}>
        {t(`co_authors.in_word.${isInText ? "is_in" : isIn ? "on_record" : "title"}`)}
      </h3>
      {went === "changed" && (
        <p role="alert" className="wrong">
          {t("co_authors.in_word.changed")}
        </p>
      )}
      {went === "refused" && !failed && (
        <p role="alert" className="wrong">
          {t("co_authors.in_word.not_in")}
        </p>
      )}
      {failed && (
        <Not
          title={t(
            went === null
              ? "co_authors.look.failed"
              : went === "not-known"
                ? "co_authors.in_word.not_known"
                : "co_authors.in_word.not_in",
          )}
          done={failed}
        />
      )}
      {look && <Brings file={file} look={look} isIn={isIn} />}
      {look?.refused && (
        <Refused
          refused={look.refused}
          force={
            look.refused.force && !isForced && !isIn
              ? () => !isAtWork && void people.bringWord(file, true)
              : null
          }
          tool={tool}
        />
      )}
      {look && !isIn && <Yes look={look} people={people} isAtWork={isAtWork} {...inText} />}
      <div className="buttons">
        {!isIn && (
          <Button
            className="quiet-button"
            aria-disabled={isAtWork}
            onPress={() => !isAtWork && void people.bringWord(file, isForced)}
          >
            {t("co_authors.look.again")}
          </Button>
        )}
        <Button
          className="quiet-button"
          aria-disabled={isAtWork}
          onPress={() => people.leaveWord()}
        >
          {t(isIn ? "co_authors.look.close" : "co_authors.look.leave")}
        </Button>
      </div>
    </div>
  );
}

function Brings({ file, look, isIn }: { file: string; look: WordLook; isIn: boolean }) {
  const { t } = useTranslation();
  const id = useId();
  const { part, screened, changes, left, comments, records, notes } = look;
  const hasMarks = [...(isIn ? [] : changes), ...left.flatMap(({ items }) => items)].some(
    ({ was, now }) => was !== null && now !== null && was !== now,
  );
  return (
    <article className="returned" aria-labelledby={id}>
      <h4 id={id}>
        <PersonText>{calledIn(file)}</PersonText>
      </h4>
      <Whose names={namesIn(look)} />
      {part === "supplement" && <p>{t("co_authors.in_word.supplement")}</p>}
      {screened.said.length > 0 && (
        <>
          <p className="wrong">{t("co_authors.file.hidden")}</p>
          <Lines lines={screened.said} />
        </>
      )}
      {hasMarks && <Legend />}
      {changes.length > 0 &&
        (isIn ? (
          <p>{t("co_authors.in_word.taken", { count: changes.length })}</p>
        ) : (
          <Listed title={t("co_authors.in_word.changes", { count: changes.length })}>
            {changes.map((one) => (
              <li key={one.paragraph}>
                <OneChange change={one} />
              </li>
            ))}
          </Listed>
        ))}
      {left.length > 0 && (
        <Listed title={t("co_authors.in_word.left")}>
          {left.map((one, at) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: two can be of one kind and read alike
            <li key={at} data-severity="fail">
              <OneLeft left={one} />
            </li>
          ))}
        </Listed>
      )}
      <Comments comments={comments} isIn={isIn} />
      {records.map(
        ({ file: record, refused, kept, reworded }) =>
          (refused !== null || kept > 0 || reworded.length > 0) && (
            <div key={record}>
              {refused !== null && (
                <p>
                  <span className="wrong">{t("co_authors.in_word.not_filed")}</span>{" "}
                  <EngineText>{refused}</EngineText>
                </p>
              )}
              {kept > 0 && <p>{t("co_authors.in_word.kept", { count: kept })}</p>}
              {reworded.length > 0 && (
                <p>{t("co_authors.notes.reworded", { count: reworded.length })}</p>
              )}
            </div>
          ),
      )}
      <OfTheTool look={look} />
      <Lines lines={notes} />
    </article>
  );
}

/** Whose it is, which is what Word wrote in it and no more. */
function Whose({ names }: { names: string[] }) {
  const { t } = useTranslation();
  if (names.length === 0) return <p className="note">{t("co_authors.in_word.nobody")}</p>;
  return (
    <p className="note">
      {t("co_authors.in_word.names", { count: names.length })}{" "}
      <PersonText>{names.join(", ")}</PersonText>
      <span className="said">{t("co_authors.in_word.claims")}</span>
    </p>
  );
}

function Listed({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <p>{title}</p>
      <ul className="findings" aria-label={title}>
        {children}
      </ul>
    </>
  );
}

function Place({ of: { file, line } }: { of: Pick<Item, "file" | "line"> }) {
  const { t } = useTranslation();
  if (file === null) return null;
  return (
    <p className="where">
      <PersonText>{file}</PersonText> {line !== null && t("findings.line", { line })}
    </p>
  );
}

function OneChange({ change }: { change: Change }) {
  const { t } = useTranslation();
  const { was, now, moved, plain } = change;
  return (
    <>
      <Place of={change} />
      {moved && <p>{t("co_authors.in_word.moved")}</p>}
      {was === now ? <Words>{now}</Words> : <Pieces pieces={wordsBeside(was, now)} isOwn />}
      {plain.length > 0 && (
        <p>
          {t("co_authors.in_word.plain")} <PersonText>{plain.join(", ")}</PersonText>
        </p>
      )}
    </>
  );
}

const isOf = <One extends string>(all: readonly One[], one: string): one is One =>
  all.some((each) => each === one);

function OneLeft({ left: { kind, why, items } }: { left: Left }) {
  const { t } = useTranslation();
  return (
    <>
      <p>
        <strong>{t(`co_authors.in_word.kind.${isOf(LEFT, kind) ? kind : "other"}`)}</strong>
      </p>
      {items.map((one, at) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: two can read alike
        <OneItem key={at} item={one} />
      ))}
      <Lines lines={why} />
    </>
  );
}

function OneItem({ item }: { item: Item }) {
  const { t } = useTranslation();
  const { what, was, now } = item;
  return (
    <>
      <Place of={item} />
      {was === null && now === null && (
        <p>{t(`co_authors.in_word.thing.${isOf(THINGS, what) ? what : "other"}`)}</p>
      )}
      {was !== null && now !== null && was !== now ? (
        <Pieces pieces={wordsBeside(was, now)} isOwn />
      ) : (
        (was ?? now) !== null && (
          <>
            {was === null && <p>{t("co_authors.in_word.came")}</p>}
            {now === null && <p>{t("co_authors.in_word.stood")}</p>}
            <Words>{was ?? now ?? ""}</Words>
          </>
        )
      )}
    </>
  );
}

/** The comments, each until it is in its record: below on the page each is then shown, to be answered. */
function Comments({ comments, isIn }: { comments: Noted[]; isIn: boolean }) {
  const { t } = useTranslation();
  if (comments.length === 0) return null;
  if (isIn) return <p>{t("co_authors.in_word.filed", { count: comments.length })}</p>;
  return (
    <Listed title={t("co_authors.in_word.comments", { count: comments.length })}>
      {comments.map((one) => (
        <li key={one.key}>
          <p>
            <PersonText>{one.by}</PersonText>
            {one.date !== "" && (
              <span className="said">
                <When at={one.date} />
              </span>
            )}
          </p>
          <Place of={one} />
          {one.words !== "" && (
            <p>
              {t("co_authors.notes.on")} <PersonText>{one.words}</PersonText>
            </p>
          )}
          {one.text === "" ? <p>{t("co_authors.comments.no_words")}</p> : <Words>{one.text}</Words>}
          {one.replies.map(({ by, text }, at) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: one person can reply twice alike
            <div key={at}>
              <p>
                {t("co_authors.in_word.reply")} <PersonText>{by}</PersonText>
              </p>
              <Words>{text}</Words>
            </div>
          ))}
          {one.round !== null && <p>{t("co_authors.in_word.in_round", { round: one.round })}</p>}
        </li>
      ))}
    </Listed>
  );
}

/** What came back of what the engine had put in the file: the panel's suggestions and its proposals of
 * references. */
function OfTheTool({
  look: { suggestions, answers, reference_replies: replies },
}: {
  look: WordLook;
}) {
  const { t } = useTranslation();
  return (
    <>
      {suggestions.length > 0 && (
        <>
          <p>{t("co_authors.in_word.suggested", { count: suggestions.length })}</p>
          <ul>
            {answers.map(({ finding, says }) => (
              <li key={finding}>
                <EngineText>{`${finding}: ${says}`}</EngineText>
              </li>
            ))}
          </ul>
        </>
      )}
      {replies.length > 0 && (
        <Listed title={t("co_authors.in_word.references", { count: replies.length })}>
          {replies.map(({ entry, by, text }, at) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: one person can reply twice alike
            <li key={at}>
              <p>
                <PersonText>{entry}</PersonText>
                <span className="said">
                  <PersonText>{by}</PersonText>
                </span>
              </p>
              <Words>{text}</Words>
            </li>
          ))}
        </Listed>
      )}
    </>
  );
}

function Refused({
  refused: { says },
  force,
  tool,
}: {
  refused: NonNullable<WordLook["refused"]>;
  /** Reads its changes all the same, where that can be done. */
  force: (() => void) | null;
  tool: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div className="note">
      <p>
        <span className="wrong">{t("co_authors.in_word.refused")}</span>{" "}
        <EngineText>{says}</EngineText>
      </p>
      {force ? (
        <>
          <p>{t("co_authors.in_word.force_help")}</p>
          <Button className="quiet-button" onPress={force}>
            {t("co_authors.in_word.force")}
          </Button>
        </>
      ) : (
        tool
      )}
    </div>
  );
}

function Yes({
  look,
  people,
  isAtWork,
  text,
  write,
}: { look: WordLook; people: CoAuthorsOf; isAtWork: boolean } & InText) {
  const { t } = useTranslation();
  const { isUnsaved, isHeld, save } = useSavedFirst(text);
  if (look.fingerprint === null) return null;
  if (!bringsNew(look)) return <p>{t("co_authors.in_word.nothing")}</p>;
  // The file is not to change under what the person is typing in it.
  const put = async () => {
    if (isAtWork || (isUnsaved && !(await save()))) return;
    await people.putIn();
  };
  return (
    <>
      {isUnsaved && !isHeld && <p>{t("co_authors.in_word.saves")}</p>}
      {isHeld && <NotAllSaved text={text} says={t("co_authors.in_word.not_saved")} write={write} />}
      <p>
        <Button className="main-button" aria-disabled={isAtWork} onPress={() => void put()}>
          {t("co_authors.in_word.yes")}
        </Button>
      </p>
    </>
  );
}
