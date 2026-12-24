// What to do now, as the engine puts it: the first thing at length, and what comes after it folded.

import { type ReactNode, useId } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import type { Command } from "../engine/capabilities.ts";
import { EngineText, PersonText } from "../quoted.tsx";
import type { Action, Next } from "./next.ts";

interface Given {
  next: Next;
  commands: readonly Command[];
  open: (command: Command) => void;
  /** Said where it is from before a change. */
  old: ReactNode;
}

export function ToDo({ next: { actions }, commands, open, old }: Given) {
  const { t } = useTranslation();
  const id = useId();
  const [first, ...others] = actions;
  const shown = (action: Action) => (
    <One action={action} tool={commands.find((one) => one.name === action.tool)} open={open} />
  );
  return (
    <section aria-labelledby={id}>
      <h2 id={id}>{t("project.now")}</h2>
      {old}
      {first ? shown(first) : <p>{t("project.nothing")}</p>}
      {others.length > 0 && (
        <details>
          <summary>{t("project.after", { count: others.length })}</summary>
          <ol className="findings">
            {others.map((one) => (
              <li key={one.id}>{shown(one)}</li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}

function One({
  action: { title, why, who, skill, command, places, choice, asked },
  tool,
  open,
}: {
  action: Action;
  tool: Command | undefined;
  open: (command: Command) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="action">
      <p className="action-title">
        <EngineText>{title}</EngineText>
      </p>
      <p>
        <EngineText>{why}</EngineText>
      </p>
      <Asked asked={asked} />
      {choice && <Choice choice={choice} />}
      <Places places={places} />
      <p>{t(`project.who.${who}`)}</p>
      {skill !== null && (
        <p>
          {t("project.skill")} <EngineText>{skill}</EngineText>
        </p>
      )}
      {command !== null && (
        <p>
          {t("project.command")}{" "}
          <code>
            <EngineText>{command}</EngineText>
          </code>
        </p>
      )}
      {tool && (
        <Button className="quiet-button" onPress={() => open(tool)}>
          {t("findings.tool", { command: tool.name })}
        </Button>
      )}
    </div>
  );
}

function Asked({ asked }: { asked: Action["asked"] }) {
  const { t } = useTranslation();
  if (asked.length === 0) return null;
  return (
    <ul>
      {asked.map(({ question, why, where }) => (
        <li key={question}>
          <EngineText>{question}</EngineText>
          <span className="said">
            <EngineText>{why}</EngineText>
          </span>
          <span className="said">
            {t("project.where")} <EngineText>{where}</EngineText>
          </span>
        </li>
      ))}
    </ul>
  );
}

function Choice({ choice: { question, options } }: { choice: NonNullable<Action["choice"]> }) {
  const { t } = useTranslation();
  return (
    <>
      <p>
        <EngineText>{question}</EngineText>
      </p>
      <ul>
        {options.map(({ label, effect, advised }) => (
          <li key={label}>
            <EngineText>{label}</EngineText>{" "}
            {advised && <span className="chip">{t("project.advised")}</span>}
            <span className="said">
              <EngineText>{effect}</EngineText>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

/** What it is about. The engine gives the first few. */
function Places({ places }: { places: Action["places"] }) {
  const { t } = useTranslation();
  if (places.length === 0) return null;
  return (
    <details>
      <summary>{t("project.about")}</summary>
      <ul>
        {places.map(({ path, line, message }) => (
          <li key={`${path} ${line} ${message}`}>
            {path !== null && (
              <>
                <PersonText>{path}</PersonText>
                {line !== null && <> {t("findings.line", { line })}</>}
                {": "}
              </>
            )}
            <EngineText>{message}</EngineText>
          </li>
        ))}
      </ul>
    </details>
  );
}
