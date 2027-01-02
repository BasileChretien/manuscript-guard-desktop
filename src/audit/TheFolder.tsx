// The folder of a paper that a journal sent, once it is open: what it holds, what making it left to the
// person, what can be added, and that the review is sent.

import { useEffect, useId, useRef } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { Box } from "../box.tsx";
import { PathInput } from "../commands/FieldInput.tsx";
import { Doing } from "../commands/InUse.tsx";
import { shown, shownIn } from "../commands/paths.ts";
import type { Command } from "../engine/capabilities.ts";
import { Not } from "../panel/NotRun.tsx";
import { EngineText, PersonText } from "../quoted.tsx";
import type { Choose } from "../shell/choose.ts";
import type { Audit } from "./audit.ts";
import type { Held, Version } from "./held.ts";
import type { Adding } from "./their-folder.ts";

interface Given {
  /** The engine's `audit`. */
  command: Command;
  audit: Audit;
  held: Held;
  choose: Choose;
}

export function TheFolder({ command, audit, held, choose }: Given) {
  const { t, i18n } = useTranslation();
  const title = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const { copied, doing, waitsFor } = audit.theirs.state;
  const { folder, since, versions, unread, gone } = held;
  const isBusy = doing !== null || audit.isReading;
  const from = (file: string) => shownIn(folder, file);
  // The button that opened it, or had it made, has gone, and the focus with it where it was there.
  useEffect(() => {
    if (document.activeElement === document.body) heading.current?.focus();
  }, []);
  return (
    <section className="held" aria-labelledby={title}>
      <h2 id={title} ref={heading} tabIndex={-1}>
        {t("audit.held.title")}
      </h2>
      <p>
        <PersonText>{shown(folder)}</PersonText>
      </p>
      <p>
        {since !== null && t("audit.held.since", { day: inWords(since, i18n.language) })}{" "}
        {t("audit.held.no_model")}
      </p>
      {unread !== null && (
        <p className="wrong">
          {t("audit.held.unread")} <EngineText>{unread}</EngineText>
        </p>
      )}
      {versions !== null && (
        <ol className="versions" aria-label={t("audit.held.versions")}>
          {versions.map((one) => (
            <OneVersion key={one.files.join()} folder={folder} version={one} />
          ))}
        </ol>
      )}
      <Files says={t("audit.held.gone")} files={gone.map(from)} />
      <Files says={t("audit.held.readings")} files={held.readings.map(from)} />
      <Files says={t("audit.held.other")} files={held.other.map(from)} />
      <Files says={t("audit.held.copied")} files={copied.map(shown)} />
      <Left held={held} />
      <Add audit={audit} choose={choose} />
      <div className="buttons">
        <Button
          className="quiet-button"
          aria-disabled={isBusy}
          onPress={() => void (isBusy || audit.askToDelete())}
        >
          {t("audit.held.sent")}
        </Button>
        <Button
          className="quiet-button"
          aria-disabled={doing !== null}
          onPress={() => audit.leave(command)}
        >
          {t("audit.held.leave")}
        </Button>
      </div>
      <p role="status" className="status">
        {(doing === "listing" || doing === "deleting") && (
          <Doing says={t(`audit.delete.${doing}`)} waitsFor={waitsFor} />
        )}
      </p>
    </section>
  );
}

/** A day of the engine's, 2026-12-31, as the person's language writes it. */
export function inWords(day: string, language: string): string {
  const date = new Date(`${day}T00:00:00`);
  if (Number.isNaN(date.getTime())) return day;
  return new Intl.DateTimeFormat(language, { dateStyle: "long" }).format(date);
}

function OneVersion({
  folder,
  version: { files, letter, comments },
}: {
  folder: string;
  version: Version;
}) {
  const { t } = useTranslation();
  const from = (file: string) => <PersonText>{shownIn(folder, file)}</PersonText>;
  return (
    <li>
      {files.map((one, at) => (
        <span key={one}>
          {at > 0 && ", "}
          {from(one)}
        </span>
      ))}
      {letter !== undefined && (
        <p className="came-with">
          {t("audit.held.letter")} {from(letter)}
        </p>
      )}
      {comments !== undefined && (
        <p className="came-with">
          {t("audit.held.comments")} {from(comments)}
        </p>
      )}
    </li>
  );
}

function Files({ says, files }: { says: string; files: readonly string[] }) {
  if (files.length === 0) return null;
  return (
    <>
      <p>{says}</p>
      <ul aria-label={says}>
        {files.map((one) => (
          <li key={one}>
            <PersonText>{one}</PersonText>
          </li>
        ))}
      </ul>
    </>
  );
}

/** What the engine did when it made the folder, and what it cannot do. */
function Left({ held: { started } }: { held: Held }) {
  const { t } = useTranslation();
  if (!started) return null;
  const { repository, claude_code_rules: rules } = started;
  return (
    <>
      {repository !== null && (
        <p className="wrong">
          {t("audit.held.repository")} <PersonText>{shown(repository)}</PersonText>
        </p>
      )}
      {rules.length > 0 && (
        <details>
          <summary>{t("audit.held.claude_code")}</summary>
          <p>{t("audit.held.claude_code_says")}</p>
          <Box label={t("audit.held.claude_code")}>
            <EngineText>{rules.map((one) => JSON.stringify(one)).join(",\n")}</EngineText>
          </Box>
        </details>
      )}
    </>
  );
}

const ADDED = ["version", "letter", "comments"] as const satisfies readonly (keyof Adding)[];

/** What a journal sends with the next round, and what the person wrote on the one before. */
function Add({ audit, choose }: { audit: Audit; choose: Choose }) {
  const { t } = useTranslation();
  const { theirs } = audit;
  const { adding, doing, waitsFor, failed } = theirs.state;
  const isEmpty = ADDED.every((one) => adding[one].trim() === "");
  const isBusy = doing !== null || audit.isReading;
  // Opened by what is dropped on the window too.
  return (
    <details open={isEmpty ? undefined : true}>
      <summary>{t("audit.add.title")}</summary>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!isBusy && !isEmpty) void theirs.add();
        }}
      >
        {ADDED.map((one) => (
          <PathInput
            key={one}
            label={t(`audit.add.${one}`)}
            name={t(`audit.add.${one}`)}
            help={t(`audit.add.${one}_help`)}
            value={adding[one]}
            change={(now) => theirs.fillAdding({ [one]: now })}
            wrong={null}
            choices={["file"]}
            choose={choose}
          />
        ))}
        <Button className="quiet-button" type="submit" aria-disabled={isBusy || isEmpty}>
          {t("audit.add.run")}
        </Button>
        <p role="status" className="status">
          {doing === "adding" && <Doing says={t("audit.add.doing")} waitsFor={waitsFor} />}
        </p>
        {failed?.what === "adding" && <Not title={t("audit.add.failed")} done={failed} />}
      </form>
    </details>
  );
}
