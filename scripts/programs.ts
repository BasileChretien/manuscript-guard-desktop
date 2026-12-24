// The programs the app brings with its engine, as engine/programs.json pins them.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

const NAMES = ["python", "pandoc", "poppler"] as const;
/** Those under the GPL: whoever gives them away gives their exact source too. */
const WITH_SOURCE: readonly string[] = ["pandoc", "poppler"];

export interface Archive {
  /** The name it is kept under, where its address does not end in a good one. */
  name?: string;
  /** Where its own project publishes it. */
  url: string;
  sha256: string;
}
export interface Program extends Archive {
  version: string;
  /** The folder the archive unpacks to. */
  folder: string;
  source?: (Archive & { name: string })[];
}
export type Pins = Record<(typeof NAMES)[number], Program>;

/** Reads engine/programs.json, and throws where a pin would let another file through. */
export function pinsOf(text: string): Pins {
  const said: Record<string, Partial<Program> | undefined> = JSON.parse(text);
  for (const name of NAMES) {
    const { version, folder, source = [], ...archive } = said[name] ?? {};
    const held =
      version &&
      isName(folder) &&
      isPinned(archive) &&
      source.every((one) => isName(one.name) && isPinned(one)) &&
      (source.length > 0 || !WITH_SOURCE.includes(name));
    if (!held) throw new Error(`engine/programs.json does not pin ${name} in full`);
  }
  return said as Pins;
}

function isPinned({ url, sha256 }: Partial<Archive>): boolean {
  return /^https:\/\//.test(url ?? "") && /^[0-9a-f]{64}$/.test(sha256 ?? "");
}

/** Whether it names a file or a folder where it is put, and nowhere else. */
function isName(name: string | undefined): boolean {
  return /^[\w.-]*\w$/.test(name ?? "");
}

/** The archive in `cache`, fetched from its own site unless it is there. A file whose
 * bytes are not the pinned ones is never given, and never kept. */
export async function archiveOf(archive: Archive, cache: string): Promise<string> {
  const { url, sha256 } = archive;
  const name = archive.name ?? decodeURIComponent(basename(new URL(url).pathname));
  const file = join(cache, name);
  if (existsSync(file) && digest(readFileSync(file)) === sha256) return file;
  rmSync(file, { force: true });

  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url} answered ${answer.status}`);
  const bytes = Buffer.from(await answer.arrayBuffer());
  const found = digest(bytes);
  if (found !== sha256) {
    throw new Error(
      `${url} is not the file that is pinned: its SHA-256 is ${found}, not ${sha256}`,
    );
  }
  mkdirSync(cache, { recursive: true });
  writeFileSync(file, bytes);
  return file;
}

export function digest(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}
