// The shell of the app: three commands of its own (src-tauri/src/engine.rs), and a channel on which it
// says what the engine does.

import { Channel, invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import type { EngineEvent, Shell } from "../engine/shell.ts";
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
