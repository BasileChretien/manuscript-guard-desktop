// The key of one provider: whether Windows has one, and the buttons to add, replace and remove it.

import { type FormEvent, useState, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { FieldError } from "react-aria-components/FieldError";
import { Input } from "react-aria-components/Input";
import { Label } from "react-aria-components/Label";
import { Text } from "react-aria-components/Text";
import { TextField } from "react-aria-components/TextField";
import { useTranslation } from "react-i18next";
import type { Place } from "../engine/client.ts";
import { type NamedKey, placed } from "../engine/providers.ts";
import { Question } from "../question.tsx";
import { EngineText, OutsideText } from "../quoted.tsx";
import { type KeyFault, OPENROUTER, type Providers } from "./providers.ts";

interface Given {
  /** Whose key it is, as the screen names them. */
  who: string;
  named: NamedKey;
  address: string;
  providers: Providers;
}

export function KeyAt({ who, named, address, providers }: Given) {
  const { t } = useTranslation();
  const { keys, signingIn } = useSyncExternalStore(providers.subscribe, () => providers.state);
  const place: Place = { variable: named.variable, address };
  const { held, fault, changing = false } = keys[placed(place)] ?? {};
  const [typing, setTyping] = useState(false);
  const [asking, setAsking] = useState(false);
  // Whether the person was at the field or at a question, so that the focus goes back to a button.
  const [came, setCame] = useState(false);
  if (typing) {
    const close = () => {
      providers.settle(place);
      setCame(true);
      setTyping(false);
    };
    return <Typing who={who} place={place} providers={providers} close={close} />;
  }
  const signs = placed(place) === placed(OPENROUTER);
  if (signs && signingIn) return <SigningIn stop={providers.stopSignIn} />;
  const type = () => {
    providers.settle(place);
    setTyping(true);
  };
  const signIn = () => {
    const words = { title: t("name"), done: t("signin.done"), refused: t("signin.refused") };
    void providers.signIn(words);
  };
  return (
    <>
      <p role="status" className="status">
        {held === true && t("keys.held")}
        {held === false && t("keys.none")}
        {held === false && named.state === "set" && (
          <>
            {" "}
            {t("keys.environment")} <EngineText>{named.variable}</EngineText>
          </>
        )}
      </p>
      {fault && <Trouble fault={fault} />}
      <div className="buttons">
        <Button
          className="quiet-button"
          autoFocus={came}
          aria-label={t(held ? "keys.replace_for" : "keys.add_for", { who })}
          onPress={type}
        >
          {t(held ? "keys.replace" : "keys.add")}
        </Button>
        {signs && (
          <Button className="quiet-button" onPress={signIn}>
            {t("signin.start")}
          </Button>
        )}
        {held && (
          <Button
            className="quiet-button"
            aria-disabled={changing}
            aria-label={t("keys.remove_for", { who })}
            onPress={() => !changing && setAsking(true)}
          >
            {t("keys.remove")}
          </Button>
        )}
      </div>
      <Question
        title={t("keys.remove_ask", { who })}
        open={asking}
        yes={t("keys.remove")}
        no={t("keys.leave")}
        answer={(yes) => {
          setAsking(false);
          if (yes) void providers.forget(place);
        }}
      >
        <p>{t("keys.remove_says")}</p>
      </Question>
    </>
  );
}

interface TypingGiven {
  who: string;
  place: Place;
  providers: Providers;
  close: () => void;
}

function Typing({ who, place, providers, close }: TypingGiven) {
  const { t } = useTranslation();
  const [typed, setTyped] = useState("");
  const { fault, changing = false } = providers.keyAt(place);
  const keep = async (event: FormEvent) => {
    event.preventDefault();
    if (!changing && (await providers.keep(place, typed))) close();
  };
  return (
    <form onSubmit={keep} noValidate>
      <TextField
        className="field"
        // Shown as dots: a screen can be shared, or looked at.
        type="password"
        autoComplete="off"
        autoFocus
        value={typed}
        onChange={setTyped}
        isInvalid={!!fault}
      >
        <Label>{t("keys.for", { who })}</Label>
        <Input />
        <Text slot="description">
          {t("keys.goes_to")} <EngineText>{place.address}</EngineText>
        </Text>
        <FieldError>{fault && <Words fault={fault} />}</FieldError>
      </TextField>
      <div className="buttons">
        <Button className="main-button" type="submit" aria-disabled={changing}>
          {t("keys.keep")}
        </Button>
        <Button className="quiet-button" onPress={close}>
          {t("keys.cancel")}
        </Button>
      </div>
    </form>
  );
}

function SigningIn({ stop }: { stop: () => void }) {
  const { t } = useTranslation();
  return (
    <>
      <p role="status">{t("signin.waiting")}</p>
      <Button className="quiet-button" autoFocus onPress={stop}>
        {t("signin.stop")}
      </Button>
    </>
  );
}

/** What went wrong with a key, said aloud as it appears. */
export function Trouble({ fault }: { fault: KeyFault }) {
  return (
    <p role="alert" className="wrong">
      <Words fault={fault} />
    </p>
  );
}

function Words({ fault: { code, quoted } }: { fault: KeyFault }) {
  const { t } = useTranslation();
  return (
    <>
      {t(`keys.faults.${code}`)} {quoted && <OutsideText>{quoted}</OutsideText>}
    </>
  );
}
