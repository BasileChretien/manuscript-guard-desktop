// The shell of the app: its own commands (src-tauri/src), and channels on which it says what the engine
// does, and that something changed in the project's folder.

import { Channel, invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import type { Documents } from "../build/build.ts";
import type { Drag, Drops } from "../dropped/landing.ts";
import type { LiveShell } from "../engine/live.ts";
import type { EngineEvent, Shell } from "../engine/shell.ts";
import type { Said, Watcher } from "../project/project.ts";
import type { Kept } from "../project/recent.ts";
import type { ProjectStore } from "../respond/kept-text.ts";
import type { ReadPicture } from "../send/figures.ts";
import type { KeyShell } from "../settings/providers.ts";
import type { Aside, HeldCopies } from "../write/aside.ts";
import type { AuditFiles } from "./audit-files.ts";
import type { Choose } from "./choose.ts";
import type { TheirShell } from "./theirs.ts";

export const tauriShell: Shell = {
  start: (on) => {
    const events = new Channel<EngineEvent>();
    events.onmessage = on;
    return invoke("engine_start", { events });
  },
  send: (message) => invoke("engine_send", { message }),
  sendWithKeys: (message) => invoke("engine_run_with_keys", { message }),
  stop: () => invoke("engine_stop"),
};

/** Asked as the page begins: the shell starts nothing for one that is gone. */
const page = invoke<number>("language_page");
/** The language server that was started last, by its number. */
let server = 0;

export const tauriLive: LiveShell = {
  start: async (on) => {
    const events = new Channel<EngineEvent>();
    events.onmessage = on;
    server = await invoke("language_start", { page: await page, events });
  },
  send: (message) => invoke("language_send", { server, message }),
  stop: () => invoke("language_stop", { server }),
};

export const tauriKeys: KeyShell = {
  keep: (place, key) => invoke("key_keep", { place, key }),
  held: (places) => invoke("keys_held", { places }),
  forget: (place) => invoke("key_forget", { place }),
  signIn: (page) => invoke("openrouter_sign_in", { page }),
  stopSignIn: () => invoke("openrouter_stop"),
  ollama: () => invoke("ollama_find"),
};

/** Windows' own windows for naming a file. Windows asks for the name alone: nothing is read or
 * written here. */
export const tauriChoose: Choose = {
  file: () => open(),
  folder: () => open({ directory: true }),
  newFile: () => save(),
};

export const tauriAuditFiles: AuditFiles = {
  make: (theirs) => invoke("audit_files_new", { theirs }),
  save: (which, name, theirs) => invoke("audit_file_save", { which, name, theirs }),
  note: () => invoke("audit_files_note"),
  drop: (theirs) => invoke("audit_files_drop", { theirs }),
};

export const tauriTheirs: TheirShell = {
  marked: (folder) => invoke("theirs_marked", { folder }),
  copied: (place) => invoke("theirs_copied", { place }),
  ours: (folder) => invoke("audit_files_ours", { theirs: folder }),
};

export const tauriDocuments: Documents = {
  open: (path) => invoke("document_open", { path }),
  show: (path) => invoke("document_show", { path }),
};

export const tauriWatcher: Watcher = {
  watch: (folder, whole, says) => {
    const said = new Channel<Said>();
    said.onmessage = says;
    return invoke("project_watch", { folder, whole, said });
  },
  leave: () => invoke("project_leave"),
};

export const tauriRecent: Kept = {
  read: () => invoke("projects_recent"),
  write: (projects) => invoke("projects_keep", { projects }),
};

/** The papers somebody else wrote that were opened last. */
export const tauriTheirRecent: Kept = {
  read: () => invoke("theirs_recent"),
  write: (folders) => invoke("theirs_keep", { folders }),
};

export const tauriCopies: HeldCopies = {
  held: () => invoke("unsaved_held"),
  keep: (typed) => invoke("unsaved_keep", { typed }),
  drop: (project, file) => invoke("unsaved_drop", { project, file }),
};

export const tauriLetters: ProjectStore = {
  held: (project) => invoke("letter_held", { project }),
  keep: (project, letter) => invoke("letter_keep", { project, letter }),
  drop: (project) => invoke("letter_drop", { project }),
  dropOlder: (project) => invoke("letter_older_drop", { project }),
};

export const tauriAnswers: ProjectStore = {
  held: (project) => invoke("answers_held", { project }),
  keep: (project, answers) => invoke("answers_keep", { project, answers }),
  drop: (project) => invoke("answers_drop", { project }),
  dropOlder: (project) => invoke("answers_older_drop", { project }),
};

export const tauriPanelAnswers: ProjectStore = {
  held: (project) => invoke("panel_answers_held", { project }),
  keep: (project, answers) => invoke("panel_answers_keep", { project, answers }),
  drop: (project) => invoke("panel_answers_drop", { project }),
  dropOlder: (project) => invoke("panel_answers_older_drop", { project }),
};

export const tauriPanelReadings: ProjectStore = {
  held: (project) => invoke("panel_readings_held", { project }),
  keep: (project, readings) => invoke("panel_readings_keep", { project, readings }),
  drop: (project) => invoke("panel_readings_drop", { project }),
  dropOlder: (project) => invoke("panel_readings_older_drop", { project }),
};

export const tauriFigureReadings: ProjectStore = {
  held: (project) => invoke("figure_readings_held", { project }),
  keep: (project, readings) => invoke("figure_readings_keep", { project, readings }),
  drop: (project) => invoke("figure_readings_drop", { project }),
  dropOlder: (project) => invoke("figure_readings_older_drop", { project }),
};

export const tauriPicture: ReadPicture = (project, file) =>
  invoke("picture_read", { project, file });

export const tauriAside: Aside = {
  held: () => invoke("aside_held"),
  keep: (typed, whose) => invoke("aside_keep", { typed, whose }),
  drop: ({ project, file, kept }) => invoke("aside_drop", { project, file, kept }),
};

/** Has the last of what is typed kept as the window closes, which waits for that. */
export const tauriClosing = (keep: () => Promise<void>): void => {
  const asked = new Channel<null>();
  asked.onmessage = () => void keep().finally(() => invoke("closing_done"));
  void invoke("closing_tell", { asked });
};

export const tauriDrops: Drops = (tell) => {
  const drags = new Channel<Drag>();
  drags.onmessage = tell;
  void invoke("drops_tell", { drags });
};
