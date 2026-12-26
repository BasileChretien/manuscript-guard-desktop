// The models that read the paper, with a button to take each off its list and a form to add one.

import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Button } from "react-aria-components/Button";
import { FieldError } from "react-aria-components/FieldError";
import { Label } from "react-aria-components/Label";
import { ListBox, ListBoxItem } from "react-aria-components/ListBox";
import { Popover } from "react-aria-components/Popover";
import { Select, SelectValue } from "react-aria-components/Select";
import { Text } from "react-aria-components/Text";
import { useTranslation } from "react-i18next";
import { Box } from "../box.tsx";
import { TextInput } from "../commands/FieldInput.tsx";
import type { PaperReaders, Provider, Reader } from "../engine/providers.ts";
import { EngineText, PersonText } from "../quoted.tsx";
import type { OllamaModel, Providers } from "../settings/providers.ts";
import { eachOnce, OnThisComputer } from "../settings/Settings.tsx";
import { Trains } from "../settings/TermsOf.tsx";
import type { Models, ModelsState, NotDone } from "./models.ts";
import { NotRun } from "./NotRun.tsx";
import { Added } from "./Statement.tsx";

interface Given {
  models: Models;
  providers: Providers;
  /** The paper's folder, as the page has it now. */
  folder: string;
  /** Whether nothing can be asked of the engine for now. */
  held: boolean;
  show: () => void;
}

export function ModelList({ models, providers, folder, held, show }: Given) {
  const { t } = useTranslation();
  const state = useSyncExternalStore(models.subscribe, () => models.state);
  const list = state.list.kind !== "none" && state.list.folder === folder ? state.list : null;
  const change = list && state.change;
  const title = useRef<HTMLHeadingElement>(null);
  const takenOff = change?.kind === "written" && !change.adds;
  useEffect(() => {
    // The button that was pressed has gone with its model, and the focus with it.
    if (takenOff && document.activeElement === document.body) title.current?.focus();
  }, [takenOff]);
  return (
    <section className="models" aria-labelledby="models">
      <h2 id="models" ref={title} tabIndex={-1}>
        {t("models.title")}
      </h2>
      <p>{t("models.says")}</p>
      <p role="status" className="status">
        {list && <Status list={list} change={change} />}
      </p>
      {list?.kind === "no-paper" && <p role="alert">{t("models.no_paper")}</p>}
      {list?.kind === "unread" && <Not title={t("models.unread")} done={list} />}
      {list?.kind === "read" && list.paper.models.length > 0 && (
        <ul aria-labelledby="models">
          {list.paper.models.map((one) => (
            <One
              key={one.reader}
              model={one}
              paper={list.paper}
              providers={providers}
              held={held}
              remove={() => void models.remove(one.reader)}
            />
          ))}
        </ul>
      )}
      {list?.kind === "read" && (
        <Add
          key={folder}
          paper={list.paper}
          providers={providers}
          held={held}
          add={models.add}
          refused={
            change?.kind === "refused" && <Not title={t("models.unwritten")} done={change} />
          }
        />
      )}
      <div className="buttons">
        <Button
          className="quiet-button"
          aria-disabled={held}
          onPress={() => {
            if (held) return;
            show();
            // Where a model runs is Ollama's to say.
            void providers.lookForOllama();
          }}
        >
          {t(list ? "models.again" : "models.show")}
        </Button>
      </div>
    </section>
  );
}

function Status({ list, change }: ModelsState) {
  const { t } = useTranslation();
  if (list.kind === "reading") return t("models.reading");
  if (change?.kind === "writing") return t("models.writing");
  if (list.kind !== "read") return null;
  const count = list.paper.models.length;
  return (
    <>
      {change?.kind === "written" && (
        <span className="said">
          {t(change.adds ? "models.added" : "models.removed")}{" "}
          <PersonText>{change.reader}</PersonText>
        </span>
      )}
      <span className="said">{count === 0 ? t("models.none") : t("models.count", { count })}</span>
    </>
  );
}

/** What the engine did not do, and why. */
function Not({ title, done: { outcome, said } }: { title: string; done: NotDone }) {
  return (
    <div role="alert" className="wrong">
      <p>
        {title} {outcome.kind !== "done" && <NotRun outcome={outcome} />}
      </p>
      {said.trim() !== "" && (
        <Box label={title}>
          <EngineText>{said.trim()}</EngineText>
        </Box>
      )}
    </div>
  );
}

interface OneGiven {
  model: Reader;
  paper: PaperReaders;
  providers: Providers;
  held: boolean;
  remove: () => void;
}

function One({ model, paper, providers, held, remove }: OneGiven) {
  const { t } = useTranslation();
  const by = paper.providers.find((one) => one.name === model.provider);
  return (
    <li>
      <PersonText>{model.reader}</PersonText> <Goes model={model} by={by} providers={providers} />{" "}
      <Button
        className="quiet-button"
        aria-disabled={held}
        aria-label={t("models.remove_for", { model: model.reader })}
        onPress={() => !held && remove()}
      >
        {t("models.remove")}
      </Button>
    </li>
  );
}

