// Which model reads the journal's pages: one that reads the paper's review panel, or another. It is chosen
// for this run, and nothing of it is written.

import { useEffect, useRef, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { Add, Goes } from "../panel/ModelList.tsx";
import { knownOf } from "../panel/models.ts";
import { Not } from "../panel/NotRun.tsx";
import { PersonText } from "../quoted.tsx";
import type { Providers } from "../settings/providers.ts";
import type { Asking } from "./asking.ts";

interface Given {
  /** Whether the person has just asked for it, by a button that is gone since. */
  isAskedFor: boolean;
  asking: Asking;
  root: string;
  providers: Providers;
}

export function ChooseModel({ isAskedFor, asking, root, providers }: Given) {
  const { t } = useTranslation();
  const { models } = asking;
  const { list, reading } = useSyncExternalStore(models.subscribe, () => models.state);
  useEffect(() => {
    // What the paper lists, and where each runs, can be otherwise than the last time.
    if (!asking.isBusy) void models.look(root);
    void providers.lookForOllama();
  }, [asking, models, providers, root]);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (isAskedFor) title.current?.focus();
  }, [isAskedFor]);
  const paper = knownOf(list);
  const again = () => {
    void models.look(root);
    void providers.lookForOllama();
  };
  return (
    <>
      <h3 id="journal-models" className="which-model" ref={title} tabIndex={-1}>
        {t("journal.ask.which")}
      </h3>
      <p role="status" className="status">
        {reading !== null && t("models.reading")}
      </p>
      {list.kind === "unread" && <Not title={t("assistant.choose.unread")} done={list} />}
      {list.kind === "unread" && (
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
          <ul aria-labelledby="journal-models">
            {paper.models.map((one) => (
              <li key={one.reader}>
                <PersonText>{one.reader}</PersonText>{" "}
                <Goes model={one} by={paper.providers.find(({ name }) => name === one.provider)} />{" "}
                <Button
                  className="quiet-button"
                  aria-label={t("assistant.choose.use_for", { model: one.reader })}
                  onPress={() => asking.choose(one.reader)}
                >
                  {t("assistant.choose.use")}
                </Button>
              </li>
            ))}
          </ul>
          <Add
            {...{ paper, providers, again }}
            held={false}
            add={async (model) => {
              asking.choose(model);
              return true;
            }}
            refused={null}
            own={{
              title: t("assistant.choose.another"),
              does: t("assistant.choose.another_use"),
              ollama: t("journal.ask.of_ollama"),
            }}
          />
        </div>
      )}
    </>
  );
}
