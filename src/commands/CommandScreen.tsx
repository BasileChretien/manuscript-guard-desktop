// The screen of any command: what it does, its form, the question before it runs, and its run.

import { type FormEvent, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { Card } from "../card.tsx";
import type { Capabilities, Command } from "../engine/capabilities.ts";
import { EngineText } from "../quoted.tsx";
import type { Choose } from "../shell/choose.ts";
import { Ask } from "./Ask.tsx";
import type { Desk } from "./desk.ts";
import { type Asking, askedOf, atTerminal, givenByYes, yesTo } from "./effects.ts";
import { FieldInput, PathInput } from "./FieldInput.tsx";
import { fieldsOf, filled } from "./form.ts";
import { Line, type Write } from "./Line.tsx";
import { pathFrom } from "./paths.ts";
import { RunView } from "./RunView.tsx";
import { waitsForAnother } from "./stages.ts";

interface Given {
  command: Command;
  capabilities: Capabilities;
  desk: Desk;
  choose: Choose;
  write: Write;
  back: () => void;
  /** Opens another tool. */
  open: (command: Command) => void;
}

export function CommandScreen({ back, ...given }: Given) {
  const { command } = given;
  const { t } = useTranslation();
  const { name, help, description } = command;
  return (
    <>
      <Button className="quiet-button" onPress={back}>
        {t("form.back")}
      </Button>
      <Card title={<EngineText>{name}</EngineText>} focused>
        <p>
          <EngineText>{help}</EngineText>
        </p>
        {description && (
          <details>
            <summary>{t("form.more")}</summary>
            <p className="description">
              <EngineText>{description}</EngineText>
            </p>
          </details>
        )}
        {waitsForAnother(command) ? <p className="note">{t("form.waits")}</p> : <Form {...given} />}
      </Card>
    </>
  );
}

function Form({ command, desk, choose, write, capabilities, open }: Omit<Given, "back">) {
  const { t } = useTranslation();
  const { folder } = useSyncExternalStore(desk.subscribe, () => desk.state);
  const { entries, run } = desk.of(command);
  const [tries, setTries] = useState(0);
  const [asking, setAsking] = useState<Asking | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const { values, wrong } = filled(command, entries);
  const home = pathFrom(folder);
  const homeless = home === "";
  const count = Object.keys(wrong).length + (homeless ? 1 : 0);
  const byYes = givenByYes(command);
  const start = (more: Record<string, unknown> = {}) =>
    void desk.run(command, { folder: home, values, more });
  useEffect(() => {
    if (tries === 0) return;
    const first = form.current?.querySelector("[data-invalid] :is(input, textarea, button)");
    if (first instanceof HTMLElement) first.focus();
  }, [tries]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (run?.kind === "running") return;
    const asked = askedOf(command, values);
    if (count > 0) setTries(tries + 1);
    else if (asked) setAsking(asked);
    else start();
  };
  const tried = tries > 0;
  return (
    <>
      <form ref={form} onSubmit={submit} noValidate>
        <PathInput
          label={t("form.folder")}
          name={t("form.folder")}
          help={t("form.folder_help")}
          value={folder}
          change={(text) => desk.setFolder(text)}
          choices={["folder"]}
          choose={choose}
          wrong={tried && homeless ? t("wrong.missing") : null}
        />
        {fieldsOf(command)
          .filter((field) => !byYes.has(field.name))
          .map((field) => (
            <FieldInput
              key={field.name}
              field={field}
              entry={entries[field.name] ?? ""}
              fill={(entry) => desk.fill(command, field.name, entry)}
              choose={choose}
              wrong={tried ? (wrong[field.name] ?? null) : null}
            />
          ))}
        <Line
          call={count > 0 ? null : { command: command.name, values: atTerminal(command, values) }}
          folder={home}
          write={write}
        />
        {tried && count > 0 && (
          <p role="alert" className="wrong">
            {t("form.wrong", { count })}
          </p>
        )}
        {/* It stays while the command runs, so that the keyboard keeps its place. React Aria's
            `isPending` would say the button's name aloud over how the run ended. */}
        <Button className="main-button" type="submit" aria-disabled={run?.kind === "running"}>
          {t("form.run")}
        </Button>
      </form>
      <RunView
        command={command}
        run={run}
        stop={() => desk.stop(command)}
        capabilities={capabilities}
        open={open}
      />
      <Ask
        command={command}
        folder={home}
        values={values}
        asking={asking}
        answer={(yes, left) => {
          setAsking(null);
          if (yes && asking) start(yesTo(command, asking.effects, left));
        }}
      />
    </>
  );
}
