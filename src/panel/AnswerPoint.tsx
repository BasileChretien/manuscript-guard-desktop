// Where an author answers one point, or one comment of a co-author: that the text was changed, or that it
// is left as it is, why, and who decides that. It is written in the record of it when they save it, and
// nothing else in that changes.

import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Button } from "react-aria-components/Button";
import { FieldError } from "react-aria-components/FieldError";
import { Label } from "react-aria-components/Label";
import { Radio, RadioGroup } from "react-aria-components/RadioGroup";
import { Text } from "react-aria-components/Text";
import { useTranslation } from "react-i18next";
import { TextInput } from "../commands/FieldInput.tsx";
import { Doing } from "../commands/InUse.tsx";
import { samePath } from "../commands/paths.ts";
import { Pick as OneOf } from "../pick.tsx";
import { PersonText } from "../quoted.tsx";
import { NotRead } from "../respond/NotRead.tsx";
import { OnDisk } from "../respond/OnDisk.tsx";
import { Sure } from "../respond/Sure.tsx";
import {
  type Answers,
  type AnswersState,
  actOf,
  begun,
  hasWords,
  type Missing,
  missingOf,
  type Typed,
} from "./answers.ts";
import { Not } from "./NotRun.tsx";
import { type Answerable, type Mark, type Standing, sameMark } from "./told.ts";

export interface Answering {
  answers: Answers;
  folder: string;
  /** Whether the engine does something for the page. */
  held: boolean;
}

/** Of a point, none. */
type Context = "" | "comment";

interface Given extends Answering {
  point: Answerable;
  standing: Standing | null;
  /** What it is, where it is no point of a reader: the catalogue has other words for that. */
  context?: Context;
}

const KINDS = ["done", "leave"] as const;
/** How much of a point its buttons are named after, in letters. */
const NAMED = 80;

/** The first words of a point, for the name of what is done to it. */
export function shortOf(finding: string): string {
  const line = finding.trim().split(/\s+/u).join(" ");
  const letters = [...line];
  return letters.length > NAMED ? `${letters.slice(0, NAMED).join("").trimEnd()}…` : line;
}

export function AnswerPoint({ point, standing, answers, folder, held, context = "" }: Given) {
  const { t } = useTranslation();
  const { mark, record, raised } = point;
  const [isOpen, setOpen] = useState(false);
  const typed = useSyncExternalStore(answers.subscribe, () => answers.of(folder, mark));
  const { writing, last } = useAt(answers, folder, mark);
  const isForm = isOpen || typed !== null;
  const box = useGoingOn(isForm);
  if (record.digest === null) {
    return (
      <>
        <p>{t("wrote.answer.closed", { context })}</p>
        {typed && <TypedWords {...{ answers, folder, mark, typed }} />}
      </>
    );
  }
  // A picture alone has no words.
  const named = { point: shortOf(raised.finding) || raised.id };
  const isDone = last?.how.kind === "written";
  const close = () => {
    answers.drop(folder, mark);
    setOpen(false);
  };
  return (
    <div ref={box}>
      {isForm ? (
        <Form
          {...{ point, standing, answers, folder, held, context, close, named }}
          typed={typed ?? begun(raised.answer)}
          isTyped={typed !== null}
          saved={() => setOpen(false)}
        />
      ) : (
        <div className="buttons">
          <Button
            className="quiet-button"
            aria-label={
              raised.answer
                ? t("wrote.answer.change_for", named)
                : t("wrote.answer.open_for", { ...named, context })
            }
            onPress={() => setOpen(true)}
          >
            {raised.answer ? t("wrote.answer.change") : t("wrote.answer.open", { context })}
          </Button>
          {raised.answer && (
            <Button
              className="quiet-button"
              aria-label={t("wrote.answer.back_for", named)}
              aria-disabled={held}
              onPress={() => void answers.write(folder, point, { kind: "back" })}
            >
              {t("wrote.answer.back")}
            </Button>
          )}
        </div>
      )}
      <p role="status" className="status">
        {writing && (
          <Doing says={t("wrote.answer.saving", { context })} waitsFor={writing.waitsFor} />
        )}
        {isDone && last.act === "back" && isForm && t("wrote.answer.taken_back", { context })}
        {last?.how.kind === "older" && isForm && t("wrote.answer.older", { context })}
        {/* What is typed since is not saved, and nothing here says that it is. */}
        {isDone && last.act !== "back" && !isForm && t("wrote.answer.saved", { context })}
      </p>
      {last?.how.kind === "refused" && (
        <Not title={t(`wrote.answer.refused.${last.how.why}`)} done={last.how} />
      )}
    </div>
  );
}

