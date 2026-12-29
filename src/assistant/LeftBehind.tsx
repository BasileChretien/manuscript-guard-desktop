// What an engine that stopped as it was writing a change had left, where only the person can say what
// became of it, or nobody can now. It stands before anything else of the assistant's.

import { useEffect, useRef, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { EngineText, PersonText } from "../quoted.tsx";
import { NotGiven } from "./NotGiven.tsx";
import { Change, type ChangedText, Shows } from "./Proposed.tsx";
import type { Asked, Proposals } from "./proposals.ts";

interface Given {
  proposals: Proposals;
  text: ChangedText;
  write: () => void;
}

export function LeftBehind({ proposals, text, write }: Given) {
  const { t } = useTranslation();
  const { asks, unread, failed } = useSyncExternalStore(proposals.subscribe, () => proposals.state);
  const box = useRef<HTMLDivElement>(null);
  const count = useRef(asks.length);
  useEffect(() => {
    // The one that was answered has gone, and the focus with it.
    if (asks.length < count.current && document.activeElement === document.body) {
      const next = box.current?.querySelector<HTMLElement>("h2") ?? box.current;
      next?.focus();
    }
    count.current = asks.length;
  }, [asks.length]);
  return (
    <div ref={box} className="left-behind" tabIndex={-1}>
      {asks.map((one) => (
        <Ask key={one.change} ask={one} proposals={proposals} text={text} write={write} />
      ))}
      {unread.length > 0 && (
        <div className="note">
          <p>{t("assistant.proposed.unread")}</p>
          <ul>
            {unread.map((one) => (
              <li key={one}>
                <PersonText>{one}</PersonText>
              </li>
            ))}
          </ul>
        </div>
      )}
      {failed && <NotGiven title={t("assistant.proposed.failed")} got={failed} />}
      {(unread.length > 0 || failed) && (
        <Button className="quiet-button" onPress={() => void proposals.look()}>
          {t("assistant.proposed.look")}
        </Button>
      )}
    </div>
  );
}

function Ask({ ask, proposals, text, write }: Given & { ask: Asked }) {
  const { t } = useTranslation();
  const { change, file, section, on, passage, words, doing, trouble } = ask;
  const say = (isIn: boolean) => void proposals.settle(change, isIn);
  return (
    <article className="change">
      <h2 tabIndex={-1}>{t("assistant.proposed.ask.title")}</h2>
      <p>
        <PersonText>{file}</PersonText> {section !== null && <PersonText>{section}</PersonText>}
      </p>
      <p>{t("assistant.proposed.ask.says")}</p>
      <Change pieces={[{ was: passage, now: words }]} isOwn />
      <p>
        {t("assistant.proposed.ask.on")} <EngineText>{on}</EngineText>
      </p>
      {trouble && <NotGiven title={t("assistant.proposed.ask.failed")} got={trouble} />}
      <div className="buttons">
        <Button className="quiet-button" aria-disabled={doing} onPress={() => say(true)}>
          {t("assistant.proposed.ask.yes")}
        </Button>
        <Button className="quiet-button" aria-disabled={doing} onPress={() => say(false)}>
          {t("assistant.proposed.ask.no")}
        </Button>
        <Shows
          file={file}
          words={words}
          says={t("assistant.proposed.ask.look")}
          text={text}
          write={write}
        />
      </div>
    </article>
  );
}
