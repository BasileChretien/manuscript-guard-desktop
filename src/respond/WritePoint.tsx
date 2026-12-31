// Where the person writes in one point of a reviewer: the comment put right, the answer, and why nothing
// was changed. Each goes in the file of the round when they save it, and nothing else in that file changes.

import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { OnOff, TextInput } from "../commands/FieldInput.tsx";
import { type Asking, How, useWork } from "./asking.tsx";
import {
  type Draft,
  type Drafts,
  movedSince,
  type Words as Written,
  writtenFor,
} from "./drafts.ts";
import { Sure } from "./Sure.tsx";
import { type Change, wentHow } from "./sent.ts";
import { type At, type Listed, type Round, sameAt } from "./told.ts";
import { Words } from "./Words.tsx";

/** What it takes to write in the points of a round. */
export interface Writing {
  asking: Asking;
  drafts: Drafts;
  round: Round;
}

export interface OfPoint {
  writing: Writing;
  at: Listed;
}

/** What is asked for this point, and how it went. */
export function usePoint({ writing: { asking, round }, at: { key, reviewer, point } }: OfPoint) {
  const here: At = { round: round.round, key, id: point.id };
  const { isAtWork, run } = useWork(asking, (act) => act.kind === "point" && sameAt(act.at, here));
  const { sent, command, root } = asking;
  const { digest } = round;
  const isHeld = isAtWork || digest === null;
  const start = async (change: Change): Promise<boolean> =>
    digest !== null &&
    !isHeld &&
    sent.start(command, root, { kind: "point", at: here, reviewer, digest, change });
  return { here, run, isHeld, start };
}

/** The words of the point. What is given as `children` stands between the comment and the answer. */
export function WriteWords({ writing, at, children }: OfPoint & { children: ReactNode }) {
  const { t } = useTranslation();
  const { drafts } = writing;
  const { reviewer, point } = at;
  const { here, isHeld, start } = usePoint({ writing, at });
  const draft = useSyncExternalStore(drafts.subscribe, () => drafts.of(here));
  const [isPutRight, setPutRight] = useState(false);
  const typed = draft?.typed ?? {};
  const type = (words: Partial<Written>) => drafts.type({ ...here, reviewer }, point, words);
  const isComment = isPutRight || typed.comment !== undefined;
  const comment = useRef<HTMLDivElement>(null);
  // The button that asked for the field went as it came.
  useEffect(() => {
    if (isPutRight) comment.current?.querySelector("textarea")?.focus();
  }, [isPutRight]);
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (draft) void start({ kind: "words", words: draft.typed });
  };
  return (
    <form onSubmit={save} noValidate>
      <h4>{t("respond.comment")}</h4>
      {isComment ? (
        <div ref={comment}>
          <TextInput
            label={t("respond.write.comment")}
            help={t("respond.write.comment_help")}
            value={typed.comment ?? point.comment}
            change={(text) => type({ comment: text })}
            wrong={null}
            long
            rows={6}
          />
        </div>
      ) : (
        <>
          <Words>{point.comment}</Words>
          <Button className="quiet-button" onPress={() => setPutRight(true)}>
            {t("respond.write.put_right")}
          </Button>
        </>
      )}
      {children}
      <TextInput
        label={t("respond.answer")}
        help={t("respond.write.answer_help")}
        value={typed.answer ?? point.answer}
        change={(answer) => type({ answer })}
        wrong={null}
        long
        rows={8}
      />
      <Why why={typed.why ?? point.why} type={(why) => type({ why })} />
      {draft && <Moved {...{ draft, at }} />}
      <div className="buttons">
        <Button className="main-button" type="submit" aria-disabled={isHeld || !draft}>
          {t("respond.write.save")}
        </Button>
        <Sure
          label={t("respond.write.undo")}
          says={t("respond.write.undo_says")}
          yes={t("respond.write.undo_yes")}
          no={t("respond.write.undo_no")}
          isHeld={!draft}
          go={() => {
            drafts.drop(here);
            setPutRight(false);
          }}
        />
      </div>
      <Went {...{ writing, at }} isTyped={draft !== null} />
    </form>
  );
}

