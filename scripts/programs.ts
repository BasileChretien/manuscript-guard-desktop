// The programs the app brings with its engine, as engine/programs.json pins them.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

const NAMES = ["python", "pandoc", "poppler"] as const;

export interface Program {
  version: string;
  /** Where its own project publishes the archive. */
  url: string;
  sha256: string;
  /** The folder the archive unpacks to. */
  folder: string;
}
export type Pins = Record<(typeof NAMES)[number], Program>;

/** Reads engine/programs.json, and throws where a pin would let another file through. */
export function pinsOf(text: string): Pins {
  const said: Record<string, Partial<Program> | undefined> = JSON.parse(text);
  for (const name of NAMES) {
    const { version, url, sha256, folder } = said[name] ?? {};
    const held =
      version &&
      url?.startsWith("https://") &&
      /^[0-9a-f]{64}$/.test(sha256 ?? "") &&
      /^[\w.-]*\w$/.test(folder ?? "");
    if (!held) throw new Error(`engine/programs.json does not pin ${name} in full`);
  }
  return said as Pins;
}

/** The program's archive in `cache`, fetched from its own site unless it is there. A file whose
 * bytes are not the pinned ones is never given, and never kept. */
export async function archiveOf(program: Program, cache: string): Promise<string> {
  const { url, sha256 } = program;
  const file = join(cache, decodeURIComponent(basename(new URL(url).pathname)));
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
