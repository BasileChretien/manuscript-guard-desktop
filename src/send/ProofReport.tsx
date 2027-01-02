// Where the publisher's proof differs from the document that was sent: what to ask of the production
// office first, then the words a copy-editor changed, then what is only told. What was not compared is
// always with them, since no correction found says nothing of that.

import { type ReactNode, useId, useState } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { EngineText, OutsideText, PersonText } from "../quoted.tsx";
import { asksOf, type Change, type Kind, type Report } from "./compared.ts";

export function ProofReport({ told }: { told: Report }) {
  const { t } = useTranslation();
  const { document, reader, pages, found, total, provenance, takenOut } = told;
  const not = [...told.notCompared, ...told.neverCompared];
  const of = (kind: Kind) => told.changes.filter((one) => one.kind === kind);
  return (
    <>
      <p>
        {t("send.proof.with")} <PersonText>{document}</PersonText>
      </p>
      {provenance.map((says) => (
        <p key={says}>
          <EngineText>{says}</EngineText>
        </p>
      ))}
      <p>
        {t("send.proof.found", { found, total })}{" "}
        {pages > 0 && t("send.proof.pages", { count: pages })} {t("send.proof.reader")}{" "}
        <EngineText>{reader}</EngineText>
      </p>
      <Asks asks={asksOf(told)} />
      <Differ
        title={t("send.proof.words")}
        says={t("send.proof.words_says")}
        all={of("copy-edit")}
      />
      <Part title={t("send.proof.not_compared")}>
        <p>{t("send.proof.not_compared_says")}</p>
        <ul aria-label={t("send.proof.not_compared")}>
          {not.map((says, at) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: two pictures can be told of alike
            <li key={at}>
              <EngineText>{says}</EngineText>
            </li>
          ))}
        </ul>
      </Part>
      {(["typography", "moved", "added"] as const).map((kind) => (
        <Folded key={kind} says={t(`send.proof.only.${kind}`, { count: of(kind).length })}>
          {of(kind).map((one, at) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: two places can differ in the same way
            <Place key={at} change={one} />
          ))}
        </Folded>
      ))}
      <Folded says={t("send.proof.taken_out", { count: takenOut.length })}>
        {takenOut.map((says, at) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: two pages can repeat the same words
          <li key={at}>
            <OutsideText>{says}</OutsideText>
          </li>
        ))}
      </Folded>
    </>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="saying">
      <h3 id={id}>{title}</h3>
      {children}
    </section>
  );
}

/** Folded away with how many there are, and not there at all where there is none. */
function Folded({ says, children }: { says: string; children: readonly ReactNode[] }) {
  if (children.length === 0) return null;
  return (
    <details>
      <summary>{says}</summary>
      <ul aria-label={says}>{children}</ul>
    </details>
  );
}

/** The lines to send to the production office, in the words the engine has for them. */
function Asks({ asks }: { asks: readonly Change[] }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState<"copied" | "not_copied" | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(
        asks.map(({ ask }, at) => `${at + 1}. ${ask ?? ""}`).join("\n"),
      );
      setCopied("copied");
    } catch {
      setCopied("not_copied");
    }
  };
  if (asks.length === 0) {
    return (
      <Part title={t("send.proof.asks")}>
        <p>{t("send.proof.asks_none")}</p>
      </Part>
    );
  }
  return (
    <Part title={t("send.proof.asks")}>
      <p>{t("send.proof.asks_says")}</p>
      <ol aria-label={t("send.proof.asks")}>
        {asks.map((one, at) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the same can be wrong twice
          <li key={at}>
            <EngineText>{one.ask}</EngineText>
            <More change={one} />
          </li>
        ))}
      </ol>
      <div className="buttons">
        <Button className="quiet-button" onPress={() => void copy()}>
          {t("send.proof.copy")}
        </Button>
        <p role="status">{copied && t(`send.proof.${copied}`)}</p>
      </div>
    </Part>
  );
}

function Differ({ title, says, all }: { title: string; says: string; all: readonly Change[] }) {
  if (all.length === 0) return null;
  return (
    <Part title={title}>
      <p>{says}</p>
      <ul aria-label={title}>
        {all.map((one, at) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: two places can differ in the same way
          <Place key={at} change={one} />
        ))}
      </ul>
    </Part>
  );
}

/** One place where the two differ, with the words of each where it has any. */
function Place({ change }: { change: Change }) {
  const { t } = useTranslation();
  const { what, part, sent, printed, page, line } = change;
  return (
    <li>
      <p>
        {page !== null && t("send.proof.page", { page })}{" "}
        {line !== null && t("send.proof.line", { line })}{" "}
        <EngineText>{part === "" ? what : `${what}, ${part}`}</EngineText>
      </p>
      {sent !== "" && (
        <p>
          {t("send.proof.sent")} <PersonText>{sent}</PersonText>
        </p>
      )}
      {printed !== "" && (
        <p>
          {t("send.proof.printed")} <OutsideText>{printed}</OutsideText>
        </p>
      )}
      <More change={change} />
    </li>
  );
}

/** What else the engine says of it, and where the number comes from in the project. */
function More({ change: { note, source } }: { change: Change }) {
  const { t } = useTranslation();
  return (
    <>
      {note !== "" && (
        <p>
          <EngineText>{note}</EngineText>
        </p>
      )}
      {source !== "" && (
        <p>
          {t("send.proof.source")} <EngineText>{source}</EngineText>
        </p>
      )}
    </>
  );
}
