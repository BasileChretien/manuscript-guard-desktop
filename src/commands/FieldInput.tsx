// One field of a command's form, for each kind the engine's description can give.

import { type ReactNode, useState } from "react";
import { Button } from "react-aria-components/Button";
import { FieldError } from "react-aria-components/FieldError";
import { Input } from "react-aria-components/Input";
import { Label } from "react-aria-components/Label";
import { ListBox, ListBoxItem } from "react-aria-components/ListBox";
import { Popover } from "react-aria-components/Popover";
import { Select, SelectValue } from "react-aria-components/Select";
import { SwitchButton, SwitchField } from "react-aria-components/Switch";
import { Text } from "react-aria-components/Text";
import { TextArea } from "react-aria-components/TextArea";
import { TextField } from "react-aria-components/TextField";
import { useTranslation } from "react-i18next";
import type { Argument } from "../engine/capabilities.ts";
import { EngineText } from "../quoted.tsx";
import type { Choose } from "../shell/choose.ts";
import { canBeBare, type Entry, type Field, type Wrong } from "./form.ts";

interface Given {
  field: Field;
  entry: Entry;
  fill: (entry: Entry) => void;
  choose: Choose;
  wrong: Wrong | null;
  /** What a screen of its own calls the field and says of it, in place of the engine's words. */
  own?: { name: string; help: ReactNode; choices?: Choices };
}

export function FieldInput({ field, entry, fill, choose, wrong, own }: Given) {
  const { t } = useTranslation();
  const label = <Name field={field} own={own?.name ?? null} />;
  const help = own ? own.help : <Help field={field} />;
  const paths = {
    name: own?.name ?? field.written,
    choices: own?.choices ?? choicesOf(field.argument),
    choose,
  };
  const why = useWhy(wrong);
  if (field.kind === "switch") {
    return <OnOff label={label} help={help} on={entry === true} turn={fill} wrong={why} />;
  }
  if (typeof entry === "object" && "on" in entry) {
    const { on, text } = entry;
    const turn = (now: boolean) => fill({ on: now, text });
    const empty = wrong?.kind === "missing";
    const long = field.kind === "optional-list";
    return (
      <>
        <OnOff label={label} help={help} on={on} turn={turn} wrong={empty ? null : why} />
        {on && (
          <TextInput
            label={t("field.value", { field: field.written })}
            help={canBeBare(field) && t(long ? "field.bare_list" : "field.bare")}
            value={text}
            change={(now) => fill({ on, text: now })}
            long={long}
            wrong={empty ? why : null}
          />
        )}
      </>
    );
  }
  if (Array.isArray(entry)) {
    const change = (text: string) => fill(text.split("\n"));
    const lines = { label, help, value: entry.join("\n"), change, long: true, wrong: why };
    if (field.argument.items?.["x-kind"] !== "path") return <TextInput {...lines} />;
    return <PathInput {...lines} {...paths} />;
  }
  const one = { label, help, value: String(entry), change: fill, wrong: why };
  if (field.kind === "choice") return <Choice {...one} field={field} />;
  if (field.kind !== "path") return <TextInput {...one} />;
  return <PathInput {...one} {...paths} />;
}

function Name({ field, own }: { field: Field; own: string | null }) {
  const { t } = useTranslation();
  return (
    <>
      {own ?? <EngineText>{field.written}</EngineText>}
      {field.required && (
        <>
          {" "}
          <span className="chip">{t("field.required")}</span>
        </>
      )}
    </>
  );
}

/** What the engine says of the argument, and what it takes where the field is left empty. */
function Help({ field }: { field: Field }) {
  const { t } = useTranslation();
  const { argument, kind } = field;
  const left = argument["x-default"] ?? argument.default;
  const told = left !== undefined && kind !== "switch" && String(left) !== "";
  return (
    <>
      {kind === "list" && <span className="said">{t("field.lines")} </span>}
      {argument.items?.enum && (
        <span className="said">
          {t("field.choices")} <EngineText>{argument.items.enum.join(", ")}</EngineText>{" "}
        </span>
      )}
      {argument.description && (
        <span className="said">
          <EngineText>{argument.description}</EngineText>{" "}
        </span>
      )}
      {told && (
        <span className="said">
          {t("field.left_empty")} <EngineText>{String(left)}</EngineText>
        </span>
      )}
    </>
  );
}

