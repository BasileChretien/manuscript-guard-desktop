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
import { AssentLine } from "./AssentLine.tsx";
import type { AssentsOf } from "./assents.ts";
import { PackLine } from "./PackLine.tsx";
import type { PackOf } from "./there.ts";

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
}

interface More {
  /** The approvals and sign-offs, or `null` where the engine cannot say them. */
  assents: AssentsOf | null;
  /** Which pack is in the project's folder. */
  there: PackOf;
  /** Leads to where the paper is built. */
  build: () => void;
  back: () => void;
}

export function SendScreen({ assents, there, build, back, ...given }: SendGiven & More) {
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
        {assents && (
          <li className="send-line">
            <AssentLine
              {...{ assents, build, project: given.project, text: given.text }}
              documents={given.builds.documents}
            />
          </li>
        )}
        <li className="send-line">
          <PackLine {...given} there={there} />
        </li>
      </ol>
    </Card>
  );
}
