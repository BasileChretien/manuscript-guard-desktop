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
import { useTranslation } from "react-i18next";
import { TextInput } from "../commands/FieldInput.tsx";
import { Doing } from "../commands/InUse.tsx";
import type { PaperReaders, Provider, Reader } from "../engine/providers.ts";
import { Pick } from "../pick.tsx";
import { EngineText, PersonText } from "../quoted.tsx";
import type { OllamaModel, Providers } from "../settings/providers.ts";
import { eachOnce, OnThisComputer } from "../settings/Settings.tsx";
import { Trains } from "../settings/TermsOf.tsx";
import { type Change, isUnderWay, knownOf, type List, type Models } from "./models.ts";
import { Not } from "./NotRun.tsx";
import { Added, Aside } from "./Statement.tsx";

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
  // What a person fills in outlasts a list that cannot be read again, and a paper that is not there.
  // What was said of each model does not: it may not hold any more.
  const paper = list && knownOf(list);
  const title = useRef<HTMLHeadingElement>(null);
  /** The list, and the models that Ollama has, which are offered below it. */
  const both = (read: () => void) => {
    if (!held) read();
    void providers.lookForOllama();
  };
  const over = change !== null && !isUnderWay(change);
  useEffect(() => {
    // What was pressed can have gone with the change, and the focus with it.
    if (over && document.activeElement === document.body) title.current?.focus();
  }, [over]);
  return (
    <section className="models" aria-labelledby="models">
      <h2 id="models" ref={title} tabIndex={-1}>
        {t("models.title")}
      </h2>
      <p>{t("models.says")}</p>
      <p role="status" className="status">
        <Status
          {...{ list, change }}
          reading={state.reading === folder}
          waitsFor={state.waitsFor}
        />
      </p>
      {list?.kind === "no-paper" && <p role="alert">{t("models.no_paper")}</p>}
      {list?.kind === "unread" && <Not title={t("models.unread")} done={list} />}
      {change?.kind === "other-paper" && (
        <p role="alert" className="wrong">
          {t("models.other_paper")}
        </p>
      )}
      {paper && (
        <p>
          {t(list?.kind === "read" ? "panel.of" : "models.was_of")}{" "}
          <PersonText>{paper.project}</PersonText>
          {list?.kind !== "no-paper" && plain(paper.project) !== plain(folder) && (
            <> {t("models.nearest")}</>
          )}
        </p>
      )}
      {list?.kind === "read" && list.paper.models.length > 0 && (
        <ul aria-labelledby="models">
          {list.paper.models.map((one) => (
            <One
              key={one.reader}
              model={one}
              paper={list.paper}
              held={held}
              remove={() => void models.remove(one.reader)}
            />
          ))}
        </ul>
      )}
      {paper && (
        <Add
          key={folder}
          paper={paper}
          providers={providers}
          again={() => both(models.again)}
          held={held}
          add={models.add}
          refused={<Unwritten change={change} />}
        />
      )}
      <div className="buttons">
        <Button
          className="quiet-button"
          aria-disabled={held}
          onPress={() => {
            if (!held) both(show);
          }}
        >
          {t(list ? "models.again" : "models.show")}
        </Button>
      </div>
    </section>
  );
}

/** A folder as it can be compared: Windows takes both slashes, and any case. */
const plain = (folder: string | null) =>
  folder?.replaceAll("/", "\\").replace(/\\+$/, "").toLowerCase();

interface StatusGiven {
  list: List | null;
  change: Change | null;
  reading: boolean;
  waitsFor: string | null;
}

function Status({ list, change, reading, waitsFor }: StatusGiven) {
  const { t } = useTranslation();
  if (reading) return <Doing says={t("models.reading")} waitsFor={waitsFor} />;
  if (isUnderWay(change)) {
    const isAnswered = change?.kind === "answered";
    return <Doing says={t("models.writing")} waitsFor={waitsFor} isAnswered={isAnswered} />;
  }
  const count = list?.kind === "read" ? list.paper.models.length : null;
  return (
    <>
      {change?.kind === "written" && (
        <span className="said">
          {t(change.adds ? "models.added" : "models.removed")}{" "}
          <PersonText>{change.reader}</PersonText>
        </span>
      )}
      {count !== null && (
        <span className="said">
          {count === 0 ? t("models.none") : t("models.count", { count })}
        </span>
      )}
    </>
  );
}

/** That the last change was not written, where it was not. Where there is no paper to write it to, the
 * list says that. */
function Unwritten({ change }: { change: Change | null }) {
  const { t } = useTranslation();
  if (change?.kind === "refused") return <Not title={t("models.unwritten")} done={change} />;
  if (change?.kind !== "no-paper") return null;
  return (
    <p role="alert" className="wrong">
      {t("models.unwritten")}
    </p>
  );
}

interface OneGiven {
  model: Reader;
  paper: PaperReaders;
  held: boolean;
  remove: () => void;
}

