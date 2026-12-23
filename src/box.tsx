import type { ReactNode, Ref, UIEventHandler } from "react";

/** A box of what the engine or Windows wrote. It scrolls where it is long, so the keyboard can go
 * to it. What it holds may grow, and a screen reader would read all of it again each time, so it is
 * read when the person goes to it. */
export function Box({
  label,
  box,
  onScroll,
  children,
}: {
  label: string;
  box?: Ref<HTMLElement>;
  onScroll?: UIEventHandler<HTMLElement>;
  children: ReactNode;
}) {
  return (
    <section
      className="box"
      aria-label={label}
      aria-live="off"
      // biome-ignore lint/a11y/noNoninteractiveTabindex: with no focus the keyboard cannot scroll it
      tabIndex={0}
      ref={box}
      onScroll={onScroll}
    >
      <pre>{children}</pre>
    </section>
  );
}
