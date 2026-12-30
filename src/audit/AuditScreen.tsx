// The audit of a paper written anywhere: name it, say what its numbers come from, and read what the
// engine found. The revised version of one that a journal sent is set beside the version before it.

import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { Card } from "../card.tsx";
import type { Run } from "../commands/desk.ts";
import { type Choices, FieldInput, OnOff } from "../commands/FieldInput.tsx";
import type { Field } from "../commands/form.ts";
import { RunView } from "../commands/RunView.tsx";
import type { Capabilities, Command } from "../engine/capabilities.ts";
import { Question } from "../question.tsx";
import { EngineText } from "../quoted.tsx";
import type { Choose } from "../shell/choose.ts";
import { After } from "./After.tsx";
import { type Asked, type Audit, asked, filesOf, KNOWN, parted, STEPS } from "./audit.ts";
import { Compared } from "./Compared.tsx";
import { askedAgain, COMPARE_STEPS, type COMPARED, partedAgain } from "./revision.ts";
import { KindOfStudy, ThePaper, WhichVersion, WhosePaper } from "./TheirPaper.tsx";

interface Given {
  /** The engine's `audit`. */
  command: Command;
  /** Its `compare`, where it has one. */
  comparing: Command | undefined;
  capabilities: Capabilities;
  audit: Audit;
  choose: Choose;
  /** Opens a tool that answers a finding. */
  open: (command: Command) => void;
  /** Whether the person comes from a button that is no longer there. */
  focused: boolean;
}

/** What exists already is chosen, and never named anew. */
const THERE: Choices = ["file", "folder"];
/** A comparison takes no folder. */
const FILE: Choices = ["file"];

export function AuditScreen(given: Given) {
  const { command, comparing, capabilities, audit, choose, open, focused } = given;
  const { t } = useTranslation();
  const { desk } = audit;
  useSyncExternalStore(desk.subscribe, () => desk.state);
  const said = useSyncExternalStore(audit.subscribe, () => audit.said(command));
  const isTheirs = said.whose === "theirs";
  const revised = said.again ? comparing : undefined;
  /** The one this form is for, and the other, which can be running still. */
  const tool = revised ?? command;
  const other = revised ? command : comparing;
  const waits = other !== undefined && desk.of(other).run?.kind === "running";
  const { entries, run } = desk.of(tool);
  const { wrong, audit: wanted } = revised
    ? askedAgain(revised, desk, audit.typed(command))
    : asked(command, desk, said);
  const { first, others } = revised ? partedAgain(revised) : parted(command, said.whose);
  const [tries, setTries] = useState(0);
  /** The audit the question is about. */
  const [asking, setAsking] = useState<Asked | null>(null);
  const [more, setMore] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const count = Object.keys(wrong).length;
  useEffect(() => {
    if (tries === 0) return;
    const one = form.current?.querySelector("[data-invalid] :is(input, textarea, button)");
    if (one instanceof HTMLElement) one.focus();
  }, [tries]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (audit.isReading) return;
    if (wanted === null) {
      if (others.some((field) => field.name in wrong)) setMore(true);
      setTries(tries + 1);
    } else if (wanted.sends) setAsking(wanted);
    else void audit.start(tool, wanted);
  };
  // The revised version is the paper of this page, whichever form it is named in.
  const isRevised = (field: Field) => revised !== undefined && field.name === "new";
  const input = (field: Field, own?: { name: string; help: ReactNode; choices?: Choices }) => (
    <FieldInput
      key={field.name}
      field={field}
      entry={(isRevised(field) ? audit.typed(command) : entries[field.name]) ?? ""}
      fill={(entry) => {
        if (isRevised(field)) audit.revise(command, String(entry));
        else desk.fill(tool, field.name, entry);
      }}
      choose={choose}
      wrong={tries > 0 ? (wrong[field.name] ?? null) : null}
      {...(own && { own })}
    />
  );
  const sent = <EngineText>{first.find(isLookup)?.argument.description ?? ""}</EngineText>;
  const lookup = (
    <>
      {t(isTheirs ? "audit.lookup_theirs" : "audit.lookup_help")} {sent}
    </>
  );
  const asks = (field: Field) => {
    if (revised) {
      const name = field.name as (typeof COMPARED.first)[number];
      const help = t(`audit.again.${name}_help`);
      return input(field, { name: t(`audit.again.${name}`), help, choices: FILE });
    }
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
          on={said.cites}
          turn={(cites) => audit.say(command, { cites }, comparing)}
          wrong={null}
        />
      );
    }
    const name = field.name as "paper" | "against" | "lookup";
    const help = isLookup(field) ? lookup : t(`audit.${name as "paper"}_help`);
    return input(field, { name: t(`audit.${name}`), help, choices: THERE });
  };
  const step = (id: string) => {
    const again = revised && COMPARE_STEPS.find((one) => one === id);
    if (again) return t(`audit.again.steps.${again}`);
    // A comparison audits each version, and says the steps of that as well.
    const known = STEPS.find((one) => one === id);
    return known ? t(`audit.steps.${known}`) : null;
  };
  const report = run?.kind === "ended" ? run.report : null;
  const last = audit.last(tool);
  return (
    <Card title={t("audit.title")} focused={focused}>
      <p>{t("audit.says")}</p>
      <form ref={form} onSubmit={submit} onBlur={() => audit.settle(command, comparing)} noValidate>
        <WhosePaper
          whose={said.whose}
          say={(whose) => audit.say(command, { whose }, comparing)}
          unsaid={tries > 0 && said.whose === null}
        />
        {isTheirs && comparing && (
          <WhichVersion
            again={said.again}
            say={(again) => {
              // What is wrong in one form is not in the other.
              setTries(0);
              audit.say(command, { again }, comparing);
            }}
          />
        )}
        {isTheirs && <p className="note">{t(revised ? "audit.again.stays" : "audit.stays")}</p>}
        {first.map(asks)}
        {others.length > 0 && (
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
        <Button
          className="main-button"
          type="submit"
          aria-disabled={waits || run?.kind === "running"}
        >
          {t(revised ? "audit.again.run" : "audit.run")}
        </Button>
      </form>
      <RunView
        key={tool.name}
        command={tool}
        run={run}
        stop={() => desk.stop(tool)}
        capabilities={capabilities}
        open={open}
        own={{
          // The answer can be put right after the run, and its findings are there still.
          noAgent: isTheirs || last?.whose === "theirs",
          step,
          ended: run && report && isPartly(run) ? t("audit.partly") : null,
          after: run && <After command={tool} run={run} audit={audit} ask={setAsking} />,
          found: revised && run && report && last && (
            <Compared
              command={revised}
              report={report}
              versions={{ old: String(last.values.old), new: last.paper }}
              folder={run.folder}
              capabilities={capabilities}
              open={open}
            />
          ),
        }}
      />
      <Question
        title={t("audit.ask")}
        open={asking !== null}
        answer={(yes) => {
          setAsking(null);
          if (yes && asking) void audit.start(command, asking);
        }}
        yes={t("ask.yes")}
        no={t("ask.no")}
      >
        {asking && <ThePaper audit={asking} />}
        {asking?.whose === "theirs" && <p>{t("audit.ask_theirs")}</p>}
        <p>{t("audit.ask_says")}</p>
        <p>{sent}</p>
      </Question>
    </Card>
  );
}

const isLookup = (field: Field) => field.name === "lookup";

const isPartly = (run: Run) => (filesOf(run)?.missing.length ?? 0) > 0;