/** What is written for this point now, and how the last went where that was for this one. */
function useAt(answers: Answers, folder: string, mark: Mark) {
  const { writing, last } = useSyncExternalStore(answers.subscribe, () => answers.state);
  return {
    writing: isHere(writing, folder, mark) ? writing : null,
    last: isHere(last, folder, mark) ? last : null,
  };
}

const isHere = (
  one: NonNullable<AnswersState["last"] | AnswersState["writing"]> | null,
  folder: string,
  mark: Mark,
): boolean => one !== null && sameMark(one.mark, mark) && samePath(one.folder, folder);

/** Takes the person on where what they pressed has gone: to the form, or to the button that opens it. */
function useGoingOn(isForm: boolean) {
  const box = useRef<HTMLDivElement>(null);
  const was = useRef(isForm);
  useEffect(() => {
    if (was.current === isForm) return;
    was.current = isForm;
    if (document.activeElement !== document.body) return;
    const next = isForm ? ["textarea", "input"] : ["button"];
    const found = next.map((one) => box.current?.querySelector<HTMLElement>(one));
    found.find((one) => one)?.focus();
  }, [isForm]);
  return box;
}

interface FormGiven extends Given {
  named: { point: string };
  typed: Typed;
  /** Whether any of it is the person's, and not only the answer there is. */
  isTyped: boolean;
  /** Closes it, and what was typed goes. */
  close: () => void;
  saved: () => void;
}

function Form(given: FormGiven) {
  const { point, standing, answers, folder, held, context = "" } = given;
  const { named, typed, isTyped, close, saved } = given;
  const { t } = useTranslation();
  const [tries, setTries] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  const authors = useSyncExternalStore(answers.subscribe, () => answers.state.authors);
  const list = authors !== null && samePath(authors.folder, folder) ? authors.list : null;
  // One who is an author no more is not who decides.
  const by = list?.some((one) => one.as === typed.by) ? typed.by : null;
  const now = { ...typed, by };
  const type = (change: Partial<Typed>) =>
    answers.type(folder, point.mark, { ...typed, ...change });
  const missing = tries > 0 ? missingOf(now) : null;
  useEffect(() => {
    if (tries === 0) return;
    form.current
      ?.querySelector<HTMLElement>("[data-invalid] :is(input, textarea, button)")
      ?.focus();
  }, [tries]);
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (held) return;
    const act = actOf(now);
    if (!act) return setTries(tries + 1);
    if (await answers.write(folder, point, act)) saved();
  };
  return (
    <form
      ref={form}
      className="answer"
      onSubmit={(event) => void save(event)}
      noValidate
      aria-label={t("wrote.answer.form", named)}
    >
      <RadioGroup
        className="field"
        value={now.kind}
        onChange={(kind) => type({ kind: kind === "done" ? "done" : "leave" })}
        isInvalid={missing?.kind === true}
      >
        <Label>{t("wrote.answer.kind")}</Label>
        <div className="choices">
          {KINDS.map((one) => (
            <Radio key={one} value={one} className="side">
              <span className="side-name">{t(`wrote.answer.kinds.${one}`)}</span>
            </Radio>
          ))}
        </div>
        <Text slot="description">{t("wrote.answer.kept")}</Text>
        <FieldError>{missing?.kind && t("wrong.missing")}</FieldError>
      </RadioGroup>
      {now.kind === "done" && standing === "stands" && (
        <p>{t("wrote.answer.stands", { context })}</p>
      )}
      {now.kind && (
        <TextInput
          // Each answer has a field of its own.
          key={now.kind}
          label={t(`wrote.answer.words.${now.kind}`)}
          help={t(`wrote.answer.words_help.${now.kind}`, { context })}
          value={now[now.kind]}
          change={(words) => type(now.kind === "done" ? { done: words } : { leave: words })}
          wrong={missing?.words ? t("wrong.missing") : null}
          long
        />
      )}
      {now.kind === "leave" && (
        <Who {...{ answers, folder, by, missing }} pick={(as) => type({ by: as })} />
      )}
      {/* It can come while the person is typing, so it is said as it comes. */}
      <p role="status" className="status">
        {answers.isOther(folder, point) && t("wrote.answer.other", { context })}
      </p>
      <div className="buttons">
        <Button className="main-button" type="submit" aria-disabled={held}>
          {t("wrote.answer.save")}
        </Button>
        {isTyped && hasWords(typed, point.raised.answer) ? (
          <Sure
            label={t("wrote.answer.cancel")}
            says={t("wrote.answer.goes", { context })}
            yes={t("wrote.answer.drop")}
            no={t("wrote.answer.keep")}
            isHeld={false}
            go={close}
          />
        ) : (
          <Button className="quiet-button" onPress={close}>
            {t("wrote.answer.cancel")}
          </Button>
        )}
      </div>
    </form>
  );
}

type InPaper = Pick<Answering, "answers" | "folder">;

