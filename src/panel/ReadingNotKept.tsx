import { useSyncExternalStore } from "react";
import { NotRead } from "../respond/NotRead.tsx";
import { OnDisk } from "../respond/OnDisk.tsx";
import type { Readings } from "./readings.ts";

/** What is not as it is to be with what is kept on this computer of what a person read and did not finish. */
export function ReadingNotKept({ readings, folder }: { readings: Readings; folder: string }) {
  useSyncExternalStore(readings.subscribe, () => readings.state);
  const state = readings.onDisk(folder);
  return (
    <>
      <div role="alert">
        <OnDisk of="reading.on_disk" state={state} isThere={state.isThere} />
      </div>
      <NotRead
        of="reading.on_disk"
        unread={state.unread}
        discard={() => readings.discard(folder)}
      />
    </>
  );
}
