// What the two forms share by which a round gets what was sent: the folder that holds it, and how it goes.

import { useEffect, useRef, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import type { UseOfAi } from "../ai-use/ai-use.ts";
import { PathInput } from "../commands/FieldInput.tsx";
import { folderOf, pathFrom, samePath } from "../commands/paths.ts";
import { RunView } from "../commands/RunView.tsx";
import type { Command } from "../engine/capabilities.ts";
import type { Choose } from "../shell/choose.ts";
import type { Given } from "./Found.tsx";
import { COMMAND } from "./rounds.ts";
import { type Act, type Sent, wentHow } from "./sent.ts";

export interface Asking extends Given {
  /** The engine's `respond`. */
  command: Command;
  /** Its `sign`, by which an author gives their word, where it has that. */
  sign: Command | undefined;
  /** What the engine says of the authors, among other things. */
  use: UseOfAi;
  sent: Sent;
  choose: Choose;
  /** The project's folder as the person named it. The engine's name for it, `root`, is another one where
   * a drive stands for a folder of the network. */
  named: string;
}

/** What writes in the rounds, and what records an author's word of them. */
export const commandsOf = ({ commands }: Given["capabilities"]) => [
  commands.find((one) => one.name === COMMAND),
  commands.find((one) => one.name === "sign"),
];

/** Whether anything is at work, and how what this form asked for went, where that is what was asked for
 * last. */
export function useWork({ sent, command, root }: Asking, isIts: (act: Act) => boolean) {
  useSyncExternalStore(sent.desk.subscribe, () => sent.desk.state);
  const { run } = sent.desk.of(command);
  const isHere = run !== null && sent.act !== null && isIts(sent.act) && samePath(run.folder, root);
  return { isAtWork: sent.isAtWork, run: isHere ? run : null };
}

/** What is wrong with the path of a folder or a file as it is typed, or `null`. */
export function wrongPath(typed: string): "missing" | "not-whole" | null {
  const path = pathFrom(typed);
  if (path === "") return "missing";
  return folderOf(path) === null ? "not-whole" : null;
}

/** Has it forgotten how this went once the person leaves the page: it is not said again to who comes
 * back. */
export function useForgetting(sent: Sent, command: Command | undefined) {
  useEffect(() => () => command && sent.forget(command), [sent, command]);
}

interface PathAsSent {
  typed: string;
  type: (text: string) => void;
  choose: Choose;
  /** What is wrong with it, once that is to be said. */
  wrong: string | null;
}

/** The file that the journal received, or its supplement. */
export function FileAsSent({
  which,
  typed,
  type,
  choose,
  wrong,
}: PathAsSent & { which: "file" | "supplement" }) {
  const { t } = useTranslation();
  const name = t(`respond.new.${which}_name`);
  return (
    <PathInput
      label={name}
      name={name}
      help={t(`respond.new.${which}_help`)}
      value={typed}
      change={type}
      choices={["file"]}
      choose={choose}
      wrong={wrong}
    />
  );
}

export function FolderAsSent({ typed, type, choose, wrong }: PathAsSent) {
  const { t } = useTranslation();
  const name = t("respond.folder");
  return (
    <PathInput
      label={name}
      name={name}
      help={t("respond.folder_help")}
      value={typed}
      change={type}
      choices={["folder"]}
      choose={choose}
      wrong={wrong}
    />
  );
}

/** How it goes, and how it went in the words of the form that asked. */
export function How({
  asking: { sent, command, capabilities, open },
  label,
  isAsking,
  left = 0,
  run,
  done,
  not,
  unsure,
  isBrief = false,
}: {
  asking: Asking;
  /** What it is called, since the page can have two of them. */
  label: string;
  /** Whether the form is still there. */
  isAsking: boolean;
  /** How many there are of what it is asked for one by one, each of which has its own button. */
  left?: number;
  run: ReturnType<typeof useWork>["run"];
  done: string | null;
  not: string;
  /** What is said where it may have been done all the same. */
  unsure: string;
  /** Whether what the engine printed is folded away once it was done: the page shows it all. */
  isBrief?: boolean;
}) {
  const here = useRef<HTMLDivElement>(null);
  const isOver = run?.kind === "ended";
  // biome-ignore lint/correctness/useExhaustiveDependencies: the form, or the button, goes a moment after it is over
  useEffect(() => {
    const at = document.activeElement;
    const isLost = at === document.body;
    // Who has gone elsewhere on the page meanwhile is not taken from there.
    if (!isOver || !(isLost || at?.closest("form"))) return;
    here.current?.scrollIntoView({ block: "nearest" });
    // The form goes once it is done, and its button with it, which had the focus.
    if (isLost) here.current?.querySelector<HTMLElement>(".run")?.focus({ preventScroll: true });
  }, [isAsking, left, isOver]);
  const how = run && wentHow(run);
  const isSaid = run?.kind === "ended" && run.outcome.kind === "done";
  const words = { done, not, unsure: null };
  return (
    <div ref={here}>
      <RunView
        command={command}
        run={run}
        stop={() => sent.desk.stop(command)}
        capabilities={capabilities}
        open={open}
        own={{
          label,
          folds: isBrief && how === "done",
          step: () => null,
          ended: isSaid && how ? words[how] : null,
          after: how === "unsure" && <p className="note">{unsure}</p>,
        }}
      />
    </div>
  );
}
