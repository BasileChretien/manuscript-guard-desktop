import type { ReactNode } from "react";

/** What the engine said, in the engine's English whatever the app's language. */
export function EngineText({ children }: { children: ReactNode }) {
  return (
    <span data-from="engine" lang="en">
      {children}
    </span>
  );
}
