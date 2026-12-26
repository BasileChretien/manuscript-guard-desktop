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
import { type Choices, FieldInput } from "../commands/FieldInput.tsx";
import type { Field } from "../commands/form.ts";
import { nameOf } from "../commands/paths.ts";
import { RunView } from "../commands/RunView.tsx";
import type { Capabilities, Command } from "../engine/capabilities.ts";
import { Question } from "../question.tsx";
import { EngineText, OutsideText } from "../quoted.tsx";
import type { Choose } from "../shell/choose.ts";
import { type Asked, type Audit, asked, filesOf, type Missing, parted, STEPS } from "./audit.ts";
import { Save } from "./Save.tsx";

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
  const { entries, run } = desk.of(command);
  const { wrong, audit: wanted } = asked(command, desk);
  const { first, others } = parted(command);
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
      {t("audit.lookup_help")} {sent}
    </>
  );
  const step = (id: string) => {
    const known = STEPS.find((one) => one === id);
    return known ? t(`audit.steps.${known}`) : null;
  };
  return (
    <Card title={t("audit.title")} focused={focused}>
      <p>{t("audit.says")}</p>
      <form ref={form} onSubmit={submit} noValidate>
        {first.map((field) => {
          const name = field.name as "paper" | "against" | "lookup";
          const help = isLookup(field) ? lookup : t(`audit.${name as "paper"}_help`);
          return input(field, { name: t(`audit.${name}`), help, choices: THERE });
        })}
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
          step,
          ended: run?.kind === "ended" && run.report && isPartly(run) ? t("audit.partly") : null,
          after: run && <After run={run} audit={audit} />,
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
        <p>{t("audit.ask_says")}</p>
        <p>{sent}</p>
      </Question>
    </Card>
  );
}

const isLookup = (field: Field) => field.name === "lookup";

const isPartly = (run: Run) => (filesOf(run)?.missing.length ?? 0) > 0;

/** What there is beside the findings once the audit has ended: the files to save, and those that are
 * missing. */
function After({ run, audit }: { run: Run; audit: Audit }) {
  const { t } = useTranslation();
  if (run.kind !== "ended" || !run.report) return null;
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
      {written.length > 0 && (
        <Save files={written} paper={nameOf(audit.paper)} save={audit.files.save} />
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
