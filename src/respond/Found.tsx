import type { Capabilities, Command } from "../engine/capabilities.ts";
import type { Finding, Part } from "../findings/findings.ts";
import { Answer, GateName, OneFinding, Where } from "../findings/OneFinding.tsx";
import { COMMAND } from "./rounds.ts";

export interface Given {
  root: string;
  capabilities: Capabilities;
  /** Opens the tool that answers a finding. */
  open: (command: Command) => void;
}

/** What the checks found, beside what it is about. Words that stand there already, `beside` it, are not
 * shown again. */
export function Found({
  findings,
  label,
  beside = [],
  root,
  capabilities,
  open,
}: {
  findings: readonly Finding[];
  label: string;
  beside?: readonly (string | null)[];
} & Given) {
  if (findings.length === 0) return null;
  const where = (part: Part) => {
    const context = beside.includes(part.context) ? null : part.context;
    return <Where part={{ ...part, context }} folder={root} />;
  };
  return (
    <ul className="findings" aria-label={label}>
      {findings.map((one, at) => (
        // Two findings can share a key.
        // biome-ignore lint/suspicious/noArrayIndexKey: the key and the place tell them apart
        <li key={`${one.key} ${at}`} data-severity={one.severity}>
          <OneFinding
            finding={one}
            folder={root}
            from={<GateName id={one.gate} capabilities={capabilities} />}
            where={where}
          >
            <Answer finding={one} capabilities={capabilities} tool={COMMAND} open={open} />
          </OneFinding>
        </li>
      ))}
    </ul>
  );
}
