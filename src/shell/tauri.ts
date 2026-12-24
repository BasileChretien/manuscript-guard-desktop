// The shell of the app: its commands for the engine (src-tauri/src/engine.rs), with a channel on which
// it says what the engine does, for the files of an audit (src-tauri/src/audit_files.rs), for the
// project's folder, on which it says that something changed (src-tauri/src/watch.rs), for what the app
// remembers (src-tauri/src/settings.rs), for what is dropped on the window (src-tauri/src/dropped.rs),
// and for the documents a build made (src-tauri/src/documents.rs).

import { Channel, invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import type { Documents } from "../build/build.ts";
import type { Drag, Drops } from "../dropped/landing.ts";
import type { EngineEvent, Shell } from "../engine/shell.ts";
import type { Said, Watcher } from "../project/project.ts";
import type { Kept } from "../project/recent.ts";
import type { AuditFiles } from "./audit-files.ts";
import type { Choose } from "./choose.ts";

export const tauriShell: Shell = {
  start: (on) => {
    const events = new Channel<EngineEvent>();
    events.onmessage = on;
    return invoke("engine_start", { events });
  },
  send: (message) => invoke("engine_send", { message }),
  stop: () => invoke("engine_stop"),
};

/** Windows' own windows for naming a file. Windows asks for the name alone: nothing is read or
 * written here. */
export const tauriChoose: Choose = {
  file: () => open(),
  folder: () => open({ directory: true }),
  newFile: () => save(),
};

export const tauriAuditFiles: AuditFiles = {
  make: () => invoke("audit_files_new"),
  save: (which, name) => invoke("audit_file_save", { which, name }),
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

export const tauriDrops: Drops = (tell) => {
  const drags = new Channel<Drag>();
  drags.onmessage = tell;
  void invoke("drops_tell", { drags });
};
