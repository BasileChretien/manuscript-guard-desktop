import { type ReactNode, useEffect, useRef } from "react";

/** Puts the focus on the title of the card `within` is in, before what has the focus goes. */
export function focusTitle(within: Element): void {
  within.closest(".card")?.querySelector("h1")?.focus();
}

/** A screen's card. `focused`: its title takes the focus when it appears, so that a screen reader
 * says where the person has come to. */
export function Card({
  title,
  focused = false,
  children,
}: {
  title: ReactNode;
  focused?: boolean;
  children: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focused) heading.current?.focus();
  }, [focused]);
  return (
    <section className="card">
      <h1 ref={heading} tabIndex={-1}>
        {title}
      </h1>
      {children}
    </section>
  );
}
