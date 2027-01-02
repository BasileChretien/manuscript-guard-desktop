// The rules of the journal, a page of "Send it": each with the words of the journal's page it was read from
// and who confirmed it. A person confirms one, gives it as the page has it, or says that the pages have
// none. Each is a press of its own, and there is none for all at once.

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { Card } from "../card.tsx";
import { TextInput } from "../commands/FieldInput.tsx";
import type { Command } from "../engine/capabilities.ts";
import { Not } from "../panel/NotRun.tsx";
import type { Followed } from "../project/of-paper.ts";
import { PersonText } from "../quoted.tsx";
import { About } from "./About.tsx";
import { ByHand, Others } from "./Apart.tsx";
import type { Act, Of, RulesOf } from "./journal.ts";
import { Silent } from "./Silent.tsx";
import { JournalName, Now, Stands } from "./Stands.tsx";
import { Stated } from "./Stated.tsx";

interface Given {
  rules: RulesOf;
  project: Followed;
  /** The engine's own tools for a journal: the one that begins its rules is offered where there are none. */
  tool: Command | null;
  open: (command: Command) => void;
  /** Leads to "Send it". */
  back: () => void;
}

export function JournalScreen({ rules, project, tool, open, back }: Given) {
  const { t } = useTranslation();
  const state = useSyncExternalStore(rules.subscribe, () => rules.state);
  const page = useRef<HTMLDivElement>(null);
  const [isNameless, setNameless] = useState(false);
  useEffect(() => rules.enter(project), [rules, project]);
  const { told, failed, doing, isOld, last } = state;
  useEffect(() => {
    if (last) toRow(page.current, last.of);
  }, [last]);
  const say = (of: Of, act: Act, isFilledIn: boolean) => {
    // The engine writes no name beside what it asks about again.
    const isMissing = act !== "open" && state.who.trim() === "";
    setNameless(isMissing);
    if (!isMissing) return void rules.say(of, act, isFilledIn);
    page.current?.querySelector<HTMLElement>(".who-confirms input")?.focus();
  };
  const acting = { rules, state, say };
  const isListed = told !== null && told.profile !== null && told.profile.whyUnread === null;
  return (
    <Card title={t("journal.title")} focused>
      <p>{t("journal.says")}</p>
      <p>{t("journal.sends")}</p>
      <p>
        <PersonText>{rules.root}</PersonText>
      </p>
      <div className="buttons">
        <Button
          className="quiet-button"
          aria-disabled={doing !== null}
          onPress={() => void rules.look()}
        >
          {t("journal.again")}
        </Button>
        <Button className="quiet-button" onPress={back}>
          {t("journal.back")}
        </Button>
      </div>
      <JournalName told={told} />
      <Stands state={state} />
      <p role="status" className="status">
        {state.on === null && <Now state={state} />}
      </p>
      {failed && <Not title={t("journal.failed")} done={failed} />}
      {told && (isOld || failed) && (
        <p className="note">{t(isOld ? "journal.old" : "project.old")}</p>
      )}
      {told && !told.profile && tool && (
        <div className="buttons">
          <Button className="main-button" onPress={() => open(tool)}>
            {t("journal.tool", { command: tool.name })}
          </Button>
        </div>
      )}
      {isListed && (
        <div ref={page}>
          <About told={told} />
          <div className="who-confirms">
            <TextInput
              label={t("journal.who.label")}
              help={t("journal.who.help")}
              value={state.who}
              change={rules.named}
              wrong={isNameless && state.who.trim() === "" ? t("journal.who.missing") : null}
            />
          </div>
          <Stated {...acting} told={told} />
          <Silent {...acting} told={told} />
          <ByHand told={told} />
          <Others told={told} />
        </div>
      )}
    </Card>
  );
}

/** Leads to what the last word was of, where that word moved it and the button that was pressed is gone. */
function toRow(page: HTMLElement | null, of: Of): void {
  const row = page?.querySelector<HTMLElement>(`[data-of="${of}"]`);
  if (!row || row.contains(document.activeElement)) return;
  // Somebody who went on to something else is left there.
  if (document.activeElement && document.activeElement !== document.body) return;
  const fold = row.closest("details");
  if (fold) fold.open = true;
  (row.querySelector<HTMLElement>("h3") ?? fold?.querySelector("summary"))?.focus();
}