interface WhoGiven extends InPaper {
  by: string | null;
  missing: Missing | null;
  pick: (as: string) => void;
}

/** Which author decides. The engine is asked who they are each time, since the file can have changed. */
function Who({ answers, folder, by, missing, pick }: WhoGiven) {
  const { t } = useTranslation();
  const state = useSyncExternalStore(answers.subscribe, () => answers.state.authors);
  useEffect(() => void answers.askAuthors(folder), [answers, folder]);
  const authors = state !== null && samePath(state.folder, folder) ? state : null;
  const { list = null, failed = null } = authors ?? {};
  const known = list?.filter((one) => one.as !== null) ?? [];
  const alike = list?.filter((one) => one.as === null) ?? [];
  const isNeeded = missing?.by === true;
  return (
    <>
      {known.length > 0 && (
        <OneOf
          label={t("wrote.answer.by")}
          help={t("wrote.answer.by_help")}
          value={by}
          pick={pick}
          wrong={isNeeded ? t("wrong.missing") : null}
          options={known.map(({ name, as }) => ({
            id: as ?? name,
            text: name,
            shown: <PersonText>{name}</PersonText>,
          }))}
        />
      )}
      {list?.length === 0 && <p className="wrong">{t("wrote.answer.no_authors")}</p>}
      {alike.length > 0 && (
        <p>
          {t("wrote.answer.alike")}{" "}
          <PersonText>{alike.map((one) => one.name).join(", ")}</PersonText>
        </p>
      )}
      <p role="status" className="status">
        {list === null && failed === null && t("wrote.answer.asking")}
      </p>
      {failed && <Unknown failed={failed} again={() => void answers.askAuthors(folder)} />}
    </>
  );
}

function Unknown({
  failed,
  again,
}: {
  failed: Parameters<typeof Not>[0]["done"];
  again: () => void;
}): ReactNode {
  const { t } = useTranslation();
  return (
    <>
      <Not title={t("wrote.answer.unknown")} done={failed} />
      <div className="buttons">
        <Button className="quiet-button" onPress={again}>
          {t("wrote.answer.ask_again")}
        </Button>
      </div>
    </>
  );
}

/** What is typed for a point that has no form, until the person throws it away. */
function TypedWords({
  answers,
  folder,
  mark,
  typed,
}: InPaper & { mark: Mark; typed: Typed }): ReactNode {
  const { t } = useTranslation();
  return (
    <>
      {[typed.done, typed.leave]
        .filter((words) => words.trim() !== "")
        .map((words) => (
          <p key={words} className="description">
            <PersonText>{words}</PersonText>
          </p>
        ))}
      <Button
        className="quiet-button"
        aria-label={t("wrote.answer.drop_for", { point: mark.id })}
        onPress={() => answers.drop(folder, mark)}
      >
        {t("wrote.answer.drop")}
      </Button>
    </>
  );
}

/** What the app says of the words that are typed and not saved: that some were typed before it was
 * closed, and what is not as it is to be with what is kept of them on this computer. */
export function NotSaved({
  answers,
  folder,
  points,
  context = "",
}: InPaper & { points: readonly Answerable[] } & Pick<Given, "context">): ReactNode {
  const { t } = useTranslation();
  useSyncExternalStore(answers.subscribe, () => answers.state);
  const state = answers.onDisk(folder);
  const count = points.filter(({ mark }) => answers.isBack(folder, mark)).length;
  return (
    <>
      <OnDisk of="wrote.answer.on_disk" state={state} isThere={state.isThere} />
      <NotRead
        of="wrote.answer.on_disk"
        unread={state.unread}
        discard={() => answers.discard(folder)}
      />
      {count > 0 && <p className="note">{t("wrote.answer.is_back", { count, context })}</p>}
    </>
  );
}

/** What is typed for points that are in no record any more, so that no word of the person's is lost. */
export function LeftTyped({
  answers,
  folder,
  points,
}: InPaper & { points: readonly Answerable[] }): ReactNode {
  const { t } = useTranslation();
  useSyncExternalStore(answers.subscribe, () => answers.state);
  const left = answers.typedIn(folder).filter(({ mark, typed }) => {
    const isThere = points.some((one) => sameMark(one.mark, mark));
    return !isThere && hasWords(typed, null);
  });
  if (left.length === 0) return null;
  return (
    <div className="note">
      <p>{t("wrote.answer.left")}</p>
      <ul>
        {left.map(({ mark, typed }) => (
          <li key={`${mark.file} ${mark.id} ${mark.nth}`}>
            <PersonText>{`${mark.file}, ${mark.id}`}</PersonText>
            <TypedWords {...{ answers, folder, mark, typed }} />
          </li>
        ))}
      </ul>
    </div>
  );
}
