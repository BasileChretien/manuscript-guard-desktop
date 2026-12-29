// What the audit's page asks of whose the paper is, and what it has for one that a journal sent the
// person to review.

import type { ReactNode } from "react";
import { Button } from "react-aria-components/Button";
import { FieldError } from "react-aria-components/FieldError";
import { Label } from "react-aria-components/Label";
import { Radio, RadioGroup } from "react-aria-components/RadioGroup";
import { useTranslation } from "react-i18next";
import { STUDIES, WHOSE, type Whose } from "./audit.ts";

export function WhosePaper({
  whose,
  say,
  unsaid,
}: {
  whose: Whose | null;
  say: (whose: Whose) => void;
  /** Whether the person tried to go on without saying. */
  unsaid: boolean;
}) {
  const { t } = useTranslation();
  return (
    <Choice
      ask={t("audit.whose.ask")}
      wrong={unsaid ? t("audit.whose.unsaid") : null}
      among={WHOSE}
      chosen={whose}
      choose={say}
      name={(one) => t(`audit.whose.${one}`)}
    />
  );
}

const KINDS = [...STUDIES, "neither"] as const;

/** The kind of study, which the engine is told in its own word. Neither is no word at all. */
export function KindOfStudy({ kind, fill }: { kind: string; fill: (kind: string) => void }) {
  const { t } = useTranslation();
  return (
    <Choice
      ask={t("audit.kind.ask")}
      wrong={null}
      among={KINDS}
      chosen={STUDIES.find((one) => one === kind) ?? "neither"}
      choose={(one) => fill(one === "neither" ? "" : one)}
      name={(one) => t(`audit.kind.${one}`)}
      says={(one) => (one === "neither" ? null : t(`audit.kind.${one}_says`))}
    />
  );
}

function Choice<One extends string>({
  ask,
  wrong,
  among,
  chosen,
  choose,
  name,
  says,
}: {
  ask: string;
  wrong: string | null;
  among: readonly One[];
  chosen: One | null;
  choose: (one: One) => void;
  name: (one: One) => string;
  says?: (one: One) => ReactNode;
}) {
  return (
    <RadioGroup
      className="field"
      value={chosen}
      onChange={(now) => {
        const one = among.find((each) => each === now);
        if (one !== undefined) choose(one);
      }}
      isInvalid={wrong !== null}
    >
      <Label>{ask}</Label>
      {among.map((one) => (
        <Radio key={one} value={one} className="side">
          <span className="side-name">{name(one)}</span> {says?.(one)}
        </Radio>
      ))}
      <FieldError>{wrong}</FieldError>
    </RadioGroup>
  );
}

/** After an audit that says what a lookup would send: it is among the findings, and the person can go
 * on. */
export function WouldSend({ lookUp }: { lookUp: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="note">
      <p>{t("audit.would_send")}</p>
      <Button className="quiet-button" onPress={lookUp}>
        {t("audit.look_up")}
      </Button>
    </div>
  );
}
