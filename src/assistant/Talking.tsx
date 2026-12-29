// The conversation: what was said, what the model does now, how its last turn ended, and what the person
// can do then.

import {
  type FormEvent,
  type KeyboardEvent,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Button } from "react-aria-components/Button";
import { Label } from "react-aria-components/Label";
import { Text as Help } from "react-aria-components/Text";
import { TextArea } from "react-aria-components/TextArea";
import { TextField } from "react-aria-components/TextField";
import { useTranslation } from "react-i18next";
import { EngineText, PersonText } from "../quoted.tsx";
import { KeyAt } from "../settings/KeyAt.tsx";
import type { Providers } from "../settings/providers.ts";
import type { Paper } from "../write/paper.ts";
import type { Assistant, Talk, Trouble } from "./assistant.ts";
import { whoOf } from "./Before.tsx";
import { Letters } from "./Letters.tsx";
import { NotGiven } from "./NotGiven.tsx";
import { type ChangedText, Proposed } from "./Proposed.tsx";
import type { Proposals } from "./proposals.ts";
import { Said } from "./Said.tsx";
import { type Turn, waits } from "./turns.ts";

export type Text = ChangedText & Pick<Paper, "save">;

interface Given {
  assistant: Assistant;
  providers: Providers;
  talk: Talk;
  tools: ReadonlyMap<string, string>;
  text: Text;
  write: () => void;
}

export function Talking({ assistant, providers, talk, tools, text, write }: Given) {
  const { t } = useTranslation();
  const unsaved = useSyncExternalStore(text.subscribe, () => text.unsaved.length > 0);
  /** Whether something was not sent, since not all of the text could be saved. */
  const [kept, setKept] = useState(false);
  /** Does what has the model read the paper, once the text is as the person sees it. */
  const saved = async (send: () => Promise<void>) => {
    const isSaved = await text.save();
    setKept(!isSaved);
    if (isSaved) await send();
  };
  const { trouble } = useSyncExternalStore(assistant.subscribe, () => assistant.state);
  const { sending, turns, doing, over } = talk;
  const last = turns.at(-1);
  const way = doing || over ? null : wayOn(trouble, last);
  const does: Record<Way, () => unknown> = {
    "ask-again": assistant.again,
    fresh: assistant.fresh,
    another: assistant.another,
    "go-on": () => saved(assistant.goOn),
    "try-again": () => saved(assistant.goOn),
  };
  return (
    <>
      <h2>{t("assistant.talk.title")}</h2>
      <p>
        {t("assistant.talk.with")} <PersonText>{sending.model}</PersonText>
      </p>
      <Spoken turns={turns} model={sending.model} tools={tools} proposals={assistant.proposals} />
      <p role="status" className="status">
        {doing ? <Doing talk={talk} /> : !trouble && last && <How turn={last} />}
      </p>
      {!doing && !trouble && last && <Why turn={last} />}
      {trouble && <Refused trouble={trouble} />}
      {over && !doing && last?.ended?.how !== "lost" && (
        <p role="alert" className="wrong">
          {t("assistant.over")}
        </p>
      )}
      {!doing && !over && isAboutKey(assistant, talk, trouble) && sending.to.key && (
        <KeyAt
          who={whoOf(sending.to)}
          named={{ variable: sending.to.key.variable, state: "unset" }}
          address={sending.to.base_url}
          providers={providers}
        />
      )}
      <Proposed proposals={assistant.proposals} text={text} write={write} />
      {unsaved && !over && <p className="note">{t("assistant.talk.unsaved")}</p>}
      {kept && unsaved && (
        <div role="alert" className="way">
          <p className="wrong">{t("assistant.talk.not_saved")}</p>
          <Button
            className="quiet-button"
            onPress={() => {
              text.toUnsaved();
              write();
            }}
          >
            {t("build.to_text")}
          </Button>
        </div>
      )}
      {way && (
        <div className="buttons way">
          <Button className="main-button" onPress={() => void does[way]()}>
            {t(WAYS[way])}
          </Button>
        </div>
      )}
      <Say
        assistant={assistant}
        talk={talk}
        send={() => saved(assistant.say)}
        says={t(unsaved ? "assistant.talk.save_and_send" : "assistant.talk.send")}
      />
      <Letters assistant={assistant} talk={talk} />
      <div className="buttons after">
        {(["fresh", "another"] as const)
          .filter((one) => one !== way && !(over && one === "another"))
          .map((one) => (
            <Button
              key={one}
              className="quiet-button"
              aria-disabled={doing !== null}
              onPress={() => void does[one]()}
            >
              {t(WAYS[one])}
            </Button>
          ))}
      </div>
      <Fresh proposals={assistant.proposals} />
    </>
  );
}

