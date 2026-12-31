// The assistant's page: which model, the question before anything is sent, and the conversation.

import { useEffect, useRef, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { Card } from "../card.tsx";
import { PersonText } from "../quoted.tsx";
import type { Providers } from "../settings/providers.ts";
import type { Assistant } from "./assistant.ts";
import { Before } from "./Before.tsx";
import { Choosing } from "./Choosing.tsx";
import { LeftBehind } from "./LeftBehind.tsx";
import { NotGiven } from "./NotGiven.tsx";
import { Proposed } from "./Proposed.tsx";
import { Talking, type Text } from "./Talking.tsx";

interface Given {
  assistant: Assistant;
  providers: Providers;
  /** The names of its tools, as a person reads them. */
  tools: ReadonlyMap<string, string>;
  /** The paper's text, which the model reads as it is saved. */
  text: Text;
  back: () => void;
  /** Leads to where the text is written. */
  write: () => void;
}

export function AssistantScreen({ assistant, providers, tools, text, back, write }: Given) {
  const { t } = useTranslation();
  const { folder, step, talk, trouble } = useSyncExternalStore(
    assistant.subscribe,
    () => assistant.state,
  );
  // What can be said yes to changes with the keys there are.
  useSyncExternalStore(providers.subscribe, () => providers.state);
  useEffect(() => {
    assistant.enter();
    return assistant.leave;
  }, [assistant]);
  const section = useRef<HTMLElement>(null);
  const was = useRef(step.kind);
  useEffect(() => {
    // What was pressed has gone with what was shown. The conversation leads to its own field.
    if (was.current !== step.kind && step.kind !== "talking") section.current?.focus();
    was.current = step.kind;
  }, [step.kind]);
  return (
    <Card title={t("assistant.title")} focused>
      <p>
        <PersonText>{folder}</PersonText>
      </p>
      {/* Once they talk, the page is for what is said. */}
      {step.kind !== "talking" && <p>{t("assistant.says")}</p>}
      <div className="buttons">
        <Button className="quiet-button" onPress={back}>
          {t("assistant.back")}
        </Button>
      </div>
      <LeftBehind proposals={assistant.proposals} text={text} write={write} />
      {/* In a conversation they stand beside what was said. */}
      {step.kind !== "talking" && (
        <Proposed proposals={assistant.proposals} text={text} write={write} />
      )}
      <section ref={section} className="run" aria-label={t(TITLES[step.kind])} tabIndex={-1}>
        <p role="status" className="status">
          {step.kind === "asking" && t("assistant.asking")}
        </p>
        {step.kind === "choosing" && (
          <>
            {trouble?.kind === "not-given" && (
              <NotGiven title={t("assistant.not_given.ask")} got={trouble.got} />
            )}
            <Choosing assistant={assistant} providers={providers} />
          </>
        )}
        {step.kind === "asked" && (
          <Before
            assistant={assistant}
            providers={providers}
            step={step}
            trouble={trouble}
            goesOn={talk !== null && !talk.over}
          />
        )}
        {step.kind === "talking" && talk && (
          <Talking
            assistant={assistant}
            providers={providers}
            talk={talk}
            tools={tools}
            text={text}
            write={write}
          />
        )}
      </section>
    </Card>
  );
}

const TITLES = {
  choosing: "assistant.choose.title",
  asking: "assistant.question.title",
  asked: "assistant.question.title",
  talking: "assistant.talk.title",
} as const;
