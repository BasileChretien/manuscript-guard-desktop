// What a build that has ended leaves: why the paper is not to be sent or was not made, what can be
// built instead, what was built, and the copies of what the person had changed.

import { type ReactNode, useState } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { Box } from "../box.tsx";
import type { Run } from "../commands/desk.ts";
import type { Entries } from "../commands/form.ts";
import { calledIn } from "../commands/paths.ts";
import type { Command } from "../engine/capabilities.ts";
import { placed } from "../findings/findings.ts";
import { EngineText, OutsideText } from "../quoted.tsx";
import { saidOf } from "../shell/audit-files.ts";
import { type Documents, insteadOf, isUnfinished, toldOf, type Wanted, wentHow } from "./build.ts";
import type { Copied, Made } from "./told.ts";

/** The engine's command that brings the edits of a Word file into the project, and what it takes. */
export const IMPORT = { name: "import", document: "document", force: "force" } as const;

interface Given {
  run: Run;
  documents: Documents;
  /** Builds it in another way. */
  build: (wanted: Wanted) => void;
  /** The engine's `import`, where it has one. */
  importing: Command | null;
  /** Opens a tool with this filled in. */
  open: (command: Command, filled: Entries) => void;
  /** What stands above the reasons where the paper was made, if they are not why it is not to be sent. */
  why?: string;
}

export function After({ run, documents, build, importing, open, why }: Given) {
  const { t } = useTranslation();
  if (isUnfinished(run)) return <p>{t("build.unfinished")}</p>;
  const told = toldOf(run);
  if (!told) return null;
  const { against, before, plain, built, copied } = told;
  const isMade = wentHow(run) !== "not";
  return (
    <>
      <Said title={isMade ? (why ?? t("build.why_held")) : t("build.why_not")} all={against} />
      {insteadOf(run).map(({ how, says, wanted }) => (
        <div key={how}>
          <p>
            <EngineText>{says}</EngineText>
          </p>
          <p>{t(`build.instead.${how}_help`)}</p>
          <Button className="quiet-button" onPress={() => build(wanted)}>
            {t(`build.instead.${how}`)}
          </Button>
        </div>
      ))}
      {isMade && <Said title={t("build.before")} all={before} />}
      {isMade && plain !== null && (
        <p>
          {t("build.plain")} <EngineText>{plain}</EngineText>
        </p>
      )}
      {built.length > 0 && (
        <Files title={t("build.documents")} files={built} documents={documents}>
          {(one) => <What made={one} folder={run.folder} />}
        </Files>
      )}
      <Copies
        copied={copied}
        documents={documents}
        more={(one) => <BringIn copied={one} importing={importing} open={open} />}
      />
    </>
  );
}

/** The copies of the Word files that somebody had changed. */
export function Copies({
  copied,
  documents,
  more,
}: Pick<FilesGiven<Copied>, "documents" | "more"> & { copied: readonly Copied[] }) {
  const { t } = useTranslation();
  if (copied.length === 0) return null;
  return (
    <Files
      title={t("build.copies")}
      says={t("build.copies_say")}
      files={copied.map((one) => ({ ...one, format: "docx" }))}
      documents={documents}
      more={more}
    >
      {({ says }) => <EngineText>{says}</EngineText>}
    </Files>
  );
}

/** Leads to the tool that brings the edits of a copy into the project, where the engine can. */
export function BringIn({
  copied: { path, importable, force },
  importing,
  open,
}: Pick<Given, "importing" | "open"> & { copied: Copied }) {
  const { t } = useTranslation();
  if (!importing || !importable) return null;
  const filled = { [IMPORT.document]: path, [IMPORT.force]: force };
  return (
    <Button className="quiet-button" onPress={() => open(importing, filled)}>
      {t("findings.tool", { command: importing.name })}
    </Button>
  );
}

/** What the engine says, one below the other. */
export function Said({ title, all }: { title: string; all: readonly string[] }) {
  if (all.length === 0) return null;
  return (
    <>
      <h2>{title}</h2>
      <ul aria-label={title}>
        {all.map((one) => (
          <li key={one}>
            <EngineText>{one}</EngineText>
          </li>
        ))}
      </ul>
    </>
  );
}

function What({ made: { path, kind, checked }, folder }: { made: Made; folder: string }) {
  const { t } = useTranslation();
  return (
    <>
      {kind && t(`build.kinds.${kind}`)} <EngineText>{placed(path, folder)}</EngineText>{" "}
      {!checked && t("build.unchecked")}
    </>
  );
}

/** What the shell opens, and what it shows in its folder (src-tauri/src/documents.rs). */
const OPENED: readonly string[] = ["docx", "pdf"];
const SHOWN: readonly string[] = [...OPENED, "html"];

/** What a file is called on its buttons: with its folder where two of them have one name, as the paper
 * and its copy with the changes marked do. */
function nameAmong(path: string, all: readonly { path: string }[]): string {
  const name = calledIn(path);
  const isAlone = all.filter((one) => calledIn(one.path) === name).length === 1;
  return isAlone ? name : path.split(/[\\/]/).slice(-2).join("\\");
}

interface FilesGiven<File> {
  title: string;
  says?: string;
  files: readonly File[];
  documents: Documents;
  /** What is said of one. */
  children: (one: File) => ReactNode;
  /** Another button for one. */
  more?: ((one: File) => ReactNode) | undefined;
}

export function Files<File extends { path: string; format: string }>({
  title,
  says,
  files,
  documents,
  children,
  more,
}: FilesGiven<File>) {
  const { t } = useTranslation();
  const { refused, press } = usePressed();
  return (
    <>
      <h2>{title}</h2>
      {says && <p>{says}</p>}
      <ul className="built" aria-label={title}>
        {files.map((one) => {
          const { path, format } = one;
          const name = nameAmong(path, files);
          return (
            <li key={path}>
              <p className="built-what">{children(one)}</p>
              <div className="buttons">
                {OPENED.includes(format) && (
                  <Button className="main-button" onPress={() => void press(documents.open, path)}>
                    {t("build.open", { name })}
                  </Button>
                )}
                {SHOWN.includes(format) && (
                  <Button className="quiet-button" onPress={() => void press(documents.show, path)}>
                    {t("build.show", { name })}
                  </Button>
                )}
                {more?.(one)}
              </div>
            </li>
          );
        })}
      </ul>
      <NotOpened refused={refused} />
    </>
  );
}

/** What Windows said of a file it could not open or show, the last time one was pressed. */
export function usePressed() {
  const [refused, setRefused] = useState<string | null>(null);
  const press = async (what: (path: string) => Promise<void>, path: string): Promise<void> => {
    setRefused(null);
    try {
      await what(path);
    } catch (error) {
      setRefused(saidOf(error));
    }
  };
  return { refused, press };
}

export function NotOpened({ refused }: { refused: string | null }) {
  const { t } = useTranslation();
  return (
    <>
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
