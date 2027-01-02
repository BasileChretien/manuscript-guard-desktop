// "Co-authors", a page of the project that is open: a page for each of them to read and answer, what they
// sent back, where each stands, and the comments they made.

import { useEffect, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import type { Documents } from "../build/build.ts";
import { Card } from "../card.tsx";
import { Doing } from "../commands/InUse.tsx";
import type { Command } from "../engine/capabilities.ts";
import { Not } from "../panel/NotRun.tsx";
import { EngineText, PersonText } from "../quoted.tsx";
import type { Choose } from "../shell/choose.ts";
import { CameBack } from "./CameBack.tsx";
import { Comments } from "./Comments.tsx";
import type { CoAuthors, Followed } from "./co-authors.ts";
import type { InText } from "./FromWord.tsx";
import { MakePages } from "./MakePages.tsx";
import { Stands } from "./Stands.tsx";
import { showsWord } from "./word-file.ts";

interface Given extends InText {
  coAuthors: CoAuthors;
  /** The project's own folder. */
  root: string;
  project: Followed;
  documents: Documents;
  choose: Choose;
  /** The engine's `import`, which takes a Word file, where it has one. */
  importing: Command | null;
  /** Opens a tool with this filled in. */
  open: (command: Command, filled: Record<string, string>) => void;
  /** Leads to the project. */
  back: () => void;
}

export function CoAuthorsScreen({ coAuthors, root, project, back, ...given }: Given) {
  const { t } = useTranslation();
  const people = coAuthors.of(root);
  const state = useSyncExternalStore(people.subscribe, () => people.state);
  const canShow = showsWord(given.importing);
  useEffect(() => {
    coAuthors.here = people;
    const leave = people.enter(project, { showsWord: canShow });
    return () => {
      coAuthors.here = null;
      leave();
    };
  }, [coAuthors, people, project, canShow]);
  const { standing, failed, doing, waitsFor } = state;
  const refused = standing?.refused ?? null;
  return (
    <Card title={t("co_authors.title")} focused>
      <p>{t("co_authors.says")}</p>
      <p>
        <PersonText>{root}</PersonText>
      </p>
      <div className="buttons">
        <Button
          className="quiet-button"
          aria-disabled={doing !== null}
          onPress={() => void people.look()}
        >
          {t("co_authors.again")}
        </Button>
        <Button className="quiet-button" onPress={back}>
          {t("co_authors.back")}
        </Button>
      </div>
      <p role="status" className="status">
        {doing && (
          <Doing
            says={t(`co_authors.doing.${doing}`)}
            waitsFor={waitsFor}
            isAnswered={doing === "answered"}
          />
        )}
      </p>
      {failed && <Not title={t("co_authors.failed")} done={failed} />}
      {failed && standing && <p className="note">{t("project.old")}</p>}
      {refused && (
        <p className="note">
          {t("co_authors.nothing_to_ask")} <EngineText>{refused.says}</EngineText>
        </p>
      )}
      {standing && !refused && (
        <MakePages people={people} state={state} standing={standing} documents={given.documents} />
      )}
      <CameBack people={people} state={state} {...given} />
      {standing && !refused && <Stands standing={standing} approvals={state.approvals} />}
      <Comments
        reviews={people.reviews}
        folder={root}
        isRecording={doing === "recording" || doing === "putting-in" || doing === "answered"}
      />
    </Card>
  );
}
