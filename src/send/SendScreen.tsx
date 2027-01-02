// "Send it": what there is to do before a journal has the paper, from top to bottom, each with whether
// it is done. A line is here once it is built. Nothing on this page sends: that is the person's own
// act, on the journal's site.

import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import type { Builds } from "../build/build.ts";
import type { Typed } from "../build/saved-first.tsx";
import { Card } from "../card.tsx";
import type { Entries } from "../commands/form.ts";
import type { Capabilities, Command } from "../engine/capabilities.ts";
import type { Project } from "../project/project.ts";
import { PersonText } from "../quoted.tsx";
import { PackLine } from "./PackLine.tsx";
import { type ProofGiven, ProofLine } from "./ProofLine.tsx";

export interface SendGiven {
  /** The engine's `submit`. */
  submit: Command;
  capabilities: Capabilities;
  builds: Builds;
  project: Project;
  /** The paper's text, of which a pack is made as it is saved. */
  text: Typed;
  /** The project's own folder. */
  root: string;
  /** Leads to where the text is written. */
  write: () => void;
  /** Opens a tool, with this filled in where something is. */
  open: (command: Command, filled?: Entries) => void;
  /** The publisher's proof, or `null` where the engine cannot compare one for the app. */
  proof: Pick<ProofGiven, "command" | "proofs" | "choose"> | null;
}

export function SendScreen({ back, ...given }: SendGiven & { back: () => void }) {
  const { t } = useTranslation();
  return (
    <Card title={t("send.title")} focused>
      <p>{t("send.says")}</p>
      <p>
        <PersonText>{given.root}</PersonText>
      </p>
      <div className="buttons">
        <Button className="quiet-button" onPress={back}>
          {t("build.back")}
        </Button>
      </div>
      <ol className="lines" aria-label={t("send.lines")}>
        <li className="send-line">
          <PackLine {...given} />
        </li>
        {given.proof && (
          <li className="send-line">
            <ProofLine {...given} {...given.proof} />
          </li>
        )}
      </ol>
    </Card>
  );
}
