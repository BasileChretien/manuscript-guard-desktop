// The line of the publisher's proof: the file the person drops or names, what it is compared with, and
// where the two differ. The engine reads it on this computer, and what to ask for is theirs to send.

import { type FormEvent, useEffect, useId, useRef, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { OnOff, PathInput } from "../commands/FieldInput.tsx";
import { calledIn } from "../commands/paths.ts";
import { RunView } from "../commands/RunView.tsx";
import type { Command } from "../engine/capabilities.ts";
import { PersonText } from "../quoted.tsx";
import type { Choose } from "../shell/choose.ts";
import { NOT_SENT } from "./compared.ts";
import { ProofReport } from "./ProofReport.tsx";
import { isOf, type Proofs, proofIn, type Standing, standingOf, toldOf, wrongIn } from "./proof.ts";
import type { SendGiven } from "./SendScreen.tsx";

export interface ProofGiven extends Pick<SendGiven, "capabilities" | "project" | "root" | "open"> {
  /** The engine's `proof`. */
  command: Command;
  proofs: Proofs;
  choose: Choose;
}

export function ProofLine({
  command,
  proofs,
  choose,
  capabilities,
  project,
  root,
  open,
}: ProofGiven) {
  const { t } = useTranslation();
  const id = useId();
  const one = proofs.of(root);
  const { filled, isTried, since, dropped } = useSyncExternalStore(one.subscribe, () => one.state);
  useSyncExternalStore(one.desk.subscribe, () => one.desk.state);
  const { run } = one.desk.of(command);
  const title = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => proofs.enter(one, command, project), [proofs, one, command, project]);
  // It can be dropped anywhere on the page, and this is where it is.
  const known = useRef(dropped);
  useEffect(() => {
    if (dropped !== known.current) title.current?.focus();
    known.current = dropped;
  }, [dropped]);
  const wrong = isTried ? wrongIn(filled) : { proof: null, against: null };
  const isRunning = run?.kind === "running";
  const begin = (event: FormEvent) => {
    event.preventDefault();
    if (isRunning) return;
    const { proof, against } = wrongIn(filled);
    void one.compare(command, project);
    const fields = form.current?.querySelectorAll<HTMLElement>("input:not([type=checkbox])");
    if (proof) fields?.[0]?.focus();
    else if (against) fields?.[1]?.focus();
  };
  const told = toldOf(run);
  const isReport = told?.kind === "report";
  const stands = standingOf(run);
  const went = isReport ? "compared" : stands.kind === "unread" ? "unread" : null;
  return (
    <section aria-labelledby={id}>
      <h2 id={id} ref={title} tabIndex={-1}>
        {t("send.proof.title")}
      </h2>
      <Stands stands={stands} />
      <p>{t("send.proof.says")}</p>
      <form ref={form} onSubmit={begin} noValidate>
        <PathInput
          label={t("send.proof.file")}
          name={t("send.proof.file")}
          help={t("send.proof.file_help")}
          value={filled.proof}
          change={(proof) => one.fill({ proof })}
          choices={["file"]}
          choose={choose}
          wrong={wrong.proof && t(`wrong.${wrong.proof}`)}
        />
        <OnOff
          label={t("send.proof.supplement")}
          help={t("send.proof.supplement_help")}
          on={filled.isSupplement}
          turn={(isSupplement) => one.fill({ isSupplement })}
          wrong={null}
        />
        <OnOff
          label={t("send.proof.other")}
          help={t("send.proof.other_help")}
          on={filled.isOther}
          turn={(isOther) => one.fill({ isOther })}
          wrong={null}
        />
        {filled.isOther && (
          <PathInput
            label={t("send.proof.against")}
            name={t("send.proof.against")}
            help={t("send.proof.against_help")}
            value={filled.against}
            change={(against) => one.fill({ against })}
            choices={["file"]}
            choose={choose}
            wrong={wrong.against && t(`wrong.${wrong.against}`)}
          />
        )}
        <Button className="main-button" type="submit" aria-disabled={isRunning}>
          {t("send.proof.run")}
        </Button>
      </form>
      {run && (
        <p>
          {t("send.proof.of")} <PersonText>{calledIn(proofIn(run))}</PersonText>
        </p>
      )}
      {run && !isOf(run, filled) && <p className="note">{t("send.proof.other_filled")}</p>}
      {isReport && since !== "same" && <p className="note">{t(`send.proof.since.${since}`)}</p>}
      <RunView
        command={command}
        run={run}
        stop={() => one.desk.stop(command)}
        capabilities={capabilities}
        open={open}
        own={{
          label: t("send.proof.goes"),
          folds: isReport,
          step: () => null,
          // A refusal is told in the engine's words.
          ended: went && t(`send.proof.went.${went}`),
          after: (
            <>
              {told?.kind === "refused" && told.code === NOT_SENT && (
                <p>{t("send.proof.not_sent")}</p>
              )}
              {isReport && <ProofReport told={told} />}
            </>
          ),
        }}
      />
    </section>
  );
}

/** What is known of the proof, in a word or two. */
function Stands({ stands }: { stands: Standing }) {
  const { t } = useTranslation();
  return (
    <div role="status">
      <p>
        <span className="chip" data-stands={stands.kind}>
          {t(`send.proof.is.${stands.kind}`)}
        </span>{" "}
        {"count" in stands
          ? t(`send.proof.stands.${stands.kind}`, { count: stands.count })
          : t(`send.proof.stands.${stands.kind}`)}
      </p>
    </div>
  );
}
