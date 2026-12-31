// What the engine's checks say of the review, of a round of it or of one point.

import type { Finding } from "../findings/findings.ts";
import { OneFinding } from "../findings/OneFinding.tsx";

export function Checked({
  findings,
  folder,
  label,
}: {
  findings: readonly Finding[];
  folder: string;
  label: string;
}) {
  if (findings.length === 0) return null;
  return (
    <>
      <p>{label}</p>
      <ul className="findings" aria-label={label}>
        {findings.map((one, at) => (
          // Two findings can share a key.
          // biome-ignore lint/suspicious/noArrayIndexKey: the key and the place tell them apart
          <li key={`${one.key} ${at}`} data-severity={one.severity}>
            <OneFinding finding={one} folder={folder} from={null}>
              {null}
            </OneFinding>
          </li>
        ))}
      </ul>
    </>
  );
}
