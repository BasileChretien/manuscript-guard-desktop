// The audit of a paper written anywhere: name it, say what its numbers come from, and read what the
// engine found.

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
import { nameOf } from "../commands/paths.ts";
import { RunView } from "../commands/RunView.tsx";
import type { Capabilities, Command } from "../engine/capabilities.ts";
import { Question } from "../question.tsx";
import { EngineText, OutsideText } from "../quoted.tsx";
import type { Choose } from "../shell/choose.ts";
import {
  type Asked,
  type Audit,
  asked,
  filesOf,
  KNOWN,
  lookedUp,
  type Missing,
  parted,
  STEPS,
} from "./audit.ts";
import { Save } from "./Save.tsx";
import { KindOfStudy, ThePaper, WhosePaper, WouldSend } from "./TheirPaper.tsx";

interface Given {
  /** The engine's `audit`. */
  command: Command;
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

export function AuditScreen({ command, capabilities, audit, choose, open, focused }: Given) {
  const { t } = useTranslation();
  const { desk } = audit;
  useSyncExternalStore(desk.subscribe, () => desk.state);
  const said = useSyncExternalStore(audit.subscribe, () => audit.said(command));
  const isTheirs = said.whose === "theirs";
  const { entries, run } = desk.of(command);
  const { wrong, audit: wanted } = asked(command, desk, said);
  const { first, others } = parted(command, said.whose);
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
    if (run?.kind === "running") return;
    if (wanted === null) {
      if (others.some((field) => field.name in wrong)) setMore(true);
      setTries(tries + 1);
    } else if (wanted.sends) setAsking(wanted);
    else void audit.start(command, wanted);
  };
  const input = (field: Field, own?: { name: string; help: ReactNode; choices?: Choices }) => (
    <FieldInput
      key={field.name}
      field={field}
      entry={entries[field.name] ?? ""}
      fill={(entry) => desk.fill(command, field.name, entry)}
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
          turn={(cites) => audit.say(command, { cites })}
          wrong={null}
        />
      );
    }
    const name = field.name as "paper" | "against" | "lookup";
    const help = isLookup(field) ? lookup : t(`audit.${name as "paper"}_help`);
    return input(field, { name: t(`audit.${name}`), help, choices: THERE });
  };
  const step = (id: string) => {
    const known = STEPS.find((one) => one === id);
    return known ? t(`audit.steps.${known}`) : null;
  };
  return (
    <Card title={t("audit.title")} focused={focused}>
      <p>{t("audit.says")}</p>
      <form ref={form} onSubmit={submit} onBlur={() => audit.settle(command)} noValidate>
        <WhosePaper
          whose={said.whose}
          say={(whose) => audit.say(command, { whose })}
          unsaid={tries > 0 && said.whose === null}
        />
        {isTheirs && <p className="note">{t("audit.stays")}</p>}
        {first.map(asks)}
        <details open={more} onToggle={({ currentTarget }) => setMore(currentTarget.open)}>
          <summary>{t("audit.more")}</summary>
          <p>{t("audit.more_help")}</p>
          {others.map((field) => input(field))}
        </details>
        {tries > 0 && count > 0 && (
          <p role="alert" className="wrong">
            {t("form.wrong", { count })}
          </p>
        )}
        <Button className="main-button" type="submit" aria-disabled={run?.kind === "running"}>
          {t("audit.run")}
        </Button>
      </form>
      <RunView
        command={command}
        run={run}
        stop={() => desk.stop(command)}
        capabilities={capabilities}
        open={open}
        own={{
          // The answer can be put right after the run, and its findings are there still.
          noAgent: isTheirs || audit.last?.whose === "theirs",
          step,
          ended: run?.kind === "ended" && run.report && isPartly(run) ? t("audit.partly") : null,
          after: run && <After run={run} audit={audit} ask={setAsking} />,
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

/** What there is beside the findings once the audit has ended: what can be done next, the files to save,
 * and those that are missing. */
function After(given: { run: Run; audit: Audit; ask: (audit: Asked) => void }) {
  const { run, audit, ask } = given;
  const { last } = audit;
  if (run.kind !== "ended" || !run.report || !last) return null;
  return (
    <>
      {last.tells && <WouldSend audit={last} lookUp={() => ask(lookedUp(last))} />}
      <TheFiles run={run} audit={audit} last={last} />
    </>
  );
}

function TheFiles({ run, audit, last }: { run: Run; audit: Audit; last: Asked }) {
  const { t } = useTranslation();
  const files = filesOf(run);
  if (!files) return <p>{t("audit.unread_files")}</p>;
  const { written, missing } = files;
  const { refused } = audit;
  return (
    <>
      {refused !== null && (
        <p>
          {t("audit.faults.no-folder")} <OutsideText>{refused}</OutsideText>
        </p>
      )}
      {missing.length > 0 && <NotWritten missing={missing} />}
      {written.includes("cited") && <p>{t("audit.cited_is")}</p>}
      {written.length > 0 && last.whose === "theirs" && <p>{t("audit.quote_it")}</p>}
      {written.length > 0 && (
        <Save files={written} paper={nameOf(last.paper)} save={audit.files.save} />
      )}
    </>
  );
}

function NotWritten({ missing }: { missing: readonly Missing[] }) {
  const { t } = useTranslation();
  return (
    <>
      <h2>{t("audit.not_written")}</h2>
      <ul aria-label={t("audit.not_written")}>
        {missing.map(({ file, why }) => (
          <li key={why}>
            {file && <>{t(`audit.missing_${file}`)} </>}
            <EngineText>{why}</EngineText>
          </li>
        ))}
      </ul>
    </>
  );
}
