import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import type { LiveChecks } from "../engine/live.ts";
import type { Failure } from "../engine/texts.ts";
import { OutsideText, PersonText } from "../quoted.tsx";
import { CodeHere } from "./CodeHere.tsx";
import { type ForFindings, FoundHere } from "./FoundHere.tsx";
import type { OpenText, TextState } from "./open-text.ts";
import { PutOne } from "./PutOne.tsx";
import { PutStatement, type Statement } from "./PutStatement.tsx";
import type { What } from "./putting.ts";
import { ChooseVersion, WhatChanged } from "./Versions.tsx";
import { Why } from "./WriteScreen.tsx";

interface Given {
  text: OpenText;
  /** Whether any text of the paper is not saved. */
  hasUnsaved: boolean;
  /** A script that names the file, and may write it. */
  namedBy: string | null;
  /** Closes a text that the engine lists no more. */
  close: () => void;
  /** Has the engine look at the files again. */
  look: () => Promise<void>;
  /** Whether the person asked for this file. */
  focused: boolean;
  /** What they came to the text for, which stands beside it. */
  beside: ReactNode;
  /** For what was found in it. */
  given: ForFindings;
  /** The statement on AI, while the person is to say where it goes. */
  statement: Statement | null;
}

/** The text that is open, what is to be known of it, and whether it is saved. */
export function TextOnScreen({
  text,
  hasUnsaved,
  namedBy,
  close,
  look,
  focused,
  beside,
  given,
  statement,
}: Given) {
  const { t } = useTranslation();
  const state = useSyncExternalStore(text.subscribe, () => text.state);
  const [choosing, setChoosing] = useState(false);
  // What had the focus goes once the person has chosen, or goes back.
  const [came, setCame] = useState(focused);
  const { found, other, told, trouble, unkept, unsaved } = state;
  const { two } = text;
  // The two became one by themselves. Where they are two again, somebody may be typing.
  if (choosing && two === null) setChoosing(false);
  // Somebody who types is not taken from the text, and asks for the two when they want them.
  const isAsked = found !== null && other === null;
  const chooses = two !== null && (isAsked || choosing);
  // Nothing reads the letter of an earlier submission any more.
  const findings = other?.kind === "earlier" ? null : <FoundHere text={text} given={given} />;
  const toText = () => {
    setCame(true);
    setChoosing(false);
  };
  return (
    <>
      <div className="write-head">
        <h2>
          <PersonText>{text.of.file}</PersonText>
        </h2>
        {!chooses && <PutInText text={text} live={given.live} />}
      </div>
      {statement && !chooses && <PutStatement text={text} statement={statement} />}
      {namedBy !== null && <p className="note">{t("write.named_by", { script: namedBy })}</p>}
      <NoCopy text={text} />
      {other?.kind === "changed" && !chooses && (
        <div role="alert" className="note">
          <p>{t("write.changed")}</p>
          <Button className="main-button" onPress={() => setChoosing(true)}>
            {t("write.see_both")}
          </Button>
        </div>
      )}
      {(other?.kind === "gone" || other?.kind === "earlier") && (
        <div role="alert" className="note">
          <p>{t(`write.${other.kind}`)}</p>
          {other.kind === "earlier" && (
            <p>
              {unsaved && `${t("write.earlier_unsaved")} `}
              {t("write.earlier_kept")}
            </p>
          )}
          <Button className="quiet-button" onPress={close}>
            {t("write.close")}
          </Button>
        </div>
      )}
      {other?.kind === "unread" && <Unreadable text={text} why={other.why} look={look} />}
      {told && !chooses && (
        <WhatChanged
          told={told}
          seen={() => {
            text.focus();
            text.seen();
          }}
        />
      )}
      {trouble && <Why says={t("write.failed.save")} why={trouble} />}
      {unkept !== null && (
        <p role="alert" className="wrong">
          {t("write.unkept")} <OutsideText>{unkept}</OutsideText>
        </p>
      )}
      {two && chooses ? (
        <ChooseVersion
          two={two}
          found={isAsked ? found : null}
          choose={async (now) => {
            if (await text.choose(now)) toText();
          }}
          back={isAsked ? null : toText}
        />
      ) : (
        <div className="write-beside">
          <Sheet
            text={text}
            label={t("write.text_of", { file: text.of.file })}
            offers={t("write.offers")}
            focused={came}
          />
          {beside ? (
            <div className="write-side">
              {beside}
              {findings}
            </div>
          ) : (
            findings
          )}
        </div>
      )}
      <div className="write-foot">
        <div className="buttons">
          <Button
            className="main-button"
            aria-disabled={!unsaved || two !== null || other !== null}
            onPress={() => void text.save()}
          >
            {t("write.save")}
          </Button>
          <p role="status" className="write-state">
            {t(`write.state.${stateOf(state, two !== null)}`)}
          </p>
        </div>
        {!chooses && text.format === "markdown" && (
          <CodeHere codes={text.codes} live={given.live} hasUnsaved={hasUnsaved} />
        )}
      </div>
    </>
  );
}

