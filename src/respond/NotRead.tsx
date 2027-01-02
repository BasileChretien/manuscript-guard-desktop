// That what a person typed and did not save is on this computer and cannot be read, with the button that
// takes it away.

import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { OutsideText } from "../quoted.tsx";
import { Sure } from "./Sure.tsx";

interface Given {
  /** Whose words say it. */
  of: "respond.write" | "wrote.answer.on_disk" | "reading.on_disk" | "send.figure.on_disk";
  /** `null` where there is nothing that cannot be read. */
  unread: { said: string | null } | null;
  discard: () => void;
}

/** It is to stay where it is once nothing is unread: it says then that it was dropped. */
export function NotRead({ of, unread, discard }: Given) {
  const { t } = useTranslation();
  /** Whether the person dropped it. The button for it is gone, and this leads them on. */
  const [isDropped, setDropped] = useState(false);
  const dropped = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (isDropped) dropped.current?.focus();
  }, [isDropped]);
  return (
    <>
      {unread && (
        <>
          <p className="wrong">
            {t(`${of}.not_read`)} {unread.said !== null && <OutsideText>{unread.said}</OutsideText>}
          </p>
          <Sure
            label={t(`${of}.discard`)}
            says={t(`${of}.discard_says`)}
            yes={t(`${of}.discard_yes`)}
            no={t(`${of}.discard_no`)}
            isHeld={false}
            go={() => {
              discard();
              setDropped(true);
            }}
          />
        </>
      )}
      {isDropped && (
        <p ref={dropped} tabIndex={-1} className="note">
          {t(`${of}.discarded`)}
        </p>
      )}
    </>
  );
}
