// What is looked at while a package is made.

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

/** Those of `files` that hold `folder`, the home of whoever makes the package, as a path. Compilers
 * write in a program where its sources were, and a package is for anyone. A longer name that begins
 * as this one does is taken for it: programs hold their texts end to end, so what follows a path in
 * a file does not say where its name ends. */
export function naming(files: readonly string[], folder: string): string[] {
  const written = [folder, folder.toLowerCase()].flatMap(forms);
  return files.filter((file) => {
    const bytes = lowered(readFileSync(file));
    return written.some((one) => bytes.includes(one));
  });
}

/** The bytes that say `folder` in a program, a JSON file or a web address. */
function forms(folder: string): Buffer[] {
  const slashes = folder.replaceAll("\\", "/");
  const escaped = folder.replaceAll("\\", "\\\\");
  const numbered = escaped.replace(/[^\0-\x7f]/g, (one) => {
    return `\\u${one.charCodeAt(0).toString(16).padStart(4, "0")}`;
  });
  const texts = [folder, slashes, escaped, numbered, encodeURI(slashes)];
  return [
    ...texts.map((one) => Buffer.from(one, "utf-8")),
    ...[folder, slashes].map((one) => Buffer.from(one, "utf16le")),
  ].map(lowered);
}

/** The same bytes, with the letters A to Z in lower case: Windows takes a path in either. */
function lowered(bytes: Buffer): Buffer {
  for (let at = 0; at < bytes.length; at++) {
    const byte = bytes[at] ?? 0;
    if (byte >= 0x41 && byte <= 0x5a) bytes[at] = byte + 0x20;
  }
  return bytes;
}

/** How many lines of what a program printed are shown when it fails. */
const LAST = 30;
/** `makeappx` prints a line for each of the thousands of files. */
const PRINTED = 64 * 1024 * 1024;

/** Runs a program to its end, in silence unless it fails. */
export function run(program: string, args: readonly string[], env = process.env): void {
  const { status, error, stdout, stderr } = spawnSync(program, args, {
    encoding: "utf-8",
    maxBuffer: PRINTED,
    env,
  });
  if (error) throw error;
  if (status !== 0) {
    const last = `${stdout}${stderr}`.trimEnd().split("\n").slice(-LAST).join("\n");
    throw new Error(`${program} ended with ${status}:\n${last}`);
  }
}
