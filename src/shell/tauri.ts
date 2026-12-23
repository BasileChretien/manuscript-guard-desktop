// The shell of the app: two commands of its own (src-tauri/src/lib.rs), and a channel on which it
// says what the engine does.

import { Channel, invoke } from "@tauri-apps/api/core";
import type { EngineEvent, Shell } from "../engine/shell.ts";

export const tauriShell: Shell = {
  start: (on) => {
    const events = new Channel<EngineEvent>();
    events.onmessage = on;
    return invoke("engine_start", { events });
  },
  send: (message) => invoke("engine_send", { message }),
};
