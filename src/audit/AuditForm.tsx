// What the audit's page asks before a paper is read: whose it is, where it is, and what is to be looked
// for. Of one that a journal sent and that is kept nowhere yet, it asks where, and reads nothing.

import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { type Choices, FieldInput, OnOff } from "../commands/FieldInput.tsx";
import type { Field } from "../commands/form.ts";
import type { Command } from "../engine/capabilities.ts";
import { EngineText } from "../quoted.tsx";
import type { Choose } from "../shell/choose.ts";
import { type Asked, type Audit, asked, KNOWN, parted, type Said, type Wanted } from "./audit.ts";
import { isRevised } from "./held.ts";
import { AskOfCloud, WhereToKeep } from "./KeepIt.tsx";
import { keeping } from "./keeping.ts";
import { askedAgain, partedAgain } from "./revision.ts";
import { KindOfStudy, WhichVersion, WhosePaper } from "./TheirPaper.tsx";

interface Given {
  /** The engine's `audit`. */
  command: Command;
  comparing: Command | undefined;
  /** Its `compare`, where two versions are what this form is for. */
  revised: Command | undefined;
  audit: Audit;
  said: Said;
  choose: Choose;
  /** Asks for a yes to what sends something. */
  ask: (audit: Asked) => void;
}

/** What exists already is chosen, and never named anew. */
const THERE: Choices = ["file", "folder"];

export function AuditForm({ command, comparing, revised, audit, said, choose, ask }: Given) {
  const { t } = useTranslation();
  const { desk, theirs } = audit;
  const { held, whose, cites } = said;
  const isTheirs = whose === "theirs";
  /** Whether this keeps a paper, which can be read once that is done. */
  const keeps = isTheirs && held === null;
  const tool = revised ?? command;
  const { entries } = desk.of(tool);
  const place = keeping(desk.of(command).entries, theirs.state.place, t);
  const { wrong, audit: wanted }: Wanted = keeps
    ? { wrong: place.wrong, audit: null }
    : revised && held
      ? askedAgain(revised, desk, held)
      : asked(command, desk, said);
  const { first, others } = revised ? partedAgain(revised) : parted(command, said);
  const shown = keeps ? first.filter((one) => one.name === "paper") : first;
  const [tries, setTries] = useState(0);
  const [more, setMore] = useState(false);
  /** The folder in a place that OneDrive copies, while the person is asked about it. */
  const [cloud, setCloud] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const count = Object.keys(wrong).length;
  const isBusy = audit.isReading || theirs.state.doing !== null;
  const waits = audit.isReading && audit.run(tool)?.kind !== "running";
  useEffect(() => {
    if (tries === 0) return;
    const one = form.current?.querySelector("[data-invalid] :is(input, textarea, button)");
    if (one instanceof HTMLElement) one.focus();
  }, [tries]);

  const keep = async (folder: string) => {
    if (await theirs.isCopied(folder)) setCloud(folder);
    else await audit.keep(command, folder);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (isBusy) return;
    if (keeps && place.folder !== null) void keep(place.folder);
    else if (wanted === null) {
      if (others.some((field) => field.name in wrong)) setMore(true);
      setTries(tries + 1);
    } else if (wanted.sends) ask(wanted);
    else void audit.start(tool, wanted);
  };
  const input = (field: Field, own?: { name: string; help: ReactNode; choices?: Choices }) => (
    <FieldInput
      key={field.name}
      field={field}
      entry={entries[field.name] ?? ""}
      fill={(entry) => desk.fill(tool, field.name, entry)}
      choose={choose}
      wrong={tries > 0 ? (wrong[field.name] ?? null) : null}
      {...(own && { own })}
    />
  );
  const asks = (field: Field) => {
    if (field.name === KNOWN.kind) {
      const fill = (kind: string) => desk.fill(command, field.name, kind);
      return <KindOfStudy key={field.name} kind={String(entries[field.name] ?? "")} fill={fill} />;
    }
    if (field.name === "cited") {
      return (
        <OnOff
          key={field.name}
          label={t("audit.cited")}
          help={t("audit.cited_help")}
          on={cites}
          turn={(on) => theirs.fill({ cites: on })}
          wrong={null}
        />
      );
    }
    const name = field.name as "paper" | "against" | "lookup";
    const lookup = (
      <>
        {t(isTheirs ? "audit.lookup_theirs" : "audit.lookup_help")}{" "}
        <EngineText>{field.argument.description ?? ""}</EngineText>
      </>
    );
    const says = keeps ? t("audit.keep.paper_help") : t(`audit.${name as "paper"}_help`);
    const help = name === "lookup" ? lookup : says;
    // The engine copies files, and no folder.
    const choices: Choices = keeps ? ["file"] : THERE;
    return input(field, { name: t(`audit.${name}`), help, choices });
  };
  return (
    <form ref={form} onSubmit={submit} onBlur={() => audit.settle(command)} noValidate>
      {!held && (
        <WhosePaper
          whose={whose}
          say={(one) => {
            // What is wrong in one form is not in the other.
            if (isTheirs || one === "theirs") setTries(0);
            audit.say(command, one);
          }}
          unsaid={tries > 0 && whose === null}
        />
      )}
      {held && comparing && isRevised(held) && (
        <WhichVersion
          alone={theirs.state.alone}
          say={(alone) => {
            setTries(0);
            theirs.fill({ alone });
          }}
        />
      )}
      {isTheirs && <p className="note">{t(staysOf(keeps, revised !== undefined))}</p>}
      {shown.map(asks)}
      {keeps && (
        <WhereToKeep
          theirs={theirs}
          name={place.name}
          wrong={tries > 0 ? wrong : {}}
          choose={choose}
        />
      )}
      {!keeps && others.length > 0 && (
        <details open={more} onToggle={({ currentTarget }) => setMore(currentTarget.open)}>
          <summary>{t("audit.more")}</summary>
          <p>{t(revised ? "audit.again.more_help" : "audit.more_help")}</p>
          {others.map((field) => input(field))}
        </details>
      )}
      {tries > 0 && count > 0 && (
        <p role="alert" className="wrong">
          {t("form.wrong", { count })}
        </p>
      )}
      {waits && <p className="note">{t("audit.waits")}</p>}
      {theirs.isWithModel && <p className="note">{t("audit.model.form_waits")}</p>}
      <Button className="main-button" type="submit" aria-disabled={isBusy}>
        {t(keeps ? "audit.keep.run" : revised ? "audit.again.run" : "audit.run")}
      </Button>
      <AskOfCloud
        folder={cloud}
        answer={(yes) => {
          setCloud(null);
          if (yes && cloud !== null) void audit.keep(command, cloud);
        }}
      />
    </form>
  );
}

/** The line that says where the paper stays. */
function staysOf(keeps: boolean, compares: boolean) {
  if (keeps) return "audit.keep.stays";
  return compares ? "audit.again.stays" : "audit.stays";
}
