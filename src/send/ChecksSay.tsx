import type { Capabilities } from "../engine/capabilities.ts";
import type { Finding } from "../findings/findings.ts";
import { GateName, OneFinding } from "../findings/OneFinding.tsx";

interface Given {
  all: readonly Finding[];
  root: string;
  capabilities: Capabilities;
}

/** What the checks say of something on the page "Send it", in their own words. */
export function ChecksSay({ all, root, capabilities }: Given) {
  if (all.length === 0) return null;
  return (
    <ul className="findings">
      {all.map((one, at) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: two findings can share a key
        <li key={`${one.key} ${at}`} data-severity={one.severity}>
          <OneFinding
            finding={one}
            folder={root}
            from={<GateName id={one.gate} capabilities={capabilities} />}
          >
            {null}
          </OneFinding>
        </li>
      ))}
    </ul>
  );
}
