// The picture of a figure on the page: read from the disk each time that the engine has said how the figure
// is, so that what is seen is what the engine's digest is of.

import { useEffect, useRef, useState } from "react";
import { saidOf } from "../shell/audit-files.ts";
import type { FiguresOf } from "./figures.ts";
import { typeOf } from "./pictures.ts";
import type { Figure } from "./told-figures.ts";

interface Read {
  bytes: Uint8Array;
  url: string;
  /** Of the figure as the engine said it when this was read. */
  digest: string;
  isDrawn: boolean;
}

export interface Seen {
  /** What is drawn, or `null` before it is read and where it cannot be. */
  url: string | null;
  /** What Windows said of a file that could not be read. */
  fault: string | null;
  /** Whether the file was read, and is no picture that the window can draw. */
  isBroken: boolean;
  /** The digest of the last picture that the person was shown here, or opened. */
  digest: string | null;
  /** The window drew it, or could not. */
  drawn: (url: string, isDrawn: boolean) => void;
  /** The person opened it in another program. */
  opened: () => void;
}

/** `file` is the one that is drawn. */
export function usePicture(figures: FiguresOf, figure: Figure | null, file: string | null): Seen {
  const now = useRef<Read | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [fault, setFault] = useState<string | null>(null);
  const [isBroken, setBroken] = useState(false);
  const [digest, setDigest] = useState<string | null>(null);
  useEffect(() => {
    if (figure === null || file === null) return;
    let isOn = true;
    const given = { digest: figure.content_sha256 };
    const shows = (bytes: Uint8Array) => {
      setFault(null);
      if (now.current && isSame(now.current.bytes, bytes)) {
        // The same picture, of which another file can have changed.
        now.current = { ...now.current, ...given };
        if (now.current.isDrawn) setDigest(given.digest);
        return;
      }
      const made = URL.createObjectURL(new Blob([bytes.slice()], { type: typeOf(file) ?? "" }));
      now.current = { ...given, bytes, url: made, isDrawn: false };
      setBroken(false);
      setUrl(made);
    };
    figures.picture(file).then(
      (read) => isOn && shows(new Uint8Array(read)),
      (error: unknown) => {
        if (!isOn) return;
        now.current = null;
        setUrl(null);
        setFault(saidOf(error));
      },
    );
    return () => {
      isOn = false;
    };
  }, [figures, figure, file]);
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  const drawn = (which: string, isDrawn: boolean) => {
    // Another can have taken its place while it was drawn.
    if (now.current?.url !== which) return;
    now.current = { ...now.current, isDrawn };
    setBroken(!isDrawn);
    if (isDrawn) setDigest(now.current.digest);
  };
  const opened = () => setDigest(figure?.content_sha256 ?? null);
  return { url, fault, isBroken, digest, drawn, opened };
}

const isSame = (one: Uint8Array, other: Uint8Array): boolean =>
  one.length === other.length && one.every((byte, at) => byte === other[at]);
