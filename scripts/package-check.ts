// What is looked at while a package is made.

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

/** The home folder on each of GitHub's Windows computers. */
const RUNNER = /[\\/]runneradmin$/i;

/** Those of `files` that hold `folder`, the home of whoever makes the package, as a path. Compilers
 * write in a program where its sources were, and a package is for anyone. A longer name that begins
 * as this one does is taken for it: programs hold their texts end to end, so what follows a path in
 * a file does not say where its name ends.
 *
 * On GitHub's computers, a compiled module of a Python package (.pyd) is not looked at. It comes whole
 * from a download held to its hash, and its authors may have built it on such a computer: it then names
 * their home, which is spelled as this one's. */
export function naming(files: readonly string[], folder: string): string[] {
  // Windows makes a capital of one letter at a time, and leaves the German sharp s as it is.
  const capitals = folder.replace(/./gu, (one) => {
    const capital = one.toUpperCase();
    return capital.length > one.length ? one : capital;
  });
  const written = [folder, folder.toLowerCase(), capitals].flatMap(forms);
  const made = files.filter((file) => !(RUNNER.test(folder) && file.endsWith(".pyd")));
  return made.filter((file) => {
    const bytes = lowered(readFileSync(file));
    return written.some((one) => bytes.includes(one));
  });
}

/** The character each byte is in Windows' western code page. */
const WESTERN = new TextDecoder("windows-1252").decode(
  Uint8Array.from({ length: 256 }, (_, n) => n),
);

/** The bytes that say `folder` in a program, a text, a JSON file or a web address. */
function forms(folder: string): Buffer[] {
  const slashes = folder.replaceAll("\\", "/");
  const paths = [folder, folder.replaceAll("\\", "\\\\"), slashes];
  const texts = [...paths, ...paths.map(numbered), encodeURI(slashes)];
  // A name with a letter that code page does not have is never written in it.
  const western = [...folder].every((one) => WESTERN.includes(one)) ? paths : [];
  return [
    ...texts.map((one) => Buffer.from(one, "utf-8")),
    ...paths.map((one) => Buffer.from(one, "utf16le")),
    ...western.map((one) => Buffer.from([...one].map((letter) => WESTERN.indexOf(letter)))),
  ].map(lowered);
}

/** Each character that is not ASCII by its number, as Python's `json` writes it. */
function numbered(text: string): string {
  return text.replace(
    /[^\0-\x7f]/g,
    (one) => `\\u${one.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
}

/** The same bytes, with the letters A to Z in lower case: Windows takes a path in either. Other
 * letters are looked for as they are, all small and all capital. */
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

/** Runs a program to its end, in silence unless it fails, and gives what it printed. */
export function run(program: string, args: readonly string[], env = process.env): string {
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
  return stdout;
}
