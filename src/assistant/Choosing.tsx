// Which model a conversation is with: one that reads the paper's review panel, or another.

import { useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { Add, Goes } from "../panel/ModelList.tsx";
import { knownOf } from "../panel/models.ts";
import { Not } from "../panel/NotRun.tsx";
import { PersonText } from "../quoted.tsx";
import type { Providers } from "../settings/providers.ts";
import type { Assistant } from "./assistant.ts";

export function Choosing({ assistant, providers }: { assistant: Assistant; providers: Providers }) {
  const { t } = useTranslation();
  const { models } = assistant;
  const { list, reading } = useSyncExternalStore(models.subscribe, () => models.state);
  const { talk, folder } = assistant.state;
  const paper = list.kind !== "none" && list.folder === folder ? knownOf(list) : null;
  const again = () => {
    void models.again();
    void providers.lookForOllama();
  };
  return (
    <>
      <h2 id="assistant-models">{t("assistant.choose.title")}</h2>
      <p>{t("assistant.choose.says")}</p>
      <p role="status" className="status">
        {reading !== null && t("models.reading")}
      </p>
      {list.kind === "no-paper" && <p role="alert">{t("models.no_paper")}</p>}
      {list.kind === "unread" && <Not title={t("assistant.choose.unread")} done={list} />}
      {(list.kind === "no-paper" || list.kind === "unread") && (
        <div className="buttons">
          <Button className="quiet-button" aria-disabled={models.busy} onPress={again}>
            {t("assistant.choose.again")}
          </Button>
        </div>
      )}
      {paper && (
        <div className="models">
          <p>
            {t(paper.models.length > 0 ? "assistant.choose.of_paper" : "assistant.choose.none")}
          </p>
          <ul aria-labelledby="assistant-models">
            {paper.models.map((one) => (
              <li key={one.reader}>
                <PersonText>{one.reader}</PersonText>{" "}
                <Goes model={one} by={paper.providers.find(({ name }) => name === one.provider)} />{" "}
                <Button
                  className="quiet-button"
                  aria-label={t("assistant.choose.use_for", { model: one.reader })}
                  onPress={() => void assistant.choose(one.reader)}
                >
                  {t("assistant.choose.use")}
                </Button>
              </li>
            ))}
          </ul>
          <Add
            paper={paper}
            providers={providers}
            again={again}
            held={false}
            add={async (model) => {
              await assistant.choose(model);
              return true;
            }}
            refused={null}
            own={{
              title: t("assistant.choose.another"),
              does: t("assistant.choose.another_use"),
              ollama: t("assistant.choose.of_ollama"),
            }}
          />
        </div>
      )}
      {talk && !talk.over && (
        <div className="buttons">
          <Button className="quiet-button" onPress={assistant.back}>
            {t("assistant.question.back")}
          </Button>
        </div>
      )}
    </>
  );
}