const isOllama = (one: Provider | undefined) => one?.builtin === true && one.name === "ollama";

/** The models Ollama says it has, where it was found. */
function useOllama(providers: Providers): readonly OllamaModel[] {
  const { ollama } = useSyncExternalStore(providers.subscribe, () => providers.state);
  return (ollama.kind === "found" && ollama.ollama?.models) || [];
}

/** Whether a text stays on this computer, and if it does not, what is done with it. */
function Goes({
  model,
  by,
  providers,
}: {
  model: Reader;
  by: Provider | undefined;
  providers: Providers;
}) {
  const { t } = useTranslation();
  const found = useOllama(providers);
  if (!isOllama(by)) return <Trains terms={by?.terms ?? null} />;
  // The engine goes by the name, and a person can give a model of Ollama's servers another.
  const elsewhere = found.some((one) => one.name === model.model && one.elsewhere !== null);
  if (model.goes === "this-machine" && !elsewhere) {
    return <span className="chip">{t("models.here")}</span>;
  }
  return (
    <>
      <span className="chip">{t("ollama.elsewhere")}</span>{" "}
      <Trains terms={by?.terms_passed_on ?? null} />
    </>
  );
}

interface AddGiven {
  paper: PaperReaders;
  providers: Providers;
  held: boolean;
  add: (reader: string) => Promise<boolean>;
  /** Why the last change was not written, where it was not. */
  refused: ReactNode;
}

function Add({ paper, providers, held, add, refused }: AddGiven) {
  const { t } = useTranslation();
  const [chosen, setChosen] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [tried, setTried] = useState(false);
  const found = useOllama(providers);
  const known = paper.providers.filter((one) => one.builtin);
  const offered = [...eachOnce(known), ...paper.providers.filter((one) => !one.builtin)];
  const by = offered.find((one) => one.name === chosen);
  const missing = t("wrong.missing");
  const fill = (text: string) => {
    setTried(false);
    setName(text);
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    const model = name.trim();
    if (held || !by || model === "") return;
    if (await add(`${by.name}/${model}`)) fill("");
  };
  const wrong = tried && name.trim() === "" ? missing : null;
  return (
    <form onSubmit={submit} noValidate aria-labelledby="add-model">
      <h3 id="add-model">{t("models.add_title")}</h3>
      <Pick
        label={t("models.provider")}
        help={t("models.provider_help")}
        value={chosen}
        pick={(one) => {
          setChosen(one);
          fill("");
        }}
        wrong={tried && !by ? missing : null}
        options={offered.map((one) => ({ id: one.name, says: one.terms?.who ?? one.name }))}
      />
      {by && (
        <p>
          <Trains terms={by.terms} />
        </p>
      )}
      {by && !by.builtin && (
        <p className="wrong">
          <Added to={by} />
        </p>
      )}
      {isOllama(by) && found.length > 0 ? (
        <Pick
          label={t("models.model")}
          help={t("models.here_help")}
          value={name || null}
          pick={fill}
          wrong={wrong}
          options={found.map((one) => ({
            id: one.name,
            says: one.name,
            aside: one.elsewhere === null ? null : t("ollama.elsewhere"),
          }))}
        />
      ) : (
        <>
          {isOllama(by) && <OnThisComputer providers={providers} />}
          <TextInput
            label={t("models.model")}
            help={t("models.model_help")}
            value={name}
            change={fill}
            wrong={wrong}
          />
        </>
      )}
      {refused}
      <Button className="quiet-button" type="submit" aria-disabled={held}>
        {t("models.add")}
      </Button>
    </form>
  );
}

interface PickGiven {
  label: string;
  help: string;
  value: string | null;
  pick: (id: string) => void;
  wrong: string | null;
  options: { id: string; says: string; aside?: string | null }[];
}

function Pick({ label, help, value, pick, wrong, options }: PickGiven) {
  const { t } = useTranslation();
  const now = options.find((one) => one.id === value);
  return (
    <Select
      className="field"
      selectedKey={value}
      onSelectionChange={(key) => key !== null && pick(String(key))}
      isInvalid={wrong !== null}
    >
      <Label>{label}</Label>
      <Button className="choice">
        <SelectValue>{now ? <EngineText>{now.says}</EngineText> : t("models.choose")}</SelectValue>
      </Button>
      <Text slot="description">{help}</Text>
      <FieldError>{wrong}</FieldError>
      <Popover className="popover">
        <ListBox>
          {options.map(({ id, says, aside = null }) => (
            <ListBoxItem key={id} id={id} textValue={says}>
              <EngineText>{says}</EngineText>
              {aside !== null && (
                <>
                  {" "}
                  <span>{aside}</span>
                </>
              )}
            </ListBoxItem>
          ))}
        </ListBox>
      </Popover>
    </Select>
  );
}
