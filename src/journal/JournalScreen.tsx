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
import type { Providers } from "../settings/providers.ts";
import { About } from "./About.tsx";
import { ByHand, Others } from "./Apart.tsx";
import { Ask } from "./Ask.tsx";
import type { Act, Of, RulesOf } from "./journal.ts";
import { Readings } from "./Readings.tsx";
import { Silent } from "./Silent.tsx";
import { JournalName, Now, Stands } from "./Stands.tsx";
import { Proposed, Stated } from "./Stated.tsx";
import type { Proposal } from "./told.ts";

interface Given {
  rules: RulesOf;
  project: Followed;
  providers: Providers;
  /** The engine's own tools for a journal: the one that begins its rules is offered where there are none. */
  tool: Command | null;
  open: (command: Command) => void;
  /** Leads to "Send it". */
  back: () => void;
}

export function JournalScreen({ rules, project, providers, tool, open, back }: Given) {
  const { t } = useTranslation();
  const state = useSyncExternalStore(rules.subscribe, () => rules.state);
  const { asking } = rules;
  const isHeld = useHeld(rules);
  const page = useRef<HTMLDivElement>(null);
  const [isNameless, setNameless] = useState(false);
  useEffect(() => rules.enter(project), [rules, project]);
  const { told, failed, isOld, last } = state;
  useEffect(() => {
    if (last) toRow(page.current, last.of);
  }, [last]);
  /** Writes it, once the person has said who they are. */
  const inTheirName = (isNeeded: boolean, writes: () => Promise<void>) => {
    const isMissing = isNeeded && state.who.trim() === "";
    setNameless(isMissing);
    if (!isMissing) return void writes();
    page.current?.querySelector<HTMLElement>(".who-confirms input")?.focus();
  };
  const acting = {
    ...{ rules, state, isHeld },
    // The engine writes no name beside what it asks about again.
    say: (of: Of, act: Act, isFilledIn: boolean) =>
      inTheirName(act !== "open", () => rules.say(of, act, isFilledIn)),
    take: (of: Of, proposal: Proposal) => inTheirName(true, () => rules.take(of, proposal)),
  };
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
          aria-disabled={isHeld}
          onPress={() => !isHeld && void rules.look()}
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
          <Ask {...{ asking, providers, told, isHeld }} root={rules.root} />
          <Readings told={told} />
          <div className="who-confirms">
            <TextInput
              label={t("journal.who.label")}
              help={t("journal.who.help")}
              value={state.who}
              change={rules.named}
              wrong={isNameless && state.who.trim() === "" ? t("journal.who.missing") : null}
            />
          </div>
          <Proposed {...acting} told={told} />
          <Stated {...acting} told={told} />
          <Silent {...acting} told={told} />
          <ByHand {...acting} told={told} />
          <Others told={told} />
        </div>
      )}
    </Card>
  );
}

/** Draws the page again as what the engine does for it begins and ends. */
function useHeld(rules: RulesOf): boolean {
  const { asking } = rules;
  useSyncExternalStore(asking.subscribe, () => asking.state);
  useSyncExternalStore(asking.models.subscribe, () => asking.models.busy);
  return rules.isHeld;
}

/** Leads to what the last word was of, where that word moved it and the button that was pressed is gone. */
function toRow(page: HTMLElement | null, of: Of): void {
  const row = page?.querySelector<HTMLElement>(`[data-of="${of}"]`);
  if (!row || row.contains(document.activeElement)) return;
  // Somebody who went on to something else is left there.
  if (document.activeElement && document.activeElement !== document.body) return;
  const fold = row.closest("details");
  if (fold) fold.open = true;
  (row.querySelector<HTMLElement>(".rule-title") ?? fold?.querySelector("summary"))?.focus();
}
