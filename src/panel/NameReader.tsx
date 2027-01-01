// Names who reads as a reviewer: a model of the paper's list, or a person.

import { type FormEvent, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { Label } from "react-aria-components/Label";
import { Radio, RadioGroup } from "react-aria-components/RadioGroup";
import { Text } from "react-aria-components/Text";
import { useTranslation } from "react-i18next";
import { TextInput } from "../commands/FieldInput.tsx";
import { Pick } from "../pick.tsx";
import { PersonText } from "../quoted.tsx";
import { knownOf, type Models } from "./models.ts";

interface Given {
  models: Models;
  folder: string;
  held: boolean;
  /** What the reviewer is called. */
  name: string;
  /** Those who are named already. */
  taken: readonly string[];
  /** Gives whether it was written. */
  add: (reader: string) => Promise<boolean>;
}

const KINDS = ["person", "model"] as const;
type Kind = (typeof KINDS)[number];

export function NameReader(given: Given) {
  const { t } = useTranslation();
  const [isOpen, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const was = useRef(isOpen);
  useEffect(() => {
    if (was.current && !isOpen) button.current?.focus();
    was.current = isOpen;
  }, [isOpen]);
  if (isOpen) return <Form {...given} close={() => setOpen(false)} />;
  return (
    <Button
      ref={button}
      className="quiet-button"
      aria-label={t("who.reader.add_for", { reviewer: given.name })}
      onPress={() => setOpen(true)}
    >
      {t("who.reader.add")}
    </Button>
  );
}

function Form({ models, folder, held, name, taken, add, close }: Given & { close: () => void }) {
  const { t } = useTranslation();
  const [kind, setKind] = useState<Kind>("person");
  const [typed, setTyped] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  const reader = kind === "person" ? typed.trim() : chosen;
  useEffect(() => {
    const first = tries === 0 ? "input:checked" : "[data-invalid] :is(input, button)";
    form.current?.querySelector<HTMLElement>(first)?.focus();
  }, [tries]);
  const wrong = tries > 0 && !reader ? t("wrong.missing") : null;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (held) return;
    if (!reader) return setTries(tries + 1);
    if (await add(reader)) close();
  };
  return (
    <form
      ref={form}
      className="answer"
      onSubmit={(event) => void submit(event)}
      noValidate
      aria-label={t("who.reader.add_for", { reviewer: name })}
    >
      <RadioGroup
        className="field"
        value={kind}
        onChange={(now) => {
          setTries(0);
          setKind(now === "model" ? "model" : "person");
        }}
      >
        <Label>{t("who.reader.kind")}</Label>
        <div className="choices">
          {KINDS.map((one) => (
            <Radio key={one} value={one} className="side">
              <span className="side-name">{t(`who.reader.kinds.${one}`)}</span>
            </Radio>
          ))}
        </div>
        <Text slot="description">{t("who.reader.help")}</Text>
      </RadioGroup>
      {kind === "person" ? (
        <TextInput
          label={t("who.reader.person")}
          help={t("who.reader.person_help")}
          value={typed}
          change={setTyped}
          wrong={wrong}
        />
      ) : (
        <OfList {...{ models, folder, held, taken, chosen, wrong }} choose={setChosen} />
      )}
      <div className="buttons">
        <Button className="main-button" type="submit" aria-disabled={held}>
          {t("who.reader.do")}
        </Button>
        <Button className="quiet-button" onPress={close}>
          {t("who.cancel")}
        </Button>
      </div>
    </form>
  );
}

interface OfListGiven extends Pick<Given, "models" | "folder" | "held" | "taken"> {
  chosen: string | null;
  wrong: string | null;
  choose: (reader: string) => void;
}

/** The models that the paper lists, which are those that can be asked. */
function OfList({ models, folder, held, taken, chosen, wrong, choose }: OfListGiven) {
  const { t } = useTranslation();
  const { list } = useSyncExternalStore(models.subscribe, () => models.state);
  const paper = list.kind !== "none" && list.folder === folder ? knownOf(list) : null;
  if (!paper) {
    return (
      <div className="buttons">
        <Button
          className="quiet-button"
          aria-disabled={held}
          onPress={() => !held && void models.look(folder)}
        >
          {t("who.reader.show_models")}
        </Button>
      </div>
    );
  }
  const left = paper.models.filter((one) => !taken.includes(one.reader));
  if (left.length === 0) return <p>{t("who.reader.no_models")}</p>;
  return (
    <Pick
      label={t("who.reader.model")}
      help={t("who.reader.model_help")}
      value={chosen}
      pick={choose}
      wrong={wrong}
      options={left.map(({ reader }) => ({
        id: reader,
        text: reader,
        shown: <PersonText>{reader}</PersonText>,
      }))}
    />
  );
}