function One({ model, paper, held, remove }: OneGiven) {
  const { t } = useTranslation();
  const by = paper.providers.find((one) => one.name === model.provider);
  return (
    <li>
      <PersonText>{model.reader}</PersonText> <Goes model={model} by={by} />{" "}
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

/** Whether a text stays on this computer, and if it does not, what is done with it. A person can give
 * a model of Ollama's servers any name, so of Ollama's the engine asks Ollama. */
export function Goes({ model, by }: { model: Reader; by: Provider | undefined }) {
  const { t } = useTranslation();
  const { goes, where, terms } = model;
  if (!isOllama(by)) return <Trains terms={terms} />;
  if (goes === "this-machine") return <span className="chip">{t("models.here")}</span>;
  if (goes === "not-known") {
    return (
      <>
        <span className="chip" data-trains="unknown">
          {t("models.unsure")}
        </span>{" "}
        <Aside>{where}</Aside>
      </>
    );
  }
  return (
    <>
      <span className="chip">{t("ollama.elsewhere")}</span> <Aside>{where}</Aside>{" "}
      <Trains terms={terms} />
    </>
  );
}

interface AddGiven {
  paper: PaperReaders;
  providers: Providers;
  /** Looks for Ollama again, and reads the list again with it. */
  again: () => void;
  held: boolean;
  add: (reader: string) => Promise<boolean>;
  /** Why the last change was not written, where it was not. */
  refused: ReactNode;
  /** What a page of its own calls the form and its button, and says of a model of Ollama's. */
  own?: { title: string; does: string; ollama: string };
}

/** A form that names a model: its provider, and its name there. */
export function Add({ paper, providers, again, held, add, refused, own }: AddGiven) {
  const { t } = useTranslation();
  const [chosen, setChosen] = useState<string | null>(null);
  const [name, setName] = useState("");
  // The field a name is typed in stays, whatever Ollama is found to have since. So it does once the
  // model is added: the focus can be in it.
  const [typing, setTyping] = useState(false);
  const [tried, setTried] = useState(false);
  const found = useOllama(providers);
  const known = paper.providers.filter((one) => one.builtin);
  const offered = [...eachOnce(known), ...paper.providers.filter((one) => !one.builtin)];
  const by = offered.find((one) => one.name === chosen);
  const has = isOllama(by) && found.length > 0 && !typing;
  // One that was chosen, and that Ollama has no more, is not on the page any more.
  const named = !has || found.some((one) => one.name === name) ? name.trim() : "";
  const missing = t("wrong.missing");
  const fill = (text: string) => {
    setTried(false);
    setName(text);
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (held || !by || named === "") return;
    if (!(await add(`${by.name}/${named}`))) return;
    setTried(false);
    // The next one can be typed already.
    setName((now) => (now.trim() === named ? "" : now));
  };
  const wrong = tried && named === "" ? missing : null;
  return (
    <form onSubmit={submit} noValidate aria-labelledby="add-model">
      <h3 id="add-model">{own?.title ?? t("models.add_title")}</h3>
      <Pick
        label={t("models.provider")}
        help={t("models.provider_help")}
        value={chosen}
        pick={(one) => {
          setChosen(one);
          setTyping(false);
          fill("");
        }}
        wrong={tried && !by ? missing : null}
        options={offered.map((one) => {
          const says = one.terms?.who ?? one.name;
          return { id: one.name, text: says, shown: <Option says={says} /> };
        })}
      />
      {by && (
        <p>{isOllama(by) ? (own?.ollama ?? t("models.of_ollama")) : <Trains terms={by.terms} />}</p>
      )}
      {by && !by.builtin && (
        <p className="wrong">
          <Added to={by} />
        </p>
      )}
      {has ? (
        <Pick
          label={t("models.model")}
          help={t("models.here_help")}
          value={named || null}
          pick={fill}
          wrong={wrong}
          options={found.map((one) => ({
            id: one.name,
            text: one.name,
            shown: (
              <Option
                says={one.name}
                aside={one.elsewhere === null ? null : t("ollama.elsewhere")}
              />
            ),
          }))}
        />
      ) : (
        <>
          {isOllama(by) && <OnThisComputer providers={providers} again={again} />}
          <TextInput
            label={t("models.model")}
            help={t("models.model_help")}
            value={name}
            change={(text) => {
              setTyping(true);
              fill(text);
            }}
            wrong={wrong}
          />
        </>
      )}
      {refused}
      <Button className="quiet-button" type="submit" aria-disabled={held}>
        {own?.does ?? t("models.add")}
      </Button>
    </form>
  );
}

function Option({ says, aside = null }: { says: string; aside?: string | null }) {
  return (
    <>
      <EngineText>{says}</EngineText>
      {aside !== null && (
        <>
          {" "}
          <span>{aside}</span>
        </>
      )}
    </>
  );
}
