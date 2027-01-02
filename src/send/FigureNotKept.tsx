import { useSyncExternalStore } from "react";
import { NotRead } from "../respond/NotRead.tsx";
import { OnDisk } from "../respond/OnDisk.tsx";
import type { FiguresOf } from "./figures.ts";

/** What is not as it is to be with what is kept on this computer of what a person saw and did not finish. */
export function FigureNotKept({ figures }: { figures: FiguresOf }) {
  useSyncExternalStore(figures.subscribe, () => figures.state);
  const { onDisk } = figures;
  return (
    <>
      <div role="alert">
        <OnDisk of="send.figure.on_disk" state={onDisk} isThere={onDisk.isThere} />
      </div>
      <NotRead of="send.figure.on_disk" unread={onDisk.unread} discard={() => figures.discard()} />
    </>
  );
}
