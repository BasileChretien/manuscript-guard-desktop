import type { ReactNode } from "react";

/** What the engine said, in the engine's English whatever the app's language. */
export function EngineText({ children }: { children: ReactNode }) {
  return (
    <span data-from="engine" lang="en">
      {children}
    </span>
  );
}

/** What the app quotes and cannot translate: what Windows said, or a line that is no message. */
export function OutsideText({ children }: { children: ReactNode }) {
  return <span data-from="outside">{children}</span>;
}

/** What is the person's own: a path, a title, what they typed. */
export function PersonText({ children }: { children: ReactNode }) {
  return <span data-from="person">{children}</span>;
}

/** What an AI model wrote. It is plain text, whatever it looks like: a picture or a link in it could
 * carry what the model read to another address. */
export function ModelText({ children }: { children: string }) {
  return (
    <span data-from="model" dir="auto">
      {children}
    </span>
  );
}
