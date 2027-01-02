// What models propose of a rule: the value, the words of the page it was read from, and which model said so,
// for what type of article. It holds the paper to nothing until a person takes it, in their own name.

import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { OutsideText, PersonText } from "../quoted.tsx";
import { dayOf } from "./About.tsx";
import { type Acting, inNameOf } from "./Forms.tsx";
import type { Of } from "./journal.ts";
import { Press } from "./Press.tsx";
import type { Journal, Proposal, Reading } from "./told.ts";
import { PartName } from "./Value.tsx";
import { Where } from "./Where.tsx";

interface Given extends Acting {
  told: Journal;
  of: Of;
  called: string;
  proposals: readonly Proposal[];
  /** What a proposal says, as it is shown. */
  shown: (one: Proposal) => ReactNode;
  /** What the press that takes one is called. */
  says: string;
  /** Begins to fill the rule in with what is proposed. */
  change?: (one: Proposal) => void;
}

export function Proposals({ proposals, called, ...given }: Given) {
  const { t } = useTranslation();
  if (proposals.length === 0) return null;
  return (
    <ul className="proposals" aria-label={t("journal.proposed.of", { rule: called })}>
      {proposals.map((one, at) => (
        <OneProposal
          key={one.sha256}
          {...given}
          one={one}
          called={
            proposals.length === 1
              ? called
              : t("journal.proposed.nth", { rule: called, number: at + 1 })
          }
        />
      ))}
    </ul>
  );
}

function OneProposal({
  one,
  told,
  of,
  called,
  shown,
  says,
  change,
  ...acting
}: Omit<Given, "proposals"> & { one: Proposal }) {
  const { t } = useTranslation();
  const { state, take, isHeld } = acting;
  return (
    <li className="proposal">
      {told.readings
        .filter(({ path }) => one.readings.includes(path))
        .map((by) => (
          <p key={by.path}>
            <By reading={by} says={t("journal.proposed.by")} />
          </p>
        ))}
      {shown(one)}
      <Where {...one} />
      <LeftOut all={one.leftOut} />
      <div className="buttons">
        <Press {...{ isHeld, called }} main press={() => take(of, one)}>
          {inNameOf(says, state.who.trim(), (name) => t("journal.as", { name }))}
        </Press>
        {change && (
          <Press {...{ isHeld, called }} press={() => change(one)}>
            {t("journal.proposed.change")}
          </Press>
        )}
      </div>
    </li>
  );
}

/** What goes out of the rule that is there, each given as the engine takes it: `items_min=3`. */
function LeftOut({ all }: { all: Proposal["leftOut"] }) {
  const { t } = useTranslation();
  if (all.length === 0) return null;
  return (
    <div className="wrong">
      <p>{t("journal.proposed.left_out")}</p>
      <dl>
        {all.map((one) => {
          const [name = "", ...value] = one.split("=");
          return (
            <div key={one}>
              <dt>
                <PartName name={name} />
              </dt>
              <dd>
                <OutsideText>{value.join("=")}</OutsideText>
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}

/** Which model read the pages, when, and for what type of article. */
export function By({
  reading: { reader, on, articleType, isOld },
  says,
}: {
  /** What the model did, before its name. */
  says: string;
  reading: Pick<Reading, "reader" | "on" | "articleType" | "isOld">;
}) {
  const { t } = useTranslation();
  const date = dayOf(on);
  return (
    <>
      {says} <PersonText>{reader}</PersonText> {date && t("journal.read.on", { date })}{" "}
      {isOld && t("journal.read.old")}{" "}
      {articleType !== null && (
        <>
          {t("journal.ask.type")} <PersonText>{articleType}</PersonText>
        </>
      )}
    </>
  );
}