/** What goes with this conversation, and what of it is kept. */
function Fresh({ proposals }: { proposals: Proposals }) {
  const { t } = useTranslation();
  const { offers } = useSyncExternalStore(proposals.subscribe, () => proposals.state);
  const isWaiting = offers.some((one) => one.talk !== null && one.answer === null);
  return (
    <p>
      {t("assistant.talk.fresh_says")} {isWaiting && t("assistant.talk.fresh_waits")}{" "}
      {t("assistant.kept")} {t("assistant.recorded")}
    </p>
  );
}

/** Whether what went wrong is the provider's key, or there is none. */
function isAboutKey(assistant: Assistant, { sending, turns }: Talk, trouble: Trouble | null) {
  if (assistant.isKeyless(sending)) return true;
  if (trouble) return trouble.kind === "refused" && trouble.reason === "auth";
  const ended = turns.at(-1)?.ended;
  return ended?.how === "failed" && ended.kind === "auth";
}

interface SpokenGiven {
  turns: readonly Turn[];
  model: string;
  tools: ReadonlyMap<string, string>;
  proposals: Proposals;
}

/** All that was said. Its end stays in view as it grows, unless the person scrolled away. A screen
 * reader would read all of it again at each word, so it is read when the person goes to it. */
function Spoken({ turns, model, tools, proposals }: SpokenGiven) {
  const { t } = useTranslation();
  const box = useRef<HTMLElement>(null);
  const follows = useRef(true);
  const count = useRef(turns.length);
  useEffect(() => {
    // What the person just said is where they are.
    if (turns.length > count.current) follows.current = true;
    count.current = turns.length;
    if (box.current && follows.current) box.current.scrollTop = box.current.scrollHeight;
  }, [turns]);
  if (turns.length === 0) return <p>{t("assistant.talk.empty")}</p>;
  return (
    <section
      ref={box}
      className="talk"
      aria-label={t("assistant.talk.said")}
      aria-live="off"
      // biome-ignore lint/a11y/noNoninteractiveTabindex: with no focus the keyboard cannot scroll it
      tabIndex={0}
      onScroll={({ currentTarget: { scrollTop, clientHeight, scrollHeight } }) => {
        follows.current = scrollTop + clientHeight >= scrollHeight - 4;
      }}
    >
      {turns.map((one, at) => (
        <Said
          // biome-ignore lint/suspicious/noArrayIndexKey: a turn stays where it is, and has no name
          key={at}
          turn={one}
          model={model}
          tools={tools}
          proposals={proposals}
        >
          {/* How the last one ended stands below, beside what can be done. */}
          {at < turns.length - 1 && one.ended && one.ended.how !== "answered" && (
            <p className="note">
              <How turn={one} />
            </p>
          )}
        </Said>
      ))}
    </section>
  );
}

function Doing({ talk: { doing, turns } }: { talk: Talk }) {
  const { t } = useTranslation();
  if (doing === "stopping") return t("assistant.talk.ending");
  const last = turns.at(-1)?.pieces.at(-1);
  if (last?.kind === "tool" && last.waits !== null) {
    return (
      <>
        {t("assistant.talk.waiting")} <EngineText>{last.waits}</EngineText>
      </>
    );
  }
  return t("assistant.talk.answering");
}

/** How a turn ended, in the app's words. */
function How({ turn: { ended } }: { turn: Turn }) {
  const { t } = useTranslation();
  return ended && t(`assistant.ended.${ended.how === "refused" ? "failed" : ended.how}`);
}

/** The endings that the app's own words say all of. */
const SAID = ["answered", "stopped", "steps", "lost"];

/** Why, in the engine's words, where they say more. */
function Why({ turn: { ended } }: { turn: Turn }) {
  const { t } = useTranslation();
  if (!ended || SAID.includes(ended.how) || !("why" in ended) || ended.why === "") return null;
  return (
    <p className="wrong">
      {t("assistant.ended.why")} <EngineText>{ended.why}</EngineText>
    </p>
  );
}