/** The two buttons that put something in the text where the person is. */
function PutInText({ text, live }: { text: OpenText; live: LiveChecks }) {
  const { t } = useTranslation();
  const [asks, setAsks] = useState<What | null>(null);
  const isPut = useRef(false);
  // The person goes on in the text, once what was over it is gone.
  useEffect(() => {
    if (asks === null && isPut.current) text.focus();
    isPut.current = false;
  }, [asks, text]);
  const close = (put: boolean) => {
    isPut.current = put;
    setAsks(null);
  };
  return (
    <div className="buttons">
      {WHATS.map((what) => (
        <Button key={what} className="quiet-button" onPress={() => setAsks(what)}>
          {t(`write.put.${what}.title`)}
        </Button>
      ))}
      {asks && <PutOne text={text} live={live} what={asks} close={close} />}
    </div>
  );
}

const WHATS = ["result", "work"] as const satisfies What[];

const stateOf = ({ saving, unsaved, other }: TextState, isTwo: boolean) => {
  if (saving) return "saving";
  if (other?.kind === "unread") return "unreadable";
  if (other?.kind === "earlier") return "earlier";
  if (isTwo || other) return "waits";
  return unsaved ? "unsaved" : "saved";
};

/** Said where the file cannot be read as it is now, until it can. */
function Unreadable({ text, why, look }: Pick<Given, "text" | "look"> & { why: Failure }) {
  const { t } = useTranslation();
  const [looks, setLooks] = useState<"looking" | "looked" | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const again = async () => {
    setLooks("looking");
    await look();
    setLooks("looked");
    if (text.state.other?.kind === "unread") return;
    // The button goes, or has gone. Somebody who went elsewhere meanwhile is not fetched.
    const { activeElement, body } = document;
    if (activeElement === body || activeElement === button.current) text.focus();
  };
  return (
    <div className="note">
      <Why says={t("write.unreadable")} why={why} />
      <Button
        ref={button}
        className="main-button"
        aria-disabled={looks === "looking"}
        onPress={again}
      >
        {t("write.look_again")}
      </Button>
      <p role="status">
        {looks === "looking" && t("write.unsaved.looking")}
        {looks === "looked" && t("write.still_unreadable")}
      </p>
    </div>
  );
}

/** Said where a crash would lose what is typed. */
function NoCopy({ text: { copy } }: { text: OpenText }) {
  const { t } = useTranslation();
  const fault = useSyncExternalStore(copy.subscribe, () => copy.fault);
  if (fault === null) return null;
  return (
    <p role="alert" className="note">
      {t("write.no_copy")} <OutsideText>{fault}</OutsideText>
    </p>
  );
}

/** Where the editor is. It is taken off the page and kept, with what can be undone. */
function Sheet({
  text,
  label,
  offers,
  focused,
}: {
  text: OpenText;
  label: string;
  offers: string;
  focused: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (host.current) text.show(host.current, { text: label, offers });
    if (focused) text.focus();
    return () => text.hide();
  }, [text, label, offers, focused]);
  return <div className="sheet" ref={host} />;
}
