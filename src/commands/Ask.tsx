// The question before a command runs. The engine does not say yet which commands send something,
// install something or speak for a person, so each is asked about, and what is not known is said.

import type { ReactNode } from "react";
import { Button } from "react-aria-components/Button";
import { Dialog } from "react-aria-components/Dialog";
import { Heading } from "react-aria-components/Heading";
import { Modal, ModalOverlay } from "react-aria-components/Modal";
import { useTranslation } from "react-i18next";
import type { Command } from "../engine/capabilities.ts";
import { EngineText, PersonText } from "../quoted.tsx";
import { type Field, fieldsOf } from "./form.ts";

interface Given {
  command: Command;
  folder: string;
  values: Record<string, unknown>;
  open: boolean;
  answer: (yes: boolean) => void;
}

export function Ask({ command, folder, values, open, answer }: Given) {
  const { t } = useTranslation();
  return (
    <Question title={t("ask.title", { command: command.name })} open={open} answer={answer}>
      <p>{t("ask.unknown")}</p>
      <dl>
        <dt>{t("form.folder")}</dt>
        <dd>
          <PersonText>{folder.trim()}</PersonText>
        </dd>
        <Values command={command} values={values} />
      </dl>
    </Question>
  );
}

/** A question of the app's own before something runs. No is the answer that needs nothing. */
export function Question({
  title,
  open,
  answer,
  children,
}: Pick<Given, "open" | "answer"> & { title: string; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <ModalOverlay className="veil" isOpen={open} onOpenChange={(now) => !now && answer(false)}>
      <Modal className="modal">
        <Dialog role="alertdialog" className="card">
          <Heading slot="title" level={2}>
            {title}
          </Heading>
          {children}
          <div className="buttons">
            <Button className="quiet-button" autoFocus onPress={() => answer(false)}>
              {t("ask.no")}
            </Button>
            <Button className="main-button" onPress={() => answer(true)}>
              {t("ask.yes")}
            </Button>
          </div>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}

function Values({ command, values }: Pick<Given, "command" | "values">) {
  return fieldsOf(command)
    .filter((field) => field.name in values)
    .map((field) => <Filled key={field.name} field={field} value={values[field.name]} />);
}

function Filled({ field, value }: { field: Field; value: unknown }) {
  const { t } = useTranslation();
  const said = Array.isArray(value) ? value.join("\n") : String(value);
  const bare = value === field.argument["x-const"] || said === "";
  return (
    <>
      <dt>
        <EngineText>{field.written}</EngineText>
      </dt>
      <dd>
        {field.kind === "switch" && t("ask.on")}
        {field.kind !== "switch" && bare && t("ask.bare")}
        {field.kind !== "switch" && !bare && <PersonText>{said}</PersonText>}
      </dd>
    </>
  );
}
