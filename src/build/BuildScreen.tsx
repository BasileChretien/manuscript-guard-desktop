// The paper of a project, built: how its citations are to be, how it goes, and what was built.

import { type FormEvent, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { Box } from "../box.tsx";
import { Card } from "../card.tsx";
import type { Run } from "../commands/desk.ts";
import { OnOff } from "../commands/FieldInput.tsx";
import { calledIn, samePath } from "../commands/paths.ts";
import { RunView } from "../commands/RunView.tsx";
import type { Capabilities, Command } from "../engine/capabilities.ts";
import { Question } from "../question.tsx";
import { OutsideText, PersonText } from "../quoted.tsx";
import { saidOf } from "../shell/audit-files.ts";
import {
  type Builds,
  builtIn,
  canBeDraft,
  type Documents,
  isLive,
  type Wanted,
  wentHow,
} from "./build.ts";

interface Given {
  /** The engine's `build`. */
  command: Command;
  capabilities: Capabilities;
  builds: Builds;
  /** The project's own folder. */
  root: string;
  /** Leads to the project. */
  back: () => void;
  /** Opens a tool. */
  open: (command: Command) => void;
}

export function BuildScreen({ command, capabilities, builds, root, back, open }: Given) {
  const { t } = useTranslation();
  const { desk, documents } = builds;
  useSyncExternalStore(desk.subscribe, () => desk.state);
  const last = desk.of(command).run;
  const run = last && samePath(last.folder, root) ? last : null;
  const [live, setLive] = useState(false);
  /** What the question is about. */
  const [asking, setAsking] = useState<Wanted | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const begin = (wanted: Wanted) => {
    if (last?.kind === "running") return;
    if (wanted.live) setAsking(wanted);
    else void builds.start(command, root, wanted);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    begin({ live, unchecked: false });
  };
  /** A draft of what was refused, made as that was: the switch may stand otherwise by now. */
  const draft = (refused: Run) => {
    // The button that was pressed goes when the build starts. This one stays.
    button.current?.focus();
    begin({ live: isLive(refused), unchecked: true });
  };
  const went = run && wentHow(run);
  return (
    <Card title={t("build.title")} focused>
      <p>{t("build.says")}</p>
      <p>
        <PersonText>{root}</PersonText>
      </p>
      <p>{t("build.replaces")}</p>
      <form onSubmit={submit}>
        <OnOff
          label={t("build.live")}
          help={t("build.live_help")}
          on={live}
          turn={setLive}
          wrong={null}
        />
        <div className="buttons">
          <Button
            ref={button}
            className="main-button"
            type="submit"
            aria-disabled={last?.kind === "running"}
          >
            {t("build.run")}
          </Button>
          <Button className="quiet-button" onPress={back}>
            {t("build.back")}
          </Button>
        </div>
      </form>
      <RunView
        command={command}
        run={run}
        stop={() => desk.stop(command)}
        capabilities={capabilities}
        open={open}
        own={{
          step: () => null,
          ended: went && t(`build.went.${went}`),
          after: run && <After run={run} documents={documents} draft={() => draft(run)} />,
        }}
      />
      <Question
        title={t("build.ask")}
        open={asking !== null}
        answer={(yes) => {
          setAsking(null);
          if (yes && asking) void builds.start(command, root, asking);
        }}
        yes={t("build.yes")}
        no={t("ask.no")}
      >
        <p>{t("build.ask_says")}</p>
      </Question>
    </Card>
  );
}

/** What can be done once a build has ended. */
function After({ run, documents, draft }: { run: Run; documents: Documents; draft: () => void }) {
  const { t } = useTranslation();
  if (canBeDraft(run)) {
    return (
      <>
        <p>{t("build.draft_help")}</p>
        <Button className="quiet-button" onPress={draft}>
          {t("build.draft")}
        </Button>
      </>
    );
  }
  const built = builtIn(run);
  if (built.length === 0) return null;
  // The engine looks at a document once it has written it, and may say that it is not to be sent.
  if (wentHow(run) === null) return <p>{t("build.unfinished")}</p>;
  return <Built paths={built} documents={documents} />;
}

function Built({ paths, documents }: { paths: readonly string[]; documents: Documents }) {
  const { t } = useTranslation();
  const [refused, setRefused] = useState<string | null>(null);
  const press = async (what: (path: string) => Promise<void>, path: string) => {
    setRefused(null);
    try {
      await what(path);
    } catch (error) {
      setRefused(saidOf(error));
    }
  };
  return (
    <>
      <ul className="built" aria-label={t("build.documents")}>
        {paths.map((path) => {
          const name = calledIn(path);
          return (
            <li key={path} className="buttons">
              <Button className="main-button" onPress={() => void press(documents.open, path)}>
                {t("build.open", { name })}
              </Button>
              <Button className="quiet-button" onPress={() => void press(documents.show, path)}>
                {t("build.show", { name })}
              </Button>
            </li>
          );
        })}
      </ul>
      <p>{t("build.replaced")}</p>
      <p role="status" className="status">
        {refused !== null && t("build.not_opened")}
      </p>
      {refused !== null && (
        <Box label={t("build.not_opened")}>
          <OutsideText>{refused}</OutsideText>
        </Box>
      )}
    </>
  );
}