/** Whether nothing was changed for the point, and why. */
function Why({ why, type }: { why: string; type: (why: string) => void }) {
  const { t } = useTranslation();
  const [isTurned, setTurned] = useState(false);
  /** The reason that went as the person turned it off, which comes back if they turn it on again. */
  const last = useRef("");
  const isOn = isTurned || why.trim() !== "";
  const turn = (on: boolean) => {
    setTurned(on);
    if (!on) last.current = why;
    type(on ? last.current || why : "");
  };
  return (
    <>
      <OnOff
        label={t("respond.write.nothing")}
        help={t("respond.write.nothing_help")}
        on={isOn}
        turn={turn}
        wrong={null}
      />
      {isOn && (
        <TextInput
          label={t("respond.why")}
          help={t("respond.write.why_help")}
          value={why}
          change={(now) => {
            // An empty one does not take the field away while the person is in it.
            setTurned(true);
            type(now);
          }}
          wrong={null}
          long
          rows={4}
        />
      )}
    </>
  );
}

/** What the file says now, where that is no longer what the person began from. */
function Moved({ draft, at: { point } }: { draft: Draft; at: Listed }) {
  const { t } = useTranslation();
  const other = writtenFor(draft, point);
  return (
    <>
      {other !== null && (
        <div className="note">
          <p>{t("respond.write.moved.other")}</p>
          <Words>{other}</Words>
        </div>
      )}
      {movedSince(draft, point).map((one) => (
        <div key={one} className="note">
          <p>{t(`respond.write.moved.${one}`)}</p>
          {point[one].trim() === "" ? (
            <p>{t("respond.write.moved.empty")}</p>
          ) : (
            <Words>{point[one]}</Words>
          )}
        </div>
      ))}
    </>
  );
}

/** How saving goes, or taking a change out of the answer. */
function Went({ writing, at, isTyped }: OfPoint & { isTyped: boolean }) {
  const { t } = useTranslation();
  const { asking, round } = writing;
  const { run } = usePoint({ writing, at });
  const { act } = asking.sent;
  const isChanged = act?.kind === "point" && act.digest !== round.digest;
  // What is typed since is not saved, and nothing here says that it is.
  const isPast = run !== null && isTyped && wentHow(run) === "done";
  return (
    <How
      asking={asking}
      label={t("respond.write.how")}
      isAsking
      left={at.point.claims.length}
      run={isPast ? null : run}
      done={t("respond.write.saved")}
      not={t(isChanged ? "respond.write.changed" : "respond.write.not")}
      unsure={t("respond.write.unsure")}
      isBrief
    />
  );
}

/** Takes a change out of those that the answer claims. The text of the paper stays as it is. */
export function TakeOutClaim({ writing, at, place }: OfPoint & { place: number }) {
  const { t } = useTranslation();
  const { isHeld, start } = usePoint({ writing, at });
  return (
    <Button
      className="quiet-button"
      aria-disabled={isHeld}
      onPress={() => void start({ kind: "without", place })}
    >
      {t("respond.write.without")}
    </Button>
  );
}

/** Takes the point out of the round, and says that it is `gone`. */
export function TakeOutPoint({ writing, at, gone }: OfPoint & { gone: () => void }) {
  const { t } = useTranslation();
  const { here, isHeld, start } = usePoint({ writing, at });
  return (
    <Sure
      label={t("respond.write.remove")}
      says={t("respond.write.remove_says")}
      yes={t("respond.write.remove_yes")}
      no={t("respond.write.remove_no")}
      isHeld={isHeld}
      go={() =>
        void start({ kind: "remove" }).then((isGone) => {
          if (!isGone) return;
          writing.drafts.drop(here);
          gone();
        })
      }
    />
  );
}
