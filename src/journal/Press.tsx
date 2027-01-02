// A button of a rule, which a screen reader tells from the same one of another.

import type { ReactNode } from "react";
import { Button } from "react-aria-components/Button";

interface Given {
  /** Whether the engine does something else for the page. */
  isHeld: boolean;
  called: string;
  main?: boolean;
  press: () => void;
  children: string;
}

export function Press({ isHeld, called, main = false, press, children }: Given): ReactNode {
  return (
    <Button
      className={main ? "main-button" : "quiet-button"}
      aria-label={`${children}: ${called}`}
      aria-disabled={isHeld}
      onPress={() => !isHeld && press()}
    >
      {children}
    </Button>
  );
}
