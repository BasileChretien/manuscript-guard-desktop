// The line of the approvals and sign-offs: who has approved the paper as it is, what needs a person's
// signature, and how each person gives their own. The app cannot know who that is, and says so.

import { useEffect, useId, useRef, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import type { Documents } from "../build/build.ts";
import { type Typed, useSavedFirst } from "../build/saved-first.tsx";
import { Doing } from "../commands/InUse.tsx";
import type { Followed } from "../project/of-paper.ts";
import { PersonText } from "../quoted.tsx";
import { Approvals } from "./Approvals.tsx";
import {
  APPROVAL,
  type AssentState,
  type AssentsOf,
  type Standing,
  standingOf,
} from "./assents.ts";
import { SignOffs } from "./SignOffs.tsx";

export interface AssentGiven {
  assents: AssentsOf;
  project: Followed;
  documents: Pick<Documents, "open">;
  /** The paper's text. An approval is of what is saved. */
  text: Typed;
  /** Leads to where the paper is built. */
  build: () => void;
}

export function AssentLine({ assents, project, documents, text, build }: AssentGiven) {
  const { t } = useTranslation();
  const id = useId();
  const state = useSyncExternalStore(assents.subscribe, () => assents.state);
  const { isUnsaved } = useSavedFirst(text);
  const title = useRef<HTMLHeadingElement>(null);
  const { last, doing } = state;
  useEffect(() => assents.enter(project), [assents, project]);
  useEffect(() => {
    // What another program did to a document that was built is no change of the project's files.
    globalThis.addEventListener("focus", assents.again);
    return () => globalThis.removeEventListener("focus", assents.again);
  }, [assents]);
  useEffect(() => {
    // What was pressed can be gone with its form.
    if (last && document.activeElement === document.body) title.current?.focus();
  }, [last]);
  return (
    <section aria-labelledby={id}>
      <h2 id={id} ref={title} tabIndex={-1}>
        {t("send.assent.title")}
      </h2>
      <Stands stands={standingOf(state)} />
      <p>{t("send.assent.says")}</p>
      <p className="note">{t("send.assent.only_yourself")}</p>
      {isUnsaved && <p className="note">{t("send.assent.unsaved")}</p>}
      <div className="buttons">
        <Button
          className="quiet-button"
          aria-disabled={doing !== null}
          onPress={() => void assents.look()}
        >
          {t("send.assent.look")}
        </Button>
      </div>
      <p role="status" className="status">
        <Now state={state} />
      </p>
      <Approvals {...{ assents, state, documents, build }} />
      <SignOffs {...{ assents, state }} />
    </section>
  );
}

/** Whether the line is done, in a word or two, and how much of it is. */
function Stands({ stands }: { stands: Standing }) {
  const { t } = useTranslation();
  return (
    <div role="status">
      <p>
        <span className="chip" data-stands={stands.kind}>
          {t(stands.kind === "waiting" ? "tools.waiting" : `send.assent.is.${stands.kind}`)}
        </span>{" "}
        {stands.kind === "waiting" ? (
          <Doing says={t("send.assent.stands.reading")} waitsFor={stands.waitsFor} />
        ) : "authors" in stands ? (
          <>
            {t("send.assent.approved", { count: stands.authors, given: stands.approved })}{" "}
            {stands.toSign === 0
              ? t("send.assent.none_to_sign")
              : t("send.assent.signed", { count: stands.toSign, given: stands.signed })}
          </>
        ) : (
          t(`send.assent.stands.${stands.kind}`)
        )}
      </p>
    </div>
  );
}

/** What runs that a person asked for, or that what they gave is written. */
function Now({ state: { doing, waitsFor, last } }: { state: AssentState }) {
  const { t } = useTranslation();
  // The line itself says so where a look waits.
  if (doing === "reading" && waitsFor !== null) return null;
  if (doing) {
    const says = t(doing === "reading" ? "send.assent.stands.reading" : "send.assent.writing");
    return <Doing says={says} waitsFor={waitsFor} isAnswered={doing === "answered"} />;
  }
  if (last?.kind !== "given") return null;
  return (
    <>
      {t(`send.assent.given.${last.of === APPROVAL ? "approve" : "sign"}`)}{" "}
      <PersonText>{last.name}</PersonText>
    </>
  );
}
