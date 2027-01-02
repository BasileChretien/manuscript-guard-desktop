// What the authors say of the file with the data and the code, each written in `paper.yaml` by the engine
// on a press of its own: which inputs go in, how to ask for the rest, the licence, and the DOI that the
// repository gave.

import { type FormEvent, type ReactNode, useId, useState } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { OnOff, TextInput } from "../commands/FieldInput.tsx";
import { Not } from "../panel/NotRun.tsx";
import { kilobytes } from "../panel/Statement.tsx";
import { EngineText, PersonText } from "../quoted.tsx";
import {
  type DataCodeOf,
  type DataCodeState,
  isChosen,
  isEmpty,
  isToGo,
  isTyped,
  licencesOf,
  type Setting,
} from "./data-code.ts";
import type { Input, Packaged } from "./packaged.ts";

export interface SettingsGiven {
  files: DataCodeOf;
  state: DataCodeState;
  told: Packaged;
  /** Whether the file is being made, and nothing is to be written meanwhile. */
  isMaking: boolean;
}

/** Which of what the analysis read goes in. */
export function Share(given: SettingsGiven) {
  const { t } = useTranslation();
  const { files, state, told } = given;
  const { share } = state.drafts;
  const asked = told.inputs.filter((one) => one.isAskable);
  const others = told.inputs.filter((one) => !one.isAskable);
  return (
    <One {...given} of="share" isForm={asked.length > 0 || others.some(isToGo)}>
      {() => (
        <>
          {asked.length === 0 && <p>{t("send.data.share.none")}</p>}
          {asked.map((one) => (
            <OnOff
              key={one.path}
              label={<PersonText>{one.path}</PersonText>}
              help={<Why input={one} />}
              on={isChosen(one, state.drafts)}
              turn={(on) => files.fill("share", { ...share, [one.path]: on })}
              wrong={null}
            />
          ))}
          {others.length > 0 && (
            <>
              <h4>{t("send.data.share.others")}</h4>
              <ul aria-label={t("send.data.share.others")}>
                {others.map((one) => (
                  <li key={one.path}>
                    <PersonText>{one.path}</PersonText> <Why input={one} />{" "}
                    {isToGo(one) && t("send.data.share.to_go")}
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </One>
  );
}

/** Whether an input goes in as the project is now, and why. */
function Why({ input: { isIn, why, bytes } }: { input: Input }) {
  const { t } = useTranslation();
  return (
    <>
      {t(isIn ? "send.data.share.in" : "send.data.share.out")} <EngineText>{why}</EngineText>{" "}
      {bytes !== null && t("send.data.size", { size: kilobytes(bytes) })}
    </>
  );
}

/** How to obtain what stays out. */
export function Request(given: SettingsGiven) {
  const { t } = useTranslation();
  const { files, state, told } = given;
  return (
    <One {...given} of="request" says={told.request}>
      {(wrong) => (
        <TextInput
          label={t("send.data.request.label")}
          help={t("send.data.request.help")}
          value={state.drafts.request ?? told.request ?? ""}
          change={(text) => files.fill("request", text)}
          wrong={wrong}
          long
        />
      )}
    </One>
  );
}

export function Licence(given: SettingsGiven) {
  const { t } = useTranslation();
  const { files, state, told } = given;
  const { licence } = state.drafts;
  const typed = licencesOf(told, state.drafts);
  const fill = (at: number, text: string) => files.fill("licence", { ...licence, [at]: text });
  const more = (
    <Button className="quiet-button" onPress={() => fill(typed.length, "")}>
      {t("send.data.licence.more")}
    </Button>
  );
  return (
    <One {...given} of="licence" says={told.licence.join(", ")} more={more}>
      {(wrong) =>
        typed.map((text, at) => (
          <TextInput
            // biome-ignore lint/suspicious/noArrayIndexKey: a field is known by its place alone
            key={at}
            label={
              at === 0
                ? t("send.data.licence.label")
                : t("send.data.licence.another", { number: at + 1 })
            }
            help={at === 0 ? t("send.data.licence.help") : null}
            value={text}
            change={(now) => fill(at, now)}
            wrong={at === 0 ? wrong : null}
          />
        ))
      }
    </One>
  );
}

export function Doi(given: SettingsGiven) {
  const { t } = useTranslation();
  const { files, state, told } = given;
  return (
    <One {...given} of="doi" says={told.doi}>
      {(wrong) => (
        <TextInput
          label={t("send.data.doi.label")}
          help={t("send.data.doi.help")}
          value={state.drafts.doi ?? told.doi ?? ""}
          change={(text) => files.fill("doi", text)}
          wrong={wrong}
        />
      )}
    </One>
  );
}

interface OneGiven extends SettingsGiven {
  of: Setting;
  /** What the project says of it now, where that is not in its fields. */
  says?: string | null;
  /** Whether there is something to fill in. */
  isForm?: boolean;
  /** Another button. */
  more?: ReactNode;
  /** Its fields, of which the first is told what is wrong with it. */
  children: (wrong: string | null) => ReactNode;
}

/** One of them: its fields, the button that has it written, and how that went. */
function One({ files, state, told, isMaking, of, says, isForm = true, more, children }: OneGiven) {
  const { t } = useTranslation();
  const id = useId();
  const { doing, drafts } = state;
  const isHeldUp = doing !== null || isMaking;
  const last = state.last?.of === of ? state.last : null;
  const isMore = isTyped(of, told, drafts);
  // It was pressed with nothing in its fields.
  const [isTried, setTried] = useState(false);
  const isMissing = isEmpty(of, told, drafts);
  const write = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isHeldUp) return;
    setTried(isMissing);
    if (isMissing) event.currentTarget.querySelector<HTMLElement>("input, textarea")?.focus();
    else void files.write(of);
  };
  return (
    <section aria-labelledby={id} className="saying">
      <h3 id={id}>{t(`send.data.${of}.title`)}</h3>
      <p>{t(`send.data.${of}.says`)}</p>
      {says !== undefined && (
        <p>
          {says ? t("send.data.now") : t("send.data.now_nothing")}{" "}
          {says && <PersonText>{says}</PersonText>}
        </p>
      )}
      <form onSubmit={write}>
        {children(isTried && isMissing ? t("wrong.missing") : null)}
        {isForm && isMore && <p className="note">{t("send.data.typed")}</p>}
        {isForm && (
          <div className="buttons">
            <Button className="main-button" type="submit" aria-disabled={isHeldUp}>
              {t(`send.data.${of}.write`)}
            </Button>
            {more}
          </div>
        )}
      </form>
      <p role="status" className="status">
        {last?.kind === "written" && t("send.data.written")}
      </p>
      {last?.kind === "not" && <Not title={t("send.data.not")} done={last} />}
      {last?.kind === "no-answer" && (
        <Not title={t(state.failed ? "send.data.not_known" : "send.data.no_answer")} done={last} />
      )}
      {last?.kind === "unread" && (
        <p role="alert" className="wrong">
          {t("send.data.unread")}
        </p>
      )}
    </section>
  );
}
