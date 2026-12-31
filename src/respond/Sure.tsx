// A button for what cannot be undone: it asks first, and says what goes.

import { useRef, useState } from "react";
import { Button } from "react-aria-components/Button";

interface Given {
  /** The button that asks. */
  label: string;
  /** What a screen reader calls it, where there are more of them. */
  named?: string;
  /** What goes. */
  says: string;
  yes: string;
  no: string;
  isHeld: boolean;
  go: () => void;
}

export function Sure({ label, named = label, says, yes, no, isHeld, go }: Given) {
  const [isAsked, setAsked] = useState(false);
  const first = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button
        ref={first}
        className="quiet-button"
        aria-label={named}
        aria-expanded={isAsked}
        aria-disabled={isHeld}
        onPress={() => !isHeld && setAsked(!isAsked)}
      >
        {label}
      </Button>
      {isAsked && (
        <div className="note">
          <p>{says}</p>
          <div className="buttons">
            <Button
              className="quiet-button"
              aria-disabled={isHeld}
              onPress={() => {
                if (isHeld) return;
                setAsked(false);
                first.current?.focus();
                go();
              }}
            >
              {yes}
            </Button>
            <Button
              className="quiet-button"
              onPress={() => {
                setAsked(false);
                first.current?.focus();
              }}
            >
              {no}
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
