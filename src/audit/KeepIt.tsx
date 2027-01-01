// Where a paper that a journal sent is kept: a folder of its own, which the engine marks, in a place the
// person says. And those that are kept already.

import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { PathInput, TextInput, useWhy } from "../commands/FieldInput.tsx";
import type { Filled } from "../commands/form.ts";
import { Doing } from "../commands/InUse.tsx";
import type { Command } from "../engine/capabilities.ts";
import { Not } from "../panel/NotRun.tsx";
import { Recently } from "../project/Recently.tsx";
import { Question } from "../question.tsx";
import { PersonText } from "../quoted.tsx";
import type { Choose } from "../shell/choose.ts";
import type { Audit } from "./audit.ts";
import type { TheirFolder } from "./their-folder.ts";

export function WhereToKeep({
  theirs,
  name,
  wrong,
  choose,
}: {
  theirs: TheirFolder;
  /** What the folder would be called. */
  name: string;
  wrong: Filled["wrong"];
  choose: Choose;
}) {
  const { t } = useTranslation();
  const { place, doing, waitsFor, failed } = theirs.state;
  const at = t("audit.keep.place");
  const noPlace = useWhy(wrong.place ?? null);
  const noName = useWhy(wrong.name ?? null);
  return (
    <>
      <PathInput
        label={at}
        name={at}
        help={t("audit.keep.place_help")}
        value={place.place}
        change={(now) => theirs.fillPlace({ place: now })}
        wrong={noPlace}
        choices={["folder"]}
        choose={choose}
      />
      <TextInput
        label={t("audit.keep.name")}
        help={t("audit.keep.name_help")}
        value={name}
        change={(now) => theirs.fillPlace({ name: now })}
        wrong={noName}
      />
      <p role="status" className="status">
        {doing === "keeping" && <Doing says={t("audit.keep.doing")} waitsFor={waitsFor} />}
      </p>
      {failed?.what === "keeping" && <Not title={t("audit.keep.failed")} done={failed} />}
    </>
  );
}

/** Asks before a paper is put where OneDrive copies it to the internet. */
export function AskOfCloud({
  folder,
  answer,
}: {
  /** The folder that would be made there, or `null` where nothing is asked. */
  folder: string | null;
  answer: (yes: boolean) => void;
}) {
  const { t } = useTranslation();
  return (
    <Question
      title={t("audit.keep.cloud.ask")}
      open={folder !== null}
      answer={answer}
      yes={t("audit.keep.cloud.yes")}
      no={t("audit.keep.cloud.no")}
    >
      <p>{t("audit.keep.cloud.says")}</p>
      <p>
        <PersonText>{folder}</PersonText>
      </p>
    </Question>
  );
}

/** The papers that are kept already, to go on with one. */
export function KeptBefore({
  command,
  audit,
  choose,
}: {
  command: Command;
  audit: Audit;
  choose: Choose;
}) {
  const { t } = useTranslation();
  const { doing } = audit.theirs.state;
  const open = (folder: string) => void audit.open(command, folder);
  const pick = async () => {
    const folder = await choose.folder().catch(() => null);
    if (folder !== null) open(folder);
  };
  return (
    <section className="kept-before">
      <Recently recent={audit.theirs.recent} open={open} whose="theirs" />
      <Button
        className="quiet-button"
        aria-disabled={doing !== null}
        onPress={() => void (doing === null && pick())}
      >
        {t("audit.keep.open")}
      </Button>
    </section>
  );
}
