// What is not as it is to be with what is kept on this computer, each with what Windows says of it: of the
// project the person is at, and of the others by their folder.

import { useTranslation } from "react-i18next";
import { OutsideText, PersonText } from "../quoted.tsx";
import type { OnDisk as State } from "./kept-text.ts";

interface Given {
  /** Whose words say it: the journal's letter, what is typed for its points or for the panel's, or a
   * reading of the person's own. */
  of:
    | ("respond.letter" | "respond.write")
    | ("wrote.answer.on_disk" | "reading.on_disk")
    | "send.figure.on_disk";
  state: State;
  /** Whether there is something to keep, beside which what is over may still be there. */
  isThere: boolean;
}

export function OnDisk({ of, state, isThere }: Given) {
  const { notKept, notGone, earlier, elsewhere } = state;
  return (
    <>
      {notKept !== null && <Said of={of} says="not_kept" quoted={notKept} />}
      {notGone !== null && (
        <Said of={of} says={isThere ? "older_not_removed" : "not_removed"} quoted={notGone} />
      )}
      {earlier !== null && <Said of={of} says="earlier_not_removed" quoted={earlier} />}
      {elsewhere.map(({ project, said, isOver }) => (
        <Said
          key={project}
          of={of}
          says={isOver ? "elsewhere_not_removed" : "elsewhere_earlier_not_removed"}
          folder={project}
          quoted={said}
        />
      ))}
    </>
  );
}

interface OneGiven {
  of: Given["of"];
  says:
    | "not_kept"
    | "not_removed"
    | "older_not_removed"
    | "earlier_not_removed"
    | "elsewhere_not_removed"
    | "elsewhere_earlier_not_removed";
  folder?: string;
  quoted: string;
}

function Said({ of, says, folder, quoted }: OneGiven) {
  const { t } = useTranslation();
  return (
    <p className="wrong">
      {t(`${of}.${says}`)} {folder && <PersonText>{folder} </PersonText>}
      <OutsideText>{quoted}</OutsideText>
    </p>
  );
}
