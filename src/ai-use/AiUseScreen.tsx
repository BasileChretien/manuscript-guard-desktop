// "How AI was used", a page of the project that is open: what is on record, what only an author can say,
// and the statement for the paper that the two make.

import { useEffect, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { Card } from "../card.tsx";
import { Doing } from "../commands/InUse.tsx";
import type { Command } from "../engine/capabilities.ts";
import { Not } from "../panel/NotRun.tsx";
import type { Followed } from "../project/of-paper.ts";
import { EngineText, PersonText } from "../quoted.tsx";
import type { UseOfAi } from "./ai-use.ts";
import { Declared } from "./Declared.tsx";
import { Records } from "./Records.tsx";
import type { AiUse } from "./told.ts";

interface Given {
  /** The engine's `declare`. */
  command: Command;
  use: UseOfAi;
  project: Followed;
  /** Leads to the project. */
  back: () => void;
  /** Leads to where the text is written, to put this code in it. */
  write: (code: string) => void;
}

export function AiUseScreen({ command, use, project, back, write }: Given) {
  const { t } = useTranslation();
  const state = useSyncExternalStore(use.subscribe, () => use.state);
  useEffect(() => use.enter(project), [use, project]);
  const { told, failed, doing, waitsFor, draft, last } = state;
  return (
    <Card title={t("ai_use.title")} focused>
      <p>{t("ai_use.says")}</p>
      <p>
        <PersonText>{use.root}</PersonText>
      </p>
      <div className="buttons">
        <Button
          className="quiet-button"
          aria-disabled={doing !== null}
          onPress={() => void use.look()}
        >
          {t("ai_use.look")}
        </Button>
        <Button className="quiet-button" onPress={back}>
          {t("ai_use.back")}
        </Button>
      </div>
      <p role="status" className="status">
        {doing && (
          <Doing
            says={t(doing === "reading" ? "ai_use.doing.reading" : "ai_use.doing.declaring")}
            waitsFor={waitsFor}
            isAnswered={doing === "answered"}
          />
        )}
        {!doing &&
          last?.kind === "declared" &&
          t(draft === null ? "ai_use.written" : "ai_use.written_but")}
      </p>
      {failed && <Not title={t("ai_use.failed")} done={failed} />}
      {failed && told && <p className="note">{t("project.old")}</p>}
      {told && (
        <>
          <Records told={told} />
          <Declared command={command} use={use} state={state} told={told} />
          <Statement told={told} write={write} />
        </>
      )}
    </Card>
  );
}

function Statement({ told, write }: { told: AiUse; write: Given["write"] }) {
  const { t } = useTranslation();
  const { declaration, statement } = told;
  const { text, why, written, placed_in: files } = statement;
  return (
    <section aria-labelledby="ai-use-statement">
      <h2 id="ai-use-statement">{t("ai_use.statement.title")}</h2>
      {text !== null && (
        <>
          <blockquote>
            <EngineText>{text}</EngineText>
          </blockquote>
          <p>{t("ai_use.statement.cited")}</p>
        </>
      )}
      {/* The engine's reason names a command to type, and here the form above is what there is to do. */}
      {text === null && declaration === null && <p>{t("ai_use.statement.undeclared")}</p>}
      {text === null && declaration !== null && (
        <p>
          {t("ai_use.statement.why")} <EngineText>{why}</EngineText>
        </p>
      )}
      {files.length > 0 && (
        <>
          <p>{t(text === null ? "ai_use.statement.place" : "ai_use.statement.placed")}</p>
          <ul>
            {files.map((one) => (
              <li key={one}>
                <PersonText>{one}</PersonText>
              </li>
            ))}
          </ul>
        </>
      )}
      {files.length === 0 && text !== null && (
        <>
          <p>
            {t("ai_use.statement.unplaced")} <code data-from="engine">{written}</code>
          </p>
          <div className="buttons">
            <Button className="quiet-button" onPress={() => write(written)}>
              {t("ai_use.statement.write")}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
