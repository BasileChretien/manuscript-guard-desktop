// What the two forms share by which a round gets what was sent: the folder that holds it, and how it goes.

import { useEffect, useRef, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { PathInput } from "../commands/FieldInput.tsx";
import { folderOf, pathFrom, samePath } from "../commands/paths.ts";
import { RunView } from "../commands/RunView.tsx";
import type { Command } from "../engine/capabilities.ts";
import type { Choose } from "../shell/choose.ts";
import type { Given } from "./Found.tsx";
import { type Act, type Sent, wentHow } from "./sent.ts";

export interface Asking extends Given {
  /** The engine's `respond`. */
  command: Command;
  sent: Sent;
  choose: Choose;
  /** The project's folder as the person named it. The engine's name for it, `root`, is another one where
   * a drive stands for a folder of the network. */
  named: string;
}

/** Whether anything is at work, and how what this form asked for went, where that is what was asked for
 * last. */
export function useWork({ sent, command, root }: Asking, isIts: (act: Act) => boolean) {
  useSyncExternalStore(sent.desk.subscribe, () => sent.desk.state);
  const { run } = sent.desk.of(command);
  const isHere = run !== null && sent.act !== null && isIts(sent.act) && samePath(run.folder, root);
  return { isAtWork: run?.kind === "running", run: isHere ? run : null };
}

/** What is wrong with the folder as it is typed, or `null`. */
export function wrongFolder(typed: string): "missing" | "not-whole" | null {
  const folder = pathFrom(typed);
  if (folder === "") return "missing";
  return folderOf(folder) === null ? "not-whole" : null;
}

interface FolderGiven {
  typed: string;
  type: (text: string) => void;
  choose: Choose;
  /** What is wrong with it, once that is to be said. */
  wrong: string | null;
}

export function FolderAsSent({ typed, type, choose, wrong }: FolderGiven) {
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
  run,
  done,
  not,
  unsure,
}: {
  asking: Asking;
  /** What it is called, since the page can have two of them. */
  label: string;
  /** Whether the form is still there. */
  isAsking: boolean;
  run: ReturnType<typeof useWork>["run"];
  done: string | null;
  not: string;
  /** What is said where it may have been done all the same. */
  unsure: string;
}) {
  const here = useRef<HTMLDivElement>(null);
  const isOver = run?.kind === "ended";
  // biome-ignore lint/correctness/useExhaustiveDependencies: the form goes a moment after it is over
  useEffect(() => {
    const at = document.activeElement;
    const isLost = at === document.body;
    // Who has gone elsewhere on the page meanwhile is not taken from there.
    if (!isOver || !(isLost || at?.closest("form"))) return;
    here.current?.scrollIntoView({ block: "nearest" });
    // The form goes once it is done, and its button with it, which had the focus.
    if (isLost) here.current?.querySelector<HTMLElement>(".run")?.focus({ preventScroll: true });
  }, [isAsking, isOver]);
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
          step: () => null,
          ended: isSaid && how ? words[how] : null,
          after: how === "unsure" && <p className="note">{unsure}</p>,
        }}
      />
    </div>
  );
}