/** The refusals the app has words for. The engine can add one, which is then said by its own. */
const REASONS = ["not-agreed", "another-provider", "another-paper", "read-before", "auth"] as const;
/** Those that only another conversation ends. */
const ENDS: readonly string[] = ["another-provider", "another-paper", "read-before"];

function Refused({ trouble }: { trouble: Trouble }) {
  const { t } = useTranslation();
  const title = t(trouble.isBack ? "assistant.not_given.back" : "assistant.not_given.turn");
  if (trouble.kind === "not-given") return <NotGiven title={title} got={trouble.got} />;
  const reason = REASONS.find((one) => one === trouble.reason);
  return (
    <div role="alert" className="wrong">
      <p>
        {title} {reason && t(`assistant.refused.${reason}`)}
      </p>
      <p>
        {t("assistant.ended.why")} <EngineText>{trouble.why}</EngineText>
      </p>
    </div>
  );
}

/** The failure of a conversation that the engine cannot record in the paper, and so sends nothing of. */
const RECORD = "record";

/** What there is to do now, beside saying something else. */
type Way = "ask-again" | "fresh" | "another" | "go-on" | "try-again";

function wayOn(trouble: Trouble | null, last: Turn | undefined): Way | null {
  if (trouble?.kind === "refused") {
    if (trouble.reason === "not-agreed") return "ask-again";
    if (ENDS.includes(trouble.reason)) return "fresh";
  }
  if (last?.ended?.how === "no-tools") return "another";
  if (last?.ended?.how === "failed" && last.ended.kind === RECORD) return "fresh";
  if (!last || !waits(last)) return null;
  return last.ended?.how === "steps" ? "go-on" : "try-again";
}

const WAYS = {
  "ask-again": "assistant.question.again",
  fresh: "assistant.talk.fresh",
  another: "assistant.question.another",
  "go-on": "assistant.ended.go_on",
  "try-again": "assistant.ended.again",
} as const;

interface SayGiven {
  assistant: Assistant;
  talk: Talk;
  send: () => Promise<void>;
  /** What the button that sends is called. */
  says: string;
}

function Say({ assistant, talk: { turns, doing, over }, send, says }: SayGiven) {
  const { t } = useTranslation();
  const { draft } = useSyncExternalStore(assistant.subscribe, () => assistant.state);
  const form = useRef<HTMLFormElement>(null);
  const field = () => form.current?.querySelector("textarea");
  useEffect(() => {
    // The person said yes, or came back, and what they do next is to say something.
    form.current?.querySelector("textarea")?.focus();
  }, []);
  const count = turns.length;
  useEffect(() => {
    // What was said takes its room above, and Stop has to stay in view while the model answers.
    if (count > 0) form.current?.scrollIntoView({ block: "nearest" });
  }, [count]);
  const was = useRef(doing);
  useEffect(() => {
    // Stop has gone as the turn ended, and the focus with it where it was there.
    if (was.current && !doing && document.activeElement === document.body) {
      form.current?.querySelector("textarea")?.focus();
    }
    was.current = doing;
  }, [doing]);
  const free = doing === null && !over && draft.trim() !== "";
  const go = () => {
    if (free) void send();
    field()?.focus();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    go();
  };
  const press = (event: KeyboardEvent) => {
    // The Enter that ends what an input method wrote is not one that sends it.
    if (event.key !== "Enter" || !event.ctrlKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    go();
  };
  return (
    <form ref={form} onSubmit={submit} noValidate>
      <TextField
        className="field"
        value={draft}
        onChange={(text) => assistant.type(text)}
        isReadOnly={over}
      >
        <Label>{t("assistant.talk.message")}</Label>
        <TextArea rows={3} dir="auto" onKeyDown={press} />
        <Help slot="description">{t("assistant.talk.message_help")}</Help>
      </TextField>
      <div className="buttons">
        <Button className="main-button" type="submit" aria-disabled={!free}>
          {says}
        </Button>
        {doing && (
          <Button
            className="quiet-button"
            aria-disabled={doing === "stopping"}
            onPress={assistant.stop}
          >
            {t(doing === "stopping" ? "assistant.talk.stopping" : "assistant.talk.stop")}
          </Button>
        )}
      </div>
    </form>
  );
}
