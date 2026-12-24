// What Windows is told of the package, and the tool that makes one.

import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

/** Who the package says it is from. The Store gives its own for an app whose name is reserved. */
export interface Identity {
  name: string;
  publisher: string;
  title: string;
  publisherTitle: string;
}

/** What Windows looks for in the publisher of a package that is not signed. An administrator then
 * installs it by saying so, and no certificate is trusted. No signed package can carry it, so one
 * from a tester's computer is never taken for the Store's.
 * (https://learn.microsoft.com/windows/msix/package/unsigned-package) */
export const UNSIGNED = "OID.2.25.311729368913984317654407730594956997722=1";

export const TESTERS: Identity = {
  name: "ManuscriptGuard.Testers",
  publisher: `CN=Manuscript Guard testers, ${UNSIGNED}`,
  title: "Manuscript Guard (testers)",
  publisherTitle: "Manuscript Guard testers",
};

/** Reads packaging/store.json: the names Partner Center gives, once the app's is reserved. They are
 * in every package the Store hands out, so they are no secret. */
export function identityOf(text: string): Identity {
  const said: Partial<Identity> = JSON.parse(text);
  const part = (key: keyof Identity): string => {
    const value = said[key]?.trim();
    if (!value) throw new Error(`packaging/store.json does not say the ${key}`);
    return value;
  };
  const publisher = part("publisher");
  if (!publisher.startsWith("CN=") || publisher.includes(UNSIGNED)) {
    throw new Error(`packaging/store.json: ${publisher} is not the publisher the Store gives`);
  }
  return {
    name: part("name"),
    publisher,
    title: part("title"),
    publisherTitle: part("publisherTitle"),
  };
}

/** Where each kind of release starts, among the thousand numbers a version of the app has. */
const KINDS = { alpha: 0, beta: 300, rc: 600 } as const;
const RELEASE = 999;

/** The app's version as a package's. The Store refuses one whose first part is 0, and keeps the
 * fourth for itself, so 0.1.0-alpha.3 is 1.1.3.0 and 0.1.0 is 1.1.999.0. The app shows its own. */
export function packageVersion(app: string): string {
  const parts = /^(\d+)\.(\d+)\.(\d+)(?:-(alpha|beta|rc)\.(\d+))?$/.exec(app);
  if (!parts) throw new Error(`${app} is no version the package can be given`);
  const [major, minor, patch] = [Number(parts[1]), Number(parts[2]), Number(parts[3])];
  const kind = parts[4] as keyof typeof KINDS | undefined;
  const nth = Number(parts[5] ?? 0);
  if (nth >= KINDS.beta) throw new Error(`${app}: there is room for ${KINDS.beta} of a kind`);
  const third = patch * 1000 + (kind ? KINDS[kind] + nth : RELEASE);
  if (third > 65535) throw new Error(`${app}: a package has no number so high`);
  return `${major + 1}.${minor}.${third}.0`;
}

/** The manifest, with the words between braces filled in. */
export function filled(template: string, identity: Identity, version: string): string {
  const words: Record<string, string> = {
    NAME: identity.name,
    PUBLISHER: identity.publisher,
    TITLE: identity.title,
    PUBLISHER_TITLE: identity.publisherTitle,
    VERSION: packageVersion(version),
  };
  return template.replace(/\{([A-Z_]+)\}/g, (_, name: string) => {
    const word = words[name];
    if (word === undefined) throw new Error(`the manifest asks for {${name}}, which is not known`);
    return escaped(word);
  });
}

function escaped(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** `tool` of the newest Windows SDK under `kits` that has it. */
export function newestTool(kits: string, tool: string): string | undefined {
  if (!existsSync(kits)) return undefined;
  return readdirSync(kits)
    .filter((one) => /^\d+(\.\d+)+$/.test(one))
    .sort((one, other) => other.localeCompare(one, "en", { numeric: true }))
    .map((one) => join(kits, one, "x64", tool))
    .find(existsSync);
}