/** What is wrong with what a field holds, in words. */
export function useWhy(wrong: Wrong | null): string | null {
  const { t } = useTranslation();
  if (!wrong) return null;
  if (wrong.kind === "together") return t("wrong.together", { others: wrong.others.join(", ") });
  if (wrong.kind === "choices") return t("wrong.choices", { choices: wrong.choices.join(", ") });
  if (wrong.kind === "limits" || wrong.kind === "numbers") {
    const { least, most } = wrong;
    const at = wrong.kind === "limits" ? "wrong" : "wrong.each";
    if (least === null && most === null) return t("wrong.each.number");
    if (most === null) return t(`${at}.or_more`, { least });
    return least === null ? t(`${at}.or_less`, { most }) : t(`${at}.from_to`, { least, most });
  }
  if (wrong.kind !== "count") return t(`wrong.${wrong.kind}`);
  const { least, most } = wrong;
  if (most === null) return t("wrong.at_least", { count: least });
  return least === most ? t("wrong.exactly", { count: most }) : t("wrong.between", { least, most });
}

interface Shown {
  label: ReactNode;
  help: ReactNode;
  wrong: string | null;
}

export function OnOff({
  label,
  help,
  wrong,
  on,
  turn,
}: Shown & { on: boolean; turn: (on: boolean) => void }) {
  return (
    <SwitchField className="field" isSelected={on} onChange={turn} isInvalid={wrong !== null}>
      <SwitchButton className="switch">
        <span className="switch-track" />
        <span>{label}</span>
      </SwitchButton>
      <Text slot="description">{help}</Text>
      <FieldError>{wrong}</FieldError>
    </SwitchField>
  );
}

interface Typed extends Shown {
  value: string;
  change: (text: string) => void;
  /** Whether it takes several lines, and how many are in sight. */
  long?: boolean;
  rows?: number;
}

export function TextInput({
  label,
  help,
  wrong,
  value,
  change,
  long = false,
  rows = 3,
  children,
}: TypedMore) {
  return (
    <TextField className="field" value={value} onChange={change} isInvalid={wrong !== null}>
      <Label>{label}</Label>
      {long ? <TextArea rows={rows} /> : <Input />}
      {children}
      <Text slot="description">{help}</Text>
      <FieldError>{wrong}</FieldError>
    </TextField>
  );
}

type TypedMore = Typed & { children?: ReactNode };

export type Choices = readonly (keyof Choose)[];
const EVERY: Choices = ["file", "folder", "newFile"];
/** The window for each thing the engine says a path can be. */
const WINDOWS = new Map<string, keyof Choose>([
  ["read", "file"],
  ["folder", "folder"],
  ["write", "newFile"],
]);

/** The windows a path can be named in: every one where the engine does not say what it is, or says
 * what the app does not know. */
function choicesOf({ "x-path": roles = [] }: Argument): Choices {
  const windows = roles.map((one) => WINDOWS.get(one)).filter((one) => one !== undefined);
  return windows.length > 0 && windows.length === roles.length ? windows : EVERY;
}

interface PathGiven extends Typed {
  /** The field's name, for the buttons. */
  name: string;
  choices: Choices;
  choose: Choose;
}

export function PathInput({ name, choices, choose, ...typed }: PathGiven) {
  const { t } = useTranslation();
  const { value, change, long, wrong } = typed;
  const [failed, setFailed] = useState(false);
  const pick = async (choice: keyof Choose) => {
    try {
      const path = await choose[choice]();
      setFailed(false);
      if (path === null) return;
      change(long && value.trim() !== "" ? `${value.trimEnd()}\n${path}` : path);
    } catch {
      setFailed(true);
    }
  };
  const type = (text: string) => {
    setFailed(false);
    change(text);
  };
  return (
    <TextInput {...typed} change={type} wrong={failed ? t("choose.failed") : wrong}>
      <div className="buttons">
        {choices.map((choice) => (
          <Button
            key={choice}
            className="quiet-button"
            slot={null}
            aria-label={t(`choose.${choice}_for`, { field: name })}
            onPress={() => void pick(choice)}
          >
            {t(`choose.${choice}`)}
          </Button>
        ))}
      </div>
    </TextInput>
  );
}

/** The choice of none is one of the list, so that a person can take a choice back. */
const NONE = "";

function Choice({ label, help, wrong, value, change, field }: Typed & { field: Field }) {
  const { t } = useTranslation();
  const none = field.required ? [] : [NONE];
  const said = (id: string) => (id === NONE ? t("field.none") : <EngineText>{id}</EngineText>);
  return (
    <Select
      className="field"
      selectedKey={value}
      onSelectionChange={(key) => change(String(key ?? NONE))}
      isInvalid={wrong !== null}
    >
      <Label>{label}</Label>
      <Button className="choice">
        <SelectValue>{said(value)}</SelectValue>
      </Button>
      <Text slot="description">{help}</Text>
      <FieldError>{wrong}</FieldError>
      <Popover className="popover">
        <ListBox>
          {[...none, ...(field.argument.enum ?? [])].map((id) => (
            <ListBoxItem key={id} id={id} textValue={id === NONE ? t("field.none") : id}>
              {said(id)}
            </ListBoxItem>
          ))}
        </ListBox>
      </Popover>
    </Select>
  );
}
