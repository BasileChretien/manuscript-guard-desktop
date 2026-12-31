// All tools: every command of the engine, under the stages of the work it names.

import { useState, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { Input } from "react-aria-components/Input";
import { Label } from "react-aria-components/Label";
import { SearchField } from "react-aria-components/SearchField";
import { useTranslation } from "react-i18next";
import { Card } from "../card.tsx";
import type { Capabilities, Command } from "../engine/capabilities.ts";
import { EngineText } from "../quoted.tsx";
import type { Choose } from "../shell/choose.ts";
import { CommandScreen } from "./CommandScreen.tsx";
import type { Desk } from "./desk.ts";
import type { Write } from "./Line.tsx";
import { byStage, matching, type Staged } from "./stages.ts";

interface Given {
  capabilities: Capabilities;
  desk: Desk;
  choose: Choose;
  /** Has the engine write the command line of a form. */
  write: Write;
  /** Another number at each press on the menu, which closes the tool that is open. */
  visit: number;
  /** Whether the tools come back by themselves, to a person whose focus is on nothing. */
  back: boolean;
  /** The tool another screen opens. */
  first: Command | null;
}

export function Tools({ capabilities, desk, choose, write, visit, back, first }: Given) {
  const [open, setOpen] = useState(first && { command: first, visit });
  const [came, setCame] = useState(back);
  const [looked, setLooked] = useState("");
  const openTool = (command: Command) => {
    setCame(false);
    setOpen({ command, visit });
  };
  if (open?.visit === visit) {
    const close = () => {
      setCame(true);
      setOpen(null);
    };
    const { command } = open;
    const given = { command, capabilities, desk, choose, write, back: close };
    // Another tool is another screen, also where one opens from the other.
    return <CommandScreen key={command.name} {...given} open={openTool} />;
  }
  return (
    <List
      capabilities={capabilities}
      desk={desk}
      looked={looked}
      look={setLooked}
      open={openTool}
      focused={came}
    />
  );
}

interface ListGiven {
  capabilities: Capabilities;
  desk: Desk;
  looked: string;
  look: (text: string) => void;
  open: (command: Command) => void;
  focused: boolean;
}

function List({ capabilities, desk, looked, look, open, focused }: ListGiven) {
  const { t } = useTranslation();
  const staged = byStage(capabilities)
    .map((one) => ({ ...one, commands: matching(one.commands, looked) }))
    .filter((one) => one.commands.length > 0);
  return (
    <Card title={t("menu.tools")} focused={focused}>
      <p>{t("tools.says")}</p>
      <SearchField className="field" value={looked} onChange={look}>
        <Label>{t("tools.look")}</Label>
        <Input />
      </SearchField>
      <p role="status" className="status">
        {staged.length === 0 && t("tools.none")}
      </p>
      {staged.map((one) => (
        <Stage key={one.stage?.id ?? ""} staged={one} desk={desk} open={open} />
      ))}
    </Card>
  );
}

function Stage({
  staged: { stage, commands },
  desk,
  open,
}: {
  staged: Staged;
  desk: Desk;
  open: (command: Command) => void;
}) {
  const { t } = useTranslation();
  const id = `stage-${stage?.id ?? "none"}`;
  return (
    <section aria-labelledby={id}>
      <h2 id={id}>{stage ? <EngineText>{stage.title}</EngineText> : t("tools.no_stage")}</h2>
      {stage && (
        <p>
          <EngineText>{stage.says}</EngineText>
        </p>
      )}
      <ul className="tools">
        {commands.map((command) => (
          <li key={command.name}>
            <Tool command={command} desk={desk} open={() => open(command)} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Tool({ command, desk, open }: { command: Command; desk: Desk; open: () => void }) {
  const { t } = useTranslation();
  useSyncExternalStore(desk.subscribe, () => desk.state);
  const { run } = desk.of(command);
  return (
    <Button className="tool" onPress={open}>
      <span className="tool-name">
        <EngineText>{command.name}</EngineText>
      </span>{" "}
      <span className="tool-help">
        <EngineText>{command.help}</EngineText>
      </span>
      {run?.kind === "running" && (
        <>
          {" "}
          <span className="chip">
            {t(run.waitsFor === null ? "tools.running" : "tools.waiting")}
          </span>
        </>
      )}
    </Button>
  );
}
